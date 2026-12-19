import http from "node:http";
import type { ClientToServerEvents, Message, Participant, ServerToClientEvents } from "@gcc/shared";
import { Server } from "socket.io";
import { io as ioClient, type Socket } from "socket.io-client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createDb } from "../db/client.js";
import { resetTestDb, runMigrations } from "../db/test-helpers.js";
import { loadEnv } from "../env.js";
import { createMessageService } from "../services/message.service.js";
import { createWorkspaceService } from "../services/workspace.service.js";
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

describe("messages and socket basics", () => {
  const env = loadEnv();
  const { db, pool } = createDb(env.TEST_DATABASE_URL);
  const workspaceService = createWorkspaceService(db);
  const messageService = createMessageService(db);
  const app = createApp({ db, workspaceService, messageService });
  const server = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: { origin: "*" },
  });
  registerSocketHandlers({ io, workspaceService, messageService });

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

  it("broadcasts message:send to two clients in the same workspace", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    const c2 = await workspaceService.joinWorkspace(c1.workspace.code, "Ani");

    const s1 = await connectSocket(port, c1.sessionToken);
    const s2 = await connectSocket(port, c2.sessionToken);
    sockets.push(s1, s2);

    const p1 = waitForEvent<Message>(s1, "message:new");
    const p2 = waitForEvent<Message>(s2, "message:new");

    const ack = await s1.emitWithAck("message:send", { content: "Halo semua!" });
    expect(ack.ok).toBe(true);

    const [m1, m2] = await Promise.all([p1, p2]);
    expect(m1.content).toBe("Halo semua!");
    expect(m1.participantName).toBe("Budi");
    expect(m2.id).toBe(m1.id);
  });

  it("rejects empty or >4000 char message via ack", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    const s1 = await connectSocket(port, c1.sessionToken);
    sockets.push(s1);

    const emptyAck = await s1.emitWithAck("message:send", { content: "   " });
    expect(emptyAck.ok).toBe(false);

    const longAck = await s1.emitWithAck("message:send", { content: "a".repeat(4001) });
    expect(longAck.ok).toBe(false);
  });

  it("deduplicates presence for same participant across two tabs and updates on disconnect", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    const s1a = await connectSocket(port, c1.sessionToken);
    sockets.push(s1a);

    const seenAfterTab2 = waitForEvent<Participant[]>(s1a, "presence:update");
    const s1b = await connectSocket(port, c1.sessionToken);
    sockets.push(s1b);

    const listWithTwoTabs = await seenAfterTab2;
    expect(listWithTwoTabs).toHaveLength(1);
    expect(listWithTwoTabs[0].name).toBe("Budi");

    const seenAfterCloseTab2 = waitForEvent<Participant[]>(s1a, "presence:update");
    s1b.disconnect();
    const listAfterOneCloses = await seenAfterCloseTab2;
    expect(listAfterOneCloses).toHaveLength(1);
  });

  it("paginates older messages using before cursor", async () => {
    const c1 = await workspaceService.createWorkspace("Budi");
    for (let i = 1; i <= 55; i++) {
      await messageService.createMessage({
        workspaceId: c1.workspace.id,
        participantId: c1.participant.id,
        role: "user",
        content: `Msg ${i}`,
      });
    }

    const page1 = await request(app)
      .get(`/api/workspaces/${c1.workspace.code}/messages`)
      .set("x-session-token", c1.sessionToken);
    expect(page1.status).toBe(200);
    expect(page1.body.messages).toHaveLength(50);
    expect(page1.body.hasMore).toBe(true);
    expect(page1.body.messages[0].content).toBe("Msg 6");
    expect(page1.body.messages[49].content).toBe("Msg 55");

    const before = page1.body.messages[0].id as string;
    const page2 = await request(app)
      .get(`/api/workspaces/${c1.workspace.code}/messages?before=${before}`)
      .set("x-session-token", c1.sessionToken);
    expect(page2.status).toBe(200);
    expect(page2.body.messages).toHaveLength(5);
    expect(page2.body.hasMore).toBe(false);
    expect(page2.body.messages[0].content).toBe("Msg 1");
    expect(page2.body.messages[4].content).toBe("Msg 5");
  });
});
