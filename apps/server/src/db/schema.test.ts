import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadEnv } from "../env.js";
import { createDb } from "./client.js";
import { participants, workspaces } from "./schema.js";
import { resetTestDb, runMigrations } from "./test-helpers.js";

describe("drizzle schema and constraints", () => {
  const env = loadEnv();
  const { db, pool } = createDb(env.TEST_DATABASE_URL);

  beforeAll(async () => {
    await runMigrations(db);
  });

  beforeEach(async () => {
    await resetTestDb(db);
  });

  afterAll(async () => {
    await pool.end();
  });

  it("enforces unique workspace code", async () => {
    await db.insert(workspaces).values({ code: "K7P2QX" });
    await expect(db.insert(workspaces).values({ code: "K7P2QX" })).rejects.toThrow();
  });

  it("enforces unique participant name per workspace, allowing same name across workspaces", async () => {
    const [w1] = await db.insert(workspaces).values({ code: "AAA111" }).returning();
    const [w2] = await db.insert(workspaces).values({ code: "BBB222" }).returning();

    await db.insert(participants).values({
      workspaceId: w1.id,
      name: "Budi",
      sessionToken: "tok-1",
    });

    await expect(
      db.insert(participants).values({
        workspaceId: w1.id,
        name: "Budi",
        sessionToken: "tok-2",
      })
    ).rejects.toThrow();

    await expect(
      db.insert(participants).values({
        workspaceId: w2.id,
        name: "Budi",
        sessionToken: "tok-3",
      })
    ).resolves.toBeDefined();
  });
});
