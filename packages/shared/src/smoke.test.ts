import { describe, expect, it } from "vitest";
import { SHARED_VERSION } from "./index.js";

describe("shared smoke", () => {
  it("exports version", () => {
    expect(SHARED_VERSION).toBe("0.1.0");
  });
});
