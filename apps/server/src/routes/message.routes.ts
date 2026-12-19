import { WorkspaceCodeSchema } from "@gcc/shared";
import { Router } from "express";
import type { MessageService } from "../services/message.service.js";
import type { WorkspaceService } from "../services/workspace.service.js";
import { requireSession, type AuthedRequest } from "./session.routes.js";

export function createMessageRouter(
  workspaceService: WorkspaceService,
  messageService: MessageService
) {
  const router = Router({ mergeParams: true });

  router.get("/", requireSession(workspaceService), async (req, res, next) => {
    try {
      const session = (req as AuthedRequest).session!;
      const code = WorkspaceCodeSchema.parse(req.params.code);
      if (session.workspace.code !== code) {
        res.status(403).json({ error: "Akses ditolak untuk workspace ini" });
        return;
      }

      const before = typeof req.query.before === "string" ? req.query.before : undefined;
      const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 50;
      const result = await messageService.listMessages(session.workspace.id, {
        before,
        limit: Number.isFinite(limit) ? limit : 50,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
