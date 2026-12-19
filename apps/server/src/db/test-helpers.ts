import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { AppDb } from "./client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_FOLDER = path.resolve(__dirname, "../../drizzle");

export async function runMigrations(db: AppDb) {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

export async function resetTestDb(db: AppDb) {
  await db.execute(
    sql`TRUNCATE TABLE tasks, decisions, open_questions, messages, participants, workspaces RESTART IDENTITY CASCADE`
  );
}
