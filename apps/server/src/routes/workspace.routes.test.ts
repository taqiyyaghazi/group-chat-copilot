import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createDb } from "../db/client.js";
import { resetTestDb, runMigrations } from "../db/test-helpers.js";
import { loadEnv } from "../env.js";

describe("workspace and session routes", () => {
  const env = loadEnv();
  const { db, pool } = createDb(env.TEST_DATABASE_URL);
  const app = createApp({ db });

  beforeAll(async () => {
    await runMigrations(db);
  });

  beforeEach(async () => {
    await resetTestDb(db);
  });

  afterAll(async () => {
    await pool.end();
  });

  it("creates workspace and joins creator as first participant", async () => {
    const res = await request(app).post("/api/workspaces").send({ name: "  Budi  " });
    expect(res.status).toBe(201);
    expect(res.body.workspace.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(res.body.participant.name).toBe("Budi");
    expect(typeof res.body.sessionToken).toBe("string");
  });

  it("normalizes lowercase code when joining", async () => {
    const created = await request(app).post("/api/workspaces").send({ name: "Budi" });
    const code: string = created.body.workspace.code;

    const joined = await request(app)
      .post(`/api/workspaces/${code.toLowerCase()}/join`)
      .send({ name: "  Ani  " });
    expect(joined.status).toBe(200);
    expect(joined.body.workspace.code).toBe(code);
    expect(joined.body.participant.name).toBe("Ani");
  });

  it("returns 404 when workspace code does not exist", async () => {
    const res = await request(app).post("/api/workspaces/ZZZZ99/join").send({ name: "Ani" });
    expect(res.status).toBe(404);
  });

  it("returns 409 when participant name already exists in workspace", async () => {
    const created = await request(app).post("/api/workspaces").send({ name: "Budi" });
    const code: string = created.body.workspace.code;

    const dup = await request(app).post(`/api/workspaces/${code}/join`).send({ name: "Budi" });
    expect(dup.status).toBe(409);
  });

  it("resumes session with valid token and returns 401 for invalid/missing token", async () => {
    const created = await request(app).post("/api/workspaces").send({ name: "Budi" });
    const token: string = created.body.sessionToken;

    const okRes = await request(app).get("/api/session").set("x-session-token", token);
    expect(okRes.status).toBe(200);
    expect(okRes.body.participant.name).toBe("Budi");

    const badRes = await request(app).get("/api/session").set("x-session-token", "invalid-token");
    expect(badRes.status).toBe(401);

    const missingRes = await request(app).get("/api/session");
    expect(missingRes.status).toBe(401);
  });
});
