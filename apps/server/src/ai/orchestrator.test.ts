import http from "node:http";
import type {
  AiStatus,
  ClientToServerEvents,
  ItemUpsertedPayload,
  Message,
  ServerToClientEvents,
} from "@gcc/shared";
import { Server } from "socket.io";
import { io as ioClient, type Socket } from "socket.io-client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { createDb } from "../db/client.js";
import { resetTestDb, runMigrations } from "../db/test-helpers.js";
import { loadEnv } from "../env.js";
import { createItemService } from "../services/item.service.js";
import { createMessageService } from "../services/message.service.js";
import { createWorkspaceService } from "../services/workspace.service.js";
import { createItemSocketHandlers } from "../socket/item-handlers.js";
import { registerSocketHandlers, workspaceRoom } from "../socket/register.js";
import { createAiOrchestrator, type AiModelDeps } from "./orchestrator.js";
import { AiQueue } from "./queue.js";

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function connectSocket(port: number, sessionToken: string): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const socket: TestSocket = ioClient(`http://127.0.0.1:${port}`, {
      auth: { sessionToken },
      transports: ["websocket"],
      forceNew: true,
    });
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", (err) => reject(err));
  });
}

describe("AI orchestrator end-to-end", () => {
  const env = loadEnv();
  const { db, pool } = createDb(env.TEST_DATABASE_URL);
  const workspaceService = createWorkspaceService(db);
  const messageService = createMessageService(db);
  const itemService = createItemService(db);
  const app = createApp({ db, workspaceService, messageService, itemService });
  const server = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: { origin: "*" },
  });

  const generateTextMock = vi.fn();
  const streamTextMock = vi.fn();
  const aiDeps: AiModelDeps = {
    generateText: (args) => generateTextMock(args),
    streamText: (args) => streamTextMock(args),
  };

  const queue = new AiQueue({
    timeoutMs: 5000,
    onStatus: (wsId, status) => io.to(workspaceRoom(wsId)).emit("ai:status", status),
  });

  const orchestrator = createAiOrchestrator({
    db,
    io,
    queue,
    aiDeps,
    services: { workspaceService, messageService, itemService },
  });

  registerSocketHandlers({
    io,
    workspaceService,
    messageService,
    itemHandlers: createItemSocketHandlers(io, itemService),
    aiHandlers: orchestrator,
  });

  let port = 0;
  const sockets: TestSocket[] = [];

  beforeAll(async () => {
    await runMigrations(db);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    port = (server.address() as { port: number }).port;
  });

  beforeEach(async () => {
    await resetTestDb(db);
    generateTextMock.mockReset();
    streamTextMock.mockReset();
  });

  afterEach(() => {
    while (sockets.length > 0) {
      sockets.pop()?.disconnect();
    }
  });

  afterAll(async () => {
    io.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  it("streams @ai response chunks and persists final AI message", async () => {
    streamTextMock.mockReturnValue({
      fullStream: (async function* () {
        yield { type: "text-delta", textDelta: "Halo " };
        yield { type: "text-delta", textDelta: "dunia!" };
      })(),
    });

    const c1 = await workspaceService.createWorkspace("Budi");
    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const chunks: string[] = [];
    const endPromise = new Promise<Message | undefined>((resolve) => {
      s1.on("ai:stream:chunk", ({ delta }) => chunks.push(delta));
      s1.once("ai:stream:end", ({ message }) => resolve(message));
    });

    const ack = await s1.emitWithAck("message:send", { content: "@ai sapa aku" });
    expect(ack.ok).toBe(true);

    const aiMsg = await endPromise;
    expect(chunks.join("")).toBe("Halo dunia!");
    expect(aiMsg?.role).toBe("ai");
    expect(aiMsg?.content).toBe("Halo dunia!");
  });

  it("posts system error message instead of saving partial reply when fullStream yields error", async () => {
    streamTextMock.mockReturnValue({
      fullStream: (async function* () {
        yield { type: "text-delta", textDelta: "Sebagian..." };
        yield { type: "error", error: new Error("9Router 502") };
      })(),
    });

    const c1 = await workspaceService.createWorkspace("Budi");
    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    let endMessage: Message | undefined = { id: "sentinel" } as Message;
    s1.once("ai:stream:end", ({ message }) => {
      endMessage = message;
    });
    const sysPromise = new Promise<Message>((resolve) => {
      s1.on("message:new", (msg) => {
        if (msg.role === "system") resolve(msg);
      });
    });

    await s1.emitWithAck("message:send", { content: "@ai tes error" });
    const sysMsg = await sysPromise;
    expect(sysMsg.content).toContain("Gagal mendapatkan respons AI");
    expect(endMessage).toBeUndefined();
  });

  it("does not recreate an item deleted while summarize LLM call is in flight", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    await messageService.createMessage({
      workspaceId: c1.workspace.id,
      participantId: c1.participant.id,
      role: "user",
      content: "Kita perlu siapkan rilis",
    });
    const created = await itemService.createManualItem(c1.workspace.id, "task", {
      title: "Siapkan rilis",
      description: "",
      assigneeParticipantId: null,
      assigneeName: null,
      dueDate: null,
      status: "todo",
    });

    generateTextMock.mockImplementation(async () => {
      // Simulate user deleting the item while LLM is running
      await itemService.softDeleteItem(c1.workspace.id, "task", created.item.id);
      return {
        text: JSON.stringify({
          tasks: {
            create: [{ title: "Siapkan rilis", description: "", assigneeName: null, dueDate: null, status: "todo" }],
            update: [],
          },
          decisions: { create: [], update: [] },
          openQuestions: { create: [], update: [] },
        }),
      };
    });

    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const sysPromise = new Promise<Message>((resolve) => {
      s1.on("message:new", (msg) => {
        if (msg.role === "system") resolve(msg);
      });
    });

    await s1.emitWithAck("summarize:request");
    await sysPromise;

    const active = await itemService.listActiveItems(c1.workspace.id);
    expect(active.tasks).toHaveLength(0);
  });

  it("skips AI call and posts system message when no new messages to summarize", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const sysPromise = new Promise<Message>((resolve) => {
      s1.once("message:new", (msg) => resolve(msg));
    });

    const ack = await s1.emitWithAck("summarize:request");
    expect(ack).toEqual({ ok: true, queued: true });

    const sysMsg = await sysPromise;
    expect(sysMsg.role).toBe("system");
    expect(sysMsg.content).toBe("Tidak ada pesan baru untuk dirangkum");
    expect(generateTextMock).not.toHaveBeenCalled();
  });

  it("posts system error message and keeps queue running when summarize fails twice", async () => {
    generateTextMock.mockResolvedValue({ text: "not json" });

    const c1 = await workspaceService.createWorkspace("Budi");
    await messageService.createMessage({
      workspaceId: c1.workspace.id,
      participantId: c1.participant.id,
      role: "user",
      content: "Kita rilis Jumat",
    });

    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const sysPromise = new Promise<Message>((resolve) => {
      s1.on("message:new", (msg) => {
        if (msg.role === "system") resolve(msg);
      });
    });

    await s1.emitWithAck("summarize:request");
    const sysMsg = await sysPromise;
    expect(sysMsg.role).toBe("system");
    expect(generateTextMock).toHaveBeenCalledTimes(2);
    expect(queue.getStatus(c1.workspace.id)).toEqual({ processing: null, pending: 0 });
  });

  it("summarizes new messages and broadcasts upserted items", async () => {
    generateTextMock.mockResolvedValue({
      text: JSON.stringify({
        tasks: {
          create: [{ title: "Siapkan rilis", description: "", assigneeName: "Budi", dueDate: "Jumat", status: "todo" }],
          update: [],
        },
        decisions: { create: [], update: [] },
        openQuestions: { create: [], update: [] },
      }),
    });

    const c1 = await workspaceService.createWorkspace("Budi");
    await messageService.createMessage({
      workspaceId: c1.workspace.id,
      participantId: c1.participant.id,
      role: "user",
      content: "Budi tolong siapkan rilis untuk Jumat",
    });

    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const itemPromise = new Promise<ItemUpsertedPayload>((resolve) => {
      s1.once("item:upserted", (payload) => resolve(payload));
    });

    await s1.emitWithAck("summarize:request");
    const upserted = await itemPromise;
    expect(upserted.itemType).toBe("task");
    if (upserted.itemType === "task") {
      expect(upserted.item.title).toBe("Siapkan rilis");
      expect(upserted.item.assigneeParticipantId).toBe(c1.participant.id);
      expect(upserted.item.source).toBe("ai");
    }
  });

  it("sends current ai:status immediately when a new client joins and deduplicates summarize:request", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    generateTextMock.mockImplementation(async () => {
      await gate;
      return {
        text: JSON.stringify({
          tasks: { create: [], update: [] },
          decisions: { create: [], update: [] },
          openQuestions: { create: [], update: [] },
        }),
      };
    });

    const c1 = await workspaceService.createWorkspace("Budi");
    const c2 = await workspaceService.joinWorkspace(c1.workspace.code, "Ani");
    await messageService.createMessage({
      workspaceId: c1.workspace.id,
      participantId: c1.participant.id,
      role: "user",
      content: "Diskusi dimulai",
    });

    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const ack1 = await s1.emitWithAck("summarize:request");
    const ack2 = await s1.emitWithAck("summarize:request");
    expect(ack1).toEqual({ ok: true, queued: true });
    expect(ack2).toEqual({ ok: true, queued: false });

    const statusPromise = new Promise<AiStatus>((resolve) => {
      const s2: TestSocket = ioClient(`http://127.0.0.1:${port}`, {
        auth: { sessionToken: c2.sessionToken },
        transports: ["websocket"],
        forceNew: true,
      });
      sockets.push(s2);
      s2.once("ai:status", (st) => resolve(st));
    });

    const initialStatus = await statusPromise;
    expect(initialStatus.processing).toBe("summarize");
    release();
  });
});
