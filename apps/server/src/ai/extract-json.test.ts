import { describe, expect, it, vi } from "vitest";
import { extractJson, runSummarizeModel } from "./extract-json.js";

const VALID_SUMMARY = {
  tasks: {
    create: [{ title: "Rilis", description: "", assigneeName: "Budi", dueDate: null, status: "todo" }],
    update: [],
  },
  decisions: { create: [], update: [] },
  openQuestions: { create: [], update: [] },
};

describe("extractJson and runSummarizeModel", () => {
  it("extracts JSON from raw text, ```json fence, and surrounding prose", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson("Berikut hasilnya:\n```json\n{\"a\": 2}\n```\nSemoga membantu.")).toEqual({
      a: 2,
    });
    expect(extractJson('Halo, ini datanya: {"a": 3} terima kasih!')).toEqual({ a: 3 });
  });

  it("retries once with validation error feedback and succeeds on second try", async () => {
    const generateText = vi
      .fn()
      .mockResolvedValueOnce({ text: '{"tasks":{"create":[{"title":"X","status":"wrong"}]}}' })
      .mockResolvedValueOnce({ text: `\`\`\`json\n${JSON.stringify(VALID_SUMMARY)}\n\`\`\`` });

    const result = await runSummarizeModel(
      { generateText },
      { system: "sys", prompt: "prompt awal" }
    );

    expect(result).toEqual(VALID_SUMMARY);
    expect(generateText).toHaveBeenCalledTimes(2);
    expect(generateText.mock.calls[1][0].prompt).toContain("prompt awal");
    expect(generateText.mock.calls[1][0].prompt.toLowerCase()).toContain("json");
  });

  it("throws when both attempts return invalid JSON or fail Zod validation", async () => {
    const generateText = vi
      .fn()
      .mockResolvedValueOnce({ text: "bukan json sama sekali" })
      .mockResolvedValueOnce({ text: "masih bukan json" });

    await expect(
      runSummarizeModel({ generateText }, { system: "sys", prompt: "prompt awal" })
    ).rejects.toThrow();
    expect(generateText).toHaveBeenCalledTimes(2);
  });
});
