import type { Message, MessageRole } from "@gcc/shared";
import { and, asc, desc, eq, gt, inArray, lt } from "drizzle-orm";
import type { AppDb } from "../db/client.js";
import { messages, participants } from "../db/schema.js";

function serializeMessage(
  row: typeof messages.$inferSelect,
  participantName: string | null
): Message {
  return {
    id: row.id.toString(),
    workspaceId: row.workspaceId,
    participantId: row.participantId,
    participantName,
    role: row.role,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createMessageService(db: AppDb) {
  return {
    async createMessage(input: {
      workspaceId: string;
      participantId: string | null;
      role: MessageRole;
      content: string;
    }): Promise<Message> {
      const [row] = await db
        .insert(messages)
        .values({
          workspaceId: input.workspaceId,
          participantId: input.participantId,
          role: input.role,
          content: input.content,
        })
        .returning();

      let participantName: string | null = null;
      if (row.participantId) {
        const [p] = await db
          .select({ name: participants.name })
          .from(participants)
          .where(eq(participants.id, row.participantId));
        participantName = p?.name ?? null;
      }

      return serializeMessage(row, participantName);
    },

    async listMessages(
      workspaceId: string,
      opts: { before?: string; limit?: number } = {}
    ): Promise<{ messages: Message[]; hasMore: boolean }> {
      const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
      const conditions = [eq(messages.workspaceId, workspaceId)];
      if (opts.before && /^\d+$/.test(opts.before)) {
        conditions.push(lt(messages.id, BigInt(opts.before)));
      }

      const rows = await db
        .select({
          message: messages,
          participantName: participants.name,
        })
        .from(messages)
        .leftJoin(participants, eq(messages.participantId, participants.id))
        .where(and(...conditions))
        .orderBy(desc(messages.id))
        .limit(limit + 1);

      const hasMore = rows.length > limit;
      const slice = hasMore ? rows.slice(0, limit) : rows;
      slice.reverse();

      return {
        messages: slice.map((r) => serializeMessage(r.message, r.participantName)),
        hasMore,
      };
    },

    async listRecentMessages(workspaceId: string, limit = 30): Promise<Message[]> {
      const rows = await db
        .select({
          message: messages,
          participantName: participants.name,
        })
        .from(messages)
        .leftJoin(participants, eq(messages.participantId, participants.id))
        .where(and(eq(messages.workspaceId, workspaceId), inArray(messages.role, ["user", "ai"])))
        .orderBy(desc(messages.id))
        .limit(limit);

      rows.reverse();
      return rows.map((r) => serializeMessage(r.message, r.participantName));
    },

    async listUnsummarizedMessages(
      workspaceId: string,
      afterId: string | null,
      limit = 200
    ): Promise<Message[]> {
      const conditions = [
        eq(messages.workspaceId, workspaceId),
        inArray(messages.role, ["user", "ai"]),
      ];
      if (afterId && /^\d+$/.test(afterId)) {
        conditions.push(gt(messages.id, BigInt(afterId)));
      }

      const rows = await db
        .select({
          message: messages,
          participantName: participants.name,
        })
        .from(messages)
        .leftJoin(participants, eq(messages.participantId, participants.id))
        .where(and(...conditions))
        .orderBy(asc(messages.id))
        .limit(limit);

      return rows.map((r) => serializeMessage(r.message, r.participantName));
    },
  };
}

export type MessageService = ReturnType<typeof createMessageService>;
