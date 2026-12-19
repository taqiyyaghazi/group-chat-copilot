import { Router } from "express";
import type { WorkspaceService } from "../services/workspace.service.js";

export function createWorkspaceRouter(workspaceService: WorkspaceService) {
  const router = Router();

  router.post("/", async (req, res, next) => {
    try {
      const result = await workspaceService.createWorkspace(req.body?.name);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/:code/join", async (req, res, next) => {
    try {
      const result = await workspaceService.joinWorkspace(req.params.code, req.body?.name);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
