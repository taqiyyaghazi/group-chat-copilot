import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import type { AppDb } from "./db/client.js";
import { ConflictError, NotFoundError, UnauthorizedError } from "./errors.js";
import { createSessionRouter } from "./routes/session.routes.js";
import { createWorkspaceRouter } from "./routes/workspace.routes.js";
import { createWorkspaceService } from "./services/workspace.service.js";

export interface AppDeps {
  db?: AppDb;
}

export function createApp(deps: AppDeps = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  if (deps.db) {
    const workspaceService = createWorkspaceService(deps.db);
    app.use("/api/workspaces", createWorkspaceRouter(workspaceService));
    app.use("/api/session", createSessionRouter(workspaceService));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: err.issues[0]?.message ?? "Input tidak valid" });
      return;
    }
    if (err instanceof NotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    if (err instanceof ConflictError) {
      res.status(409).json({ error: err.message });
      return;
    }
    if (err instanceof UnauthorizedError) {
      res.status(401).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: "Terjadi kesalahan pada server" });
  });

  return app;
}
