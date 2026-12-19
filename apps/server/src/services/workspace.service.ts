import crypto from "node:crypto";
import { ParticipantNameSchema, WorkspaceCodeSchema, type Participant, type Workspace } from "@gcc/shared";
import { and, eq } from "drizzle-orm";
import type { AppDb } from "../db/client.js";
import { participants, workspaces } from "../db/schema.js";
import { ConflictError, NotFoundError, getPgErrorCode } from "../errors.js";

const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function generateWorkspaceCode(): string {
  const bytes = crypto.randomBytes(6);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

export function serializeWorkspace(row: typeof workspaces.$inferSelect): Workspace {
  return {
    id: row.id,
    code: row.code,
    createdAt: row.createdAt.toISOString(),
    lastSummarizedMessageId:
      row.lastSummarizedMessageId !== null ? row.lastSummarizedMessageId.toString() : null,
  };
}

export function serializeParticipant(row: typeof participants.$inferSelect): Participant {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface SessionInfo {
  workspace: Workspace;
  participant: Participant;
}

export interface JoinResult extends SessionInfo {
  sessionToken: string;
}

export function createWorkspaceService(db: AppDb) {
  return {
    async createWorkspace(rawName: string): Promise<JoinResult> {
      const name = ParticipantNameSchema.parse(rawName);
      const maxAttempts = 5;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const code = generateWorkspaceCode();
        const sessionToken = crypto.randomUUID();
        try {
          const result = await db.transaction(async (tx) => {
            const [workspaceRow] = await tx.insert(workspaces).values({ code }).returning();
            const [participantRow] = await tx
              .insert(participants)
              .values({
                workspaceId: workspaceRow.id,
                name,
                sessionToken,
              })
              .returning();
            return { workspaceRow, participantRow };
          });
          return {
            workspace: serializeWorkspace(result.workspaceRow),
            participant: serializeParticipant(result.participantRow),
            sessionToken,
          };
        } catch (err) {
          if (getPgErrorCode(err) === "23505" && attempt < maxAttempts - 1) {
            continue;
          }
          throw err;
        }
      }

      throw new Error("Gagal membuat kode workspace unik");
    },

    async joinWorkspace(rawCode: string, rawName: string): Promise<JoinResult> {
      const code = WorkspaceCodeSchema.parse(rawCode);
      const name = ParticipantNameSchema.parse(rawName);

      const [workspaceRow] = await db.select().from(workspaces).where(eq(workspaces.code, code));
      if (!workspaceRow) {
        throw new NotFoundError("Workspace tidak ditemukan");
      }

      const [existing] = await db
        .select()
        .from(participants)
        .where(and(eq(participants.workspaceId, workspaceRow.id), eq(participants.name, name)));
      if (existing) {
        throw new ConflictError(`Nama "${name}" sudah digunakan di workspace ini`);
      }

      const sessionToken = crypto.randomUUID();
      try {
        const [participantRow] = await db
          .insert(participants)
          .values({
            workspaceId: workspaceRow.id,
            name,
            sessionToken,
          })
          .returning();
        return {
          workspace: serializeWorkspace(workspaceRow),
          participant: serializeParticipant(participantRow),
          sessionToken,
        };
      } catch (err) {
        if (getPgErrorCode(err) === "23505") {
          throw new ConflictError(`Nama "${name}" sudah digunakan di workspace ini`);
        }
        throw err;
      }
    },

    async resumeSession(token: string): Promise<SessionInfo | null> {
      const trimmed = token.trim();
      if (!trimmed) return null;

      const rows = await db
        .select({
          participant: participants,
          workspace: workspaces,
        })
        .from(participants)
        .innerJoin(workspaces, eq(participants.workspaceId, workspaces.id))
        .where(eq(participants.sessionToken, trimmed));

      if (rows.length === 0) return null;
      return {
        workspace: serializeWorkspace(rows[0].workspace),
        participant: serializeParticipant(rows[0].participant),
      };
    },

    async listParticipants(workspaceId: string): Promise<Participant[]> {
      const rows = await db
        .select()
        .from(participants)
        .where(eq(participants.workspaceId, workspaceId));
      return rows.map(serializeParticipant);
    },
  };
}

export type WorkspaceService = ReturnType<typeof createWorkspaceService>;
