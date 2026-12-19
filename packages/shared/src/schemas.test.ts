import { describe, expect, it } from "vitest";
import {
  AI_MENTION_REGEX,
  DecisionCreateInputSchema,
  MessageContentSchema,
  OpenQuestionCreateInputSchema,
  ParticipantNameSchema,
  SummaryResultSchema,
  TaskCreateInputSchema,
  WorkspaceCodeSchema,
} from "./index.js";

describe("shared schemas", () => {
  it("normalizes lowercase workspace code and rejects invalid codes", () => {
    expect(WorkspaceCodeSchema.parse("k7p2qx")).toBe("K7P2QX");
    expect(WorkspaceCodeSchema.safeParse("ABC").success).toBe(false);
    expect(WorkspaceCodeSchema.safeParse("ABC-12").success).toBe(false);
  });

  it("trims participant name and enforces 1..32 chars", () => {
    expect(ParticipantNameSchema.parse("  Budi  ")).toBe("Budi");
    expect(ParticipantNameSchema.safeParse("   ").success).toBe(false);
    expect(ParticipantNameSchema.safeParse("a".repeat(33)).success).toBe(false);
  });

  it("enforces message content 1..4000 chars", () => {
    expect(MessageContentSchema.safeParse("").success).toBe(false);
    expect(MessageContentSchema.safeParse("x".repeat(4001)).success).toBe(false);
    expect(MessageContentSchema.parse("  Halo  ")).toBe("Halo");
  });

  it("detects @ai mentions accurately", () => {
    expect(AI_MENTION_REGEX.test("@ai tolong bantu")).toBe(true);
    expect(AI_MENTION_REGEX.test("halo @AI, risikonya?")).toBe(true);
    expect(AI_MENTION_REGEX.test("email@ai.com")).toBe(false);
    expect(AI_MENTION_REGEX.test("@air")).toBe(false);
  });

  it("validates item create inputs with sensible defaults", () => {
    expect(TaskCreateInputSchema.parse({ title: "Rilis" })).toEqual({
      title: "Rilis",
      description: "",
      assigneeParticipantId: null,
      assigneeName: null,
      dueDate: null,
      status: "todo",
    });
    expect(DecisionCreateInputSchema.parse({ content: "Pakai Postgres" })).toEqual({
      content: "Pakai Postgres",
      rationale: "",
      decidedBy: "",
    });
    expect(OpenQuestionCreateInputSchema.parse({ question: "Kapan rilis?" })).toEqual({
      question: "Kapan rilis?",
      context: "",
      status: "open",
      answer: null,
    });
  });

  it("validates SummaryResultSchema create/update shape and rejects bad status", () => {
    const valid = {
      tasks: {
        create: [{ title: "Rilis", description: "", assigneeName: "Budi", dueDate: null, status: "todo" }],
        update: [{ id: "u1", status: "doing" }],
      },
      decisions: { create: [], update: [] },
      openQuestions: {
        create: [{ question: "Kapan rilis?", context: "", status: "open", answer: null }],
        update: [],
      },
    };
    expect(SummaryResultSchema.safeParse(valid).success).toBe(true);
    expect(
      SummaryResultSchema.safeParse({
        ...valid,
        tasks: { create: [{ title: "X", status: "invalid" }], update: [] },
      }).success
    ).toBe(false);
  });
});
