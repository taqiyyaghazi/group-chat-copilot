import { describe, expect, it } from "vitest";
import type { Participant, SummaryResult, WorkspaceItems } from "@gcc/shared";
import { planMerge } from "./merge.js";

const now = new Date().toISOString();
const wsId = "00000000-0000-4000-8000-000000000001";
const participants: Participant[] = [
  { id: "00000000-0000-4000-8000-000000000011", workspaceId: wsId, name: "Budi", createdAt: now },
  { id: "00000000-0000-4000-8000-000000000012", workspaceId: wsId, name: "Ani", createdAt: now },
];

const emptyItems = (): WorkspaceItems => ({ tasks: [], decisions: [], openQuestions: [] });

describe("planMerge", () => {
  it("allows updating untouched AI items", () => {
    const active: WorkspaceItems = {
      ...emptyItems(),
      tasks: [
        {
          id: "t-ai",
          workspaceId: wsId,
          title: "Siapkan rilis",
          description: "",
          assigneeParticipantId: null,
          assigneeName: null,
          dueDate: null,
          status: "todo",
          source: "ai",
          editedByHuman: false,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    const result: SummaryResult = {
      tasks: { create: [], update: [{ id: "t-ai", status: "doing" }] },
      decisions: { create: [], update: [] },
      openQuestions: { create: [], update: [] },
    };

    const plan = planMerge(active, emptyItems(), result, participants);
    expect(plan.tasks.updates).toHaveLength(1);
    expect(plan.tasks.updates[0].id).toBe("t-ai");
    expect(plan.tasks.updates[0].patch.status).toBe("doing");
    expect(plan.tasks.skipped).toHaveLength(0);
  });

  it("skips updates to manual items or AI items edited by human", () => {
    const active: WorkspaceItems = {
      ...emptyItems(),
      tasks: [
        {
          id: "t-manual",
          workspaceId: wsId,
          title: "Manual task",
          description: "",
          assigneeParticipantId: null,
          assigneeName: null,
          dueDate: null,
          status: "todo",
          source: "manual",
          editedByHuman: false,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: "t-edited",
          workspaceId: wsId,
          title: "Edited AI task",
          description: "",
          assigneeParticipantId: null,
          assigneeName: null,
          dueDate: null,
          status: "todo",
          source: "ai",
          editedByHuman: true,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    const result: SummaryResult = {
      tasks: {
        create: [],
        update: [
          { id: "t-manual", status: "done" },
          { id: "t-edited", status: "done" },
        ],
      },
      decisions: { create: [], update: [] },
      openQuestions: { create: [], update: [] },
    };

    const plan = planMerge(active, emptyItems(), result, participants);
    expect(plan.tasks.updates).toHaveLength(0);
    expect(plan.tasks.skipped).toHaveLength(2);
  });

  it("skips updates to unknown or deleted ids", () => {
    const deleted: WorkspaceItems = {
      ...emptyItems(),
      tasks: [
        {
          id: "t-deleted",
          workspaceId: wsId,
          title: "Deleted",
          description: "",
          assigneeParticipantId: null,
          assigneeName: null,
          dueDate: null,
          status: "todo",
          source: "ai",
          editedByHuman: false,
          deletedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    const result: SummaryResult = {
      tasks: {
        create: [],
        update: [
          { id: "hallucinated-id", status: "done" },
          { id: "t-deleted", status: "done" },
        ],
      },
      decisions: { create: [], update: [] },
      openQuestions: { create: [], update: [] },
    };

    const plan = planMerge(emptyItems(), deleted, result, participants);
    expect(plan.tasks.updates).toHaveLength(0);
    expect(plan.tasks.skipped).toHaveLength(2);
  });

  it("skips creates matching deleted items (case/whitespace insensitive)", () => {
    const deleted: WorkspaceItems = {
      ...emptyItems(),
      tasks: [
        {
          id: "t-del",
          workspaceId: wsId,
          title: "Tes Regresi",
          description: "",
          assigneeParticipantId: null,
          assigneeName: null,
          dueDate: null,
          status: "todo",
          source: "ai",
          editedByHuman: false,
          deletedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ],
      decisions: [
        {
          id: "d-del",
          workspaceId: wsId,
          content: "Pakai Redis",
          rationale: "",
          decidedBy: "",
          source: "ai",
          editedByHuman: false,
          deletedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ],
      openQuestions: [],
    };

    const result: SummaryResult = {
      tasks: {
        create: [
          { title: "  tes   regresi  ", description: "", assigneeName: null, dueDate: null, status: "todo" },
          { title: "Tugas Baru", description: "", assigneeName: null, dueDate: null, status: "todo" },
        ],
        update: [],
      },
      decisions: {
        create: [{ content: "pakai redis", rationale: "", decidedBy: "" }],
        update: [],
      },
      openQuestions: { create: [], update: [] },
    };

    const plan = planMerge(emptyItems(), deleted, result, participants);
    expect(plan.tasks.creates).toHaveLength(1);
    expect(plan.tasks.creates[0].title).toBe("Tugas Baru");
    expect(plan.tasks.skipped).toHaveLength(1);
    expect(plan.decisions.creates).toHaveLength(0);
    expect(plan.decisions.skipped).toHaveLength(1);
  });

  it("matches task assignee case-insensitively to participants", () => {
    const result: SummaryResult = {
      tasks: {
        create: [
          { title: "T1", description: "", assigneeName: "budi", dueDate: null, status: "todo" },
          { title: "T2", description: "", assigneeName: "Vendor Luar", dueDate: null, status: "todo" },
        ],
        update: [],
      },
      decisions: { create: [], update: [] },
      openQuestions: { create: [], update: [] },
    };

    const plan = planMerge(emptyItems(), emptyItems(), result, participants);
    expect(plan.tasks.creates[0].assigneeParticipantId).toBe(participants[0].id);
    expect(plan.tasks.creates[0].assigneeName).toBe("Budi");
    expect(plan.tasks.creates[1].assigneeParticipantId).toBeNull();
    expect(plan.tasks.creates[1].assigneeName).toBe("Vendor Luar");
  });
});
