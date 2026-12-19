import { Router } from "express";
import type { RequestHandler } from "express";
import type { SessionInfo, WorkspaceService } from "../services/workspace.service.js";

export interface AuthedRequest {
  session?: SessionInfo;
}

export function requireSession(workspaceService: WorkspaceService): RequestHandler {
  return async (req, res, next) => {
    try {
      const rawToken = req.header("x-session-token");
      if (!rawToken) {
        res.status(401).json({ error: "Token sesi tidak ditemukan" });
        return;
      }
      const session = await workspaceService.resumeSession(rawToken);
      if (!session) {
        res.status(401).json({ error: "Sesi tidak valid" });
        return;
      }
      (req as AuthedRequest).session = session;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function createSessionRouter(workspaceService: WorkspaceService) {
  const router = Router();
  router.get("/", requireSession(workspaceService), (req, res) => {
    res.json((req as AuthedRequest).session);
  });
  return router;
}
