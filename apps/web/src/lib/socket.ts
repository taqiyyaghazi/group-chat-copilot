import type { ClientToServerEvents, ServerToClientEvents } from "@gcc/shared";
import { io, type Socket } from "socket.io-client";

export type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function createTypedSocket(sessionToken: string): TypedSocket {
  return io({
    auth: { sessionToken },
    transports: ["websocket", "polling"],
  });
}
