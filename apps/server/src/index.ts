import http from "node:http";
import type { ClientToServerEvents, ServerToClientEvents } from "@gcc/shared";
import { generateText, streamText } from "ai";
import { Server } from "socket.io";
import { createAiModel } from "./ai/client.js";
import { createAiOrchestrator } from "./ai/orchestrator.js";
import { AiQueue } from "./ai/queue.js";
import { createApp } from "./app.js";
import { createDb } from "./db/client.js";
import { loadEnv } from "./env.js";
import { createItemService } from "./services/item.service.js";
import { createMessageService } from "./services/message.service.js";
import { createWorkspaceService } from "./services/workspace.service.js";
import { createItemSocketHandlers } from "./socket/item-handlers.js";
import { registerSocketHandlers, workspaceRoom } from "./socket/register.js";

const env = loadEnv();
const { db } = createDb(env.DATABASE_URL);
const workspaceService = createWorkspaceService(db);
const messageService = createMessageService(db);
const itemService = createItemService(db);

const app = createApp({ db, workspaceService, messageService, itemService });
const server = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: { origin: "*" },
});

const model = createAiModel(env);
const aiQueue = new AiQueue({
  timeoutMs: env.AI_TIMEOUT_MS,
  onStatus: (workspaceId, status) => {
    io.to(workspaceRoom(workspaceId)).emit("ai:status", status);
  },
});

const orchestrator = createAiOrchestrator({
  db,
  io,
  queue: aiQueue,
  aiDeps: {
    generateText: (args) =>
      generateText({
        model,
        system: args.system,
        prompt: args.prompt,
        abortSignal: args.abortSignal,
      }),
    streamText: (args) =>
      streamText({
        model,
        system: args.system,
        prompt: args.prompt,
        abortSignal: args.abortSignal,
      }),
  },
  services: { workspaceService, messageService, itemService },
});

registerSocketHandlers({
  io,
  workspaceService,
  messageService,
  itemHandlers: createItemSocketHandlers(io, itemService),
  aiHandlers: orchestrator,
});

server.listen(env.PORT, () => {
  console.log(`Server listening on http://localhost:${env.PORT}`);
});
