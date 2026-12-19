import { ItemTypeSchema, type ClientToServerEvents, type ServerToClientEvents } from "@gcc/shared";
import type { Socket } from "socket.io";
import { ZodError } from "zod";
import type { ItemService } from "../services/item.service.js";
import type { SessionInfo } from "../services/workspace.service.js";
import type { AppIo } from "./register.js";

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export function createItemSocketHandlers(io: AppIo, itemService: ItemService) {
  return (socket: AppSocket, session: SessionInfo, room: string) => {
    socket.on("item:create", async (payload, ack) => {
      try {
        const itemType = ItemTypeSchema.parse(payload?.itemType);
        const upserted = await itemService.createManualItem(
          session.workspace.id,
          itemType,
          payload?.data
        );
        io.to(room).emit("item:upserted", upserted);
        ack({ ok: true, ...upserted });
      } catch (err) {
        const msg = err instanceof ZodError ? err.issues[0]?.message ?? "Input tidak valid" : "Gagal menambah item";
        ack({ ok: false, error: msg });
      }
    });

    socket.on("item:update", async (payload, ack) => {
      try {
        const itemType = ItemTypeSchema.parse(payload?.itemType);
        if (!payload?.id) {
          ack({ ok: false, error: "ID item tidak valid" });
          return;
        }
        const upserted = await itemService.updateManualItem(
          session.workspace.id,
          itemType,
          payload.id,
          payload.data
        );
        if (!upserted) {
          ack({ ok: false, error: "Item tidak ditemukan" });
          return;
        }
        io.to(room).emit("item:upserted", upserted);
        ack({ ok: true, ...upserted });
      } catch (err) {
        const msg = err instanceof ZodError ? err.issues[0]?.message ?? "Input tidak valid" : "Gagal mengubah item";
        ack({ ok: false, error: msg });
      }
    });

    socket.on("item:delete", async (payload, ack) => {
      try {
        const itemType = ItemTypeSchema.parse(payload?.itemType);
        if (!payload?.id) {
          ack({ ok: false, error: "ID item tidak valid" });
          return;
        }
        const ok = await itemService.softDeleteItem(session.workspace.id, itemType, payload.id);
        if (!ok) {
          ack({ ok: false, error: "Item tidak ditemukan" });
          return;
        }
        io.to(room).emit("item:deleted", { itemType, id: payload.id });
        ack({ ok: true, itemType, id: payload.id });
      } catch {
        ack({ ok: false, error: "Gagal menghapus item" });
      }
    });
  };
}
