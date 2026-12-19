import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("server smoke", () => {
  it("responds to GET /api/health", async () => {
    const app = createApp();
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});
