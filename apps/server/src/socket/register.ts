import {
  AI_MENTION_REGEX,
  MessageContentSchema,
  type AiStatus,
  type ClientToServerEvents,
  type Message,
  type ServerToClientEvents,
} from "@gcc/shared";
import type { Server, Socket } from "socket.io";
import type { MessageService } from "../services/message.service.js";
import type { SessionInfo, WorkspaceService } from "../services/workspace.service.js";
import { PresenceTracker } from "./presence.js";

export type AppIo = Server<ClientToServerEvents, ServerToClientEvents>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export interface SocketHandlerDeps {
  io: AppIo;
  workspaceService: WorkspaceService;
  messageService: MessageService;
  itemHandlers?: (socket: AppSocket, session: SessionInfo, room: string) => void;
  aiHandlers?: {
    enqueueAsk: (workspaceId: string, triggerMessage?: Message) => boolean;
    enqueueSummarize: (workspaceId: string) => boolean;
    getStatus: (workspaceId: string) => AiStatus;
  };
}

export function workspaceRoom(workspaceId: string): string {
  return `workspace:${workspaceId}`;
}

export function registerSocketHandlers(deps: SocketHandlerDeps) {
  const { io, workspaceService, messageService, itemHandlers, aiHandlers } = deps;
  const presence = new PresenceTracker();

  io.use(async (socket, next) => {
    try {
      const token =
        typeof socket.handshake.auth?.sessionToken === "string"
          ? socket.handshake.auth.sessionToken
          : "";
      if (!token) {
        next(new Error("Unauthorized"));
        return;
      }
      const session = await workspaceService.resumeSession(token);
      if (!session) {
        next(new Error("Unauthorized"));
        return;
      }
      socket.data.session = session;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const session = socket.data.session as SessionInfo;
    const room = workspaceRoom(session.workspace.id);
    socket.join(room);

    const online = presence.add(session.workspace.id, session.participant, socket.id);
    io.to(room).emit("presence:update", online);

    if (aiHandlers) {
      socket.emit("ai:status", aiHandlers.getStatus(session.workspace.id));
    }

    socket.on("message:send", async (payload, ack) => {
      try {
        const parsed = MessageContentSchema.safeParse(payload?.content);
        if (!parsed.success) {
          ack({ ok: false, error: parsed.error.issues[0]?.message ?? "Pesan tidak valid" });
          return;
        }
        const message = await messageService.createMessage({
          workspaceId: session.workspace.id,
          participantId: session.participant.id,
          role: "user",
          content: parsed.data,
        });
        io.to(room).emit("message:new", message);
        ack({ ok: true, message });

        if (aiHandlers && AI_MENTION_REGEX.test(parsed.data)) {
          aiHandlers.enqueueAsk(session.workspace.id, message);
        }
      } catch (err) {
        console.error("message:send failed", err);
        ack({ ok: false, error: "Gagal mengirim pesan" });
      }
    });

    if (aiHandlers) {
      socket.on("ai:ask", async (payload, ack) => {
        try {
          const raw = typeof payload?.content === "string" ? payload.content.trim() : "";
          if (raw.length > 0) {
            const withPrefix = AI_MENTION_REGEX.test(raw) ? raw : `@ai ${raw}`;
            const parsed = MessageContentSchema.safeParse(withPrefix);
            if (!parsed.success) {
              ack({ ok: false, error: parsed.error.issues[0]?.message ?? "Pesan tidak valid" });
              return;
            }
            const message = await messageService.createMessage({
              workspaceId: session.workspace.id,
              participantId: session.participant.id,
              role: "user",
              content: parsed.data,
            });
            io.to(room).emit("message:new", message);
            const queued = aiHandlers.enqueueAsk(session.workspace.id, message);
            ack({ ok: true, queued, message });
            return;
          }
          const queued = aiHandlers.enqueueAsk(session.workspace.id);
          ack({ ok: true, queued });
        } catch (err) {
          console.error("ai:ask failed", err);
          ack({ ok: false, error: "Gagal memanggil AI" });
        }
      });

      socket.on("summarize:request", (ack) => {
        const queued = aiHandlers.enqueueSummarize(session.workspace.id);
        ack({ ok: true, queued });
      });
    }

    if (itemHandlers) {
      itemHandlers(socket, session, room);
    }

    socket.on("disconnect", () => {
      const updated = presence.remove(socket.id);
      if (updated) {
        io.to(workspaceRoom(updated.workspaceId)).emit("presence:update", updated.participants);
      }
    });
  });

  return { presence };
}
