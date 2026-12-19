import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root monorepo .env first, then allow apps/server/.env to override if present
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config();

const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1).default("postgresql://gcc:gcc@localhost:5432/gcc"),
  TEST_DATABASE_URL: z.string().min(1).default("postgresql://gcc:gcc@localhost:5432/gcc_test"),
  AI_BASE_URL: z.string().url().default("http://localhost:20128/v1"),
  AI_API_KEY: z.string().default(""),
  AI_MODEL: z.string().min(1).default("my-combo"),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
  PORT: z.coerce.number().int().positive().default(3001),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  return EnvSchema.parse(raw);
}
