import http from "node:http";
import type { ClientToServerEvents, ItemUpsertedPayload, ServerToClientEvents } from "@gcc/shared";
import { Server } from "socket.io";
import { io as ioClient, type Socket } from "socket.io-client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createDb } from "../db/client.js";
import { tasks } from "../db/schema.js";
import { resetTestDb, runMigrations } from "../db/test-helpers.js";
import { loadEnv } from "../env.js";
import { createItemService } from "../services/item.service.js";
import { createMessageService } from "../services/message.service.js";
import { createWorkspaceService } from "../services/workspace.service.js";
import { createItemSocketHandlers } from "./item-handlers.js";
import { registerSocketHandlers } from "./register.js";

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(socket: TestSocket, event: keyof ServerToClientEvents): Promise<T> {
  return new Promise((resolve) => {
    socket.once(event as string, (data: T) => resolve(data));
  });
}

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

describe("workspace items CRUD", () => {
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
  registerSocketHandlers({
    io,
    workspaceService,
    messageService,
    itemHandlers: createItemSocketHandlers(io, itemService),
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

  it("creates manual item with source=manual and broadcasts item:upserted", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    const c2 = await workspaceService.joinWorkspace(c1.workspace.code, "Ani");
    const s1 = await connectSocket(port, c1.sessionToken);
    const s2 = await connectSocket(port, c2.sessionToken);
    sockets.push(s1, s2);

    const upsertedP = waitForEvent<ItemUpsertedPayload>(s2, "item:upserted");
    const ack = await s1.emitWithAck("item:create", {
      itemType: "task",
      data: {
        title: "Tes regresi",
        description: "",
        assigneeParticipantId: null,
        assigneeName: "Budi",
        dueDate: "Jumat",
        status: "todo",
      },
    });
    expect(ack.ok).toBe(true);

    const broadcasted = await upsertedP;
    expect(broadcasted.itemType).toBe("task");
    expect(broadcasted.item.source).toBe("manual");
    expect(broadcasted.item.editedByHuman).toBe(false);
  });

  it("sets editedByHuman=true when an AI item is edited manually", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    const [aiTask] = await db
      .insert(tasks)
      .values({
        workspaceId: c1.workspace.id,
        title: "Rilis MVP",
        source: "ai",
        editedByHuman: false,
      })
      .returning();

    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const ack = await s1.emitWithAck("item:update", {
      itemType: "task",
      id: aiTask.id,
      data: { status: "doing" },
    });
    expect(ack.ok).toBe(true);
    if (ack.ok && ack.itemType === "task") {
      expect(ack.item.source).toBe("ai");
      expect(ack.item.editedByHuman).toBe(true);
      expect(ack.item.status).toBe("doing");
    }
  });

  it("soft deletes item so GET /items excludes it and broadcasts item:deleted", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    const created = await itemService.createManualItem(c1.workspace.id, "decision", {
      content: "Pakai Postgres",
      rationale: "Stabil",
      decidedBy: "Tim",
    });

    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const deletedP = waitForEvent<{ itemType: string; id: string }>(s1, "item:deleted");
    const ack = await s1.emitWithAck("item:delete", {
      itemType: "decision",
      id: created.item.id,
    });
    expect(ack.ok).toBe(true);

    const deletedEvent = await deletedP;
    expect(deletedEvent).toEqual({ itemType: "decision", id: created.item.id });

    const res = await request(app)
      .get(`/api/workspaces/${c1.workspace.code}/items`)
      .set("x-session-token", c1.sessionToken);
    expect(res.status).toBe(200);
    expect(res.body.decisions).toHaveLength(0);
  });
});
