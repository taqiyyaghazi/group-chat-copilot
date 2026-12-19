import { WorkspaceCodeSchema } from "@gcc/shared";
import { Router } from "express";
import type { ItemService } from "../services/item.service.js";
import type { WorkspaceService } from "../services/workspace.service.js";
import { requireSession, type AuthedRequest } from "./session.routes.js";

export function createItemRouter(workspaceService: WorkspaceService, itemService: ItemService) {
  const router = Router({ mergeParams: true });

  router.get("/", requireSession(workspaceService), async (req, res, next) => {
    try {
      const session = (req as AuthedRequest).session!;
      const code = WorkspaceCodeSchema.parse(req.params.code);
      if (session.workspace.code !== code) {
        res.status(403).json({ error: "Akses ditolak untuk workspace ini" });
        return;
      }
      const items = await itemService.listActiveItems(session.workspace.id);
      res.json(items);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
