import crypto from "node:crypto";
import type { AiStatus, Message } from "@gcc/shared";
import { eq } from "drizzle-orm";
import type { AppDb } from "../db/client.js";
import { workspaces } from "../db/schema.js";
import type { ItemService } from "../services/item.service.js";
import type { MessageService } from "../services/message.service.js";
import type { WorkspaceService } from "../services/workspace.service.js";
import { workspaceRoom, type AppIo } from "../socket/register.js";
import { runSummarizeModel } from "./extract-json.js";
import { applySummary, planMerge } from "./merge.js";
import { buildAskPrompt, buildSummarizePrompt } from "./prompts.js";
import type { AiQueue } from "./queue.js";

export interface AiModelDeps {
  generateText: (args: {
    system: string;
    prompt: string;
    abortSignal?: AbortSignal;
  }) => Promise<{ text: string }>;
  streamText: (args: {
    system: string;
    prompt: string;
    abortSignal?: AbortSignal;
  }) => {
    fullStream: AsyncIterable<
      | { type: "text-delta"; textDelta: string }
      | { type: "error"; error: unknown }
      | { type: string }
    >;
  };
}

export function createAiOrchestrator(deps: {
  db: AppDb;
  io: AppIo;
  queue: AiQueue;
  aiDeps: AiModelDeps;
  services: {
    workspaceService: WorkspaceService;
    messageService: MessageService;
    itemService: ItemService;
  };
}) {
  const { db, io, queue, aiDeps, services } = deps;

  async function postSystemMessage(workspaceId: string, content: string): Promise<Message> {
    const msg = await services.messageService.createMessage({
      workspaceId,
      participantId: null,
      role: "system",
      content,
    });
    io.to(workspaceRoom(workspaceId)).emit("message:new", msg);
    return msg;
  }

  function enqueueAsk(workspaceId: string, _triggerMessage?: Message): boolean {
    const room = workspaceRoom(workspaceId);
    return queue.enqueue(workspaceId, {
      kind: "ask",
      run: async (signal) => {
        const streamId = crypto.randomUUID();
        let streamStarted = false;
        let accumulated = "";

        try {
          const [recentMessages, items] = await Promise.all([
            services.messageService.listRecentMessages(workspaceId, 30),
            services.itemService.listActiveItems(workspaceId),
          ]);
          const { system, prompt } = buildAskPrompt(recentMessages, items);

          const result = aiDeps.streamText({ system, prompt, abortSignal: signal });
          io.to(room).emit("ai:stream:start", { streamId });
          streamStarted = true;

          for await (const part of result.fullStream) {
            if (signal.aborted) {
              throw new Error("Permintaan AI melebihi batas waktu");
            }
            if (part.type === "error") {
              const err = (part as { error: unknown }).error;
              throw err instanceof Error ? err : new Error(String(err));
            }
            if (part.type === "text-delta") {
              const delta = (part as { textDelta: string }).textDelta;
              if (delta) {
                accumulated += delta;
                io.to(room).emit("ai:stream:chunk", { streamId, delta });
              }
            }
          }

          if (signal.aborted) {
            throw new Error("Permintaan AI melebihi batas waktu");
          }

          const finalText = accumulated.trim();
          if (!finalText) {
            io.to(room).emit("ai:stream:end", { streamId });
            await postSystemMessage(workspaceId, "AI tidak mengembalikan jawaban.");
            return;
          }

          const aiMessage = await services.messageService.createMessage({
            workspaceId,
            participantId: null,
            role: "ai",
            content: finalText,
          });
          io.to(room).emit("ai:stream:end", { streamId, message: aiMessage });
        } catch (err) {
          if (streamStarted) {
            io.to(room).emit("ai:stream:end", { streamId });
          }
          const detail = err instanceof Error ? err.message : "Kesalahan tidak diketahui";
          await postSystemMessage(workspaceId, `Gagal mendapatkan respons AI: ${detail}`);
        }
      },
    });
  }

  function enqueueSummarize(workspaceId: string): boolean {
    const room = workspaceRoom(workspaceId);
    return queue.enqueue(workspaceId, {
      kind: "summarize",
      run: async (signal) => {
        try {
          const [wsRow] = await db
            .select()
            .from(workspaces)
            .where(eq(workspaces.id, workspaceId));
          if (!wsRow) return;

          const afterId =
            wsRow.lastSummarizedMessageId !== null
              ? wsRow.lastSummarizedMessageId.toString()
              : null;

          const newMessages = await services.messageService.listUnsummarizedMessages(
            workspaceId,
            afterId,
            200
          );

          if (newMessages.length === 0) {
            await postSystemMessage(workspaceId, "Tidak ada pesan baru untuk dirangkum");
            return;
          }

          const [activeItems, deletedItems, participants] = await Promise.all([
            services.itemService.listActiveItems(workspaceId),
            services.itemService.listDeletedItems(workspaceId),
            services.workspaceService.listParticipants(workspaceId),
          ]);

          const { system, prompt } = buildSummarizePrompt(
            newMessages,
            activeItems,
            deletedItems,
            participants
          );

          const summary = await runSummarizeModel(
            { generateText: aiDeps.generateText },
            { system, prompt, abortSignal: signal }
          );

          const lastMessageId = newMessages[newMessages.length - 1].id;
          // Re-fetch active/deleted items right before planning so concurrent deletes/edits during LLM call are respected
          const [freshActive, freshDeleted, freshParticipants] = await Promise.all([
            services.itemService.listActiveItems(workspaceId),
            services.itemService.listDeletedItems(workspaceId),
            services.workspaceService.listParticipants(workspaceId),
          ]);
          const plan = planMerge(freshActive, freshDeleted, summary, freshParticipants);
          const { upserted } = await applySummary(db, workspaceId, lastMessageId, plan);

          for (const payload of upserted) {
            io.to(room).emit("item:upserted", payload);
          }

          const skippedCount =
            plan.tasks.skipped.length +
            plan.decisions.skipped.length +
            plan.openQuestions.skipped.length;
          await postSystemMessage(
            workspaceId,
            `Rangkuman selesai: ${upserted.length} item diperbarui/ditambahkan` +
              (skippedCount > 0 ? ` (${skippedCount} dilewati)` : "") +
              "."
          );
        } catch (err) {
          const detail = err instanceof Error ? err.message : "Kesalahan tidak diketahui";
          await postSystemMessage(workspaceId, `Gagal merangkum diskusi: ${detail}`);
        }
      },
    });
  }

  function getStatus(workspaceId: string): AiStatus {
    return queue.getStatus(workspaceId);
  }

  return { enqueueAsk, enqueueSummarize, getStatus };
}
