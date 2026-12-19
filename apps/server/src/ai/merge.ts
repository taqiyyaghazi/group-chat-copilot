import type {
  ItemUpsertedPayload,
  Participant,
  SummaryResult,
  WorkspaceItems,
} from "@gcc/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { AppDb } from "../db/client.js";
import { decisions, openQuestions, tasks, workspaces } from "../db/schema.js";
import {
  serializeDecision,
  serializeOpenQuestion,
  serializeTask,
} from "../services/item.service.js";

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function resolveAssignee(
  assigneeName: string | null | undefined,
  participants: Participant[]
): { assigneeParticipantId: string | null; assigneeName: string | null } {
  if (!assigneeName || !assigneeName.trim()) {
    return { assigneeParticipantId: null, assigneeName: null };
  }
  const normalized = normalizeText(assigneeName);
  const match = participants.find((p) => normalizeText(p.name) === normalized);
  if (match) {
    return { assigneeParticipantId: match.id, assigneeName: match.name };
  }
  return { assigneeParticipantId: null, assigneeName: assigneeName.trim() };
}

export interface TaskCreatePlan {
  title: string;
  description: string;
  assigneeParticipantId: string | null;
  assigneeName: string | null;
  dueDate: string | null;
  status: "todo" | "doing" | "done";
}

export interface TaskUpdatePlan {
  id: string;
  patch: Partial<TaskCreatePlan>;
}

export interface DecisionCreatePlan {
  content: string;
  rationale: string;
  decidedBy: string;
}

export interface DecisionUpdatePlan {
  id: string;
  patch: Partial<DecisionCreatePlan>;
}

export interface OpenQuestionCreatePlan {
  question: string;
  context: string;
  status: "open" | "resolved";
  answer: string | null;
}

export interface OpenQuestionUpdatePlan {
  id: string;
  patch: Partial<OpenQuestionCreatePlan>;
}

export interface MergePlan {
  tasks: { creates: TaskCreatePlan[]; updates: TaskUpdatePlan[]; skipped: string[] };
  decisions: { creates: DecisionCreatePlan[]; updates: DecisionUpdatePlan[]; skipped: string[] };
  openQuestions: {
    creates: OpenQuestionCreatePlan[];
    updates: OpenQuestionUpdatePlan[];
    skipped: string[];
  };
}

export function planMerge(
  existingActive: WorkspaceItems,
  deleted: WorkspaceItems,
  result: SummaryResult,
  participants: Participant[]
): MergePlan {
  const deletedTaskTitles = new Set(deleted.tasks.map((t) => normalizeText(t.title)));
  const deletedDecisionContents = new Set(deleted.decisions.map((d) => normalizeText(d.content)));
  const deletedOqQuestions = new Set(deleted.openQuestions.map((q) => normalizeText(q.question)));

  const activeTaskById = new Map(existingActive.tasks.map((t) => [t.id, t]));
  const activeDecisionById = new Map(existingActive.decisions.map((d) => [d.id, d]));
  const activeOqById = new Map(existingActive.openQuestions.map((q) => [q.id, q]));

  const plan: MergePlan = {
    tasks: { creates: [], updates: [], skipped: [] },
    decisions: { creates: [], updates: [], skipped: [] },
    openQuestions: { creates: [], updates: [], skipped: [] },
  };

  for (const draft of result.tasks.create) {
    if (deletedTaskTitles.has(normalizeText(draft.title))) {
      plan.tasks.skipped.push(`task:create:${draft.title}`);
      continue;
    }
    const assignee = resolveAssignee(draft.assigneeName, participants);
    plan.tasks.creates.push({
      title: draft.title,
      description: draft.description,
      assigneeParticipantId: assignee.assigneeParticipantId,
      assigneeName: assignee.assigneeName,
      dueDate: draft.dueDate,
      status: draft.status,
    });
  }

  for (const upd of result.tasks.update) {
    const existing = activeTaskById.get(upd.id);
    if (!existing || existing.source !== "ai" || existing.editedByHuman) {
      plan.tasks.skipped.push(`task:update:${upd.id}`);
      continue;
    }
    const patch: Partial<TaskCreatePlan> = {};
    if (upd.title !== undefined) patch.title = upd.title;
    if (upd.description !== undefined) patch.description = upd.description;
    if (upd.dueDate !== undefined) patch.dueDate = upd.dueDate;
    if (upd.status !== undefined) patch.status = upd.status;
    if (upd.assigneeName !== undefined) {
      const assignee = resolveAssignee(upd.assigneeName, participants);
      patch.assigneeParticipantId = assignee.assigneeParticipantId;
      patch.assigneeName = assignee.assigneeName;
    }
    if (Object.keys(patch).length > 0) {
      plan.tasks.updates.push({ id: upd.id, patch });
    }
  }

  for (const draft of result.decisions.create) {
    if (deletedDecisionContents.has(normalizeText(draft.content))) {
      plan.decisions.skipped.push(`decision:create:${draft.content}`);
      continue;
    }
    plan.decisions.creates.push({
      content: draft.content,
      rationale: draft.rationale,
      decidedBy: draft.decidedBy,
    });
  }

  for (const upd of result.decisions.update) {
    const existing = activeDecisionById.get(upd.id);
    if (!existing || existing.source !== "ai" || existing.editedByHuman) {
      plan.decisions.skipped.push(`decision:update:${upd.id}`);
      continue;
    }
    const patch: Partial<DecisionCreatePlan> = {};
    if (upd.content !== undefined) patch.content = upd.content;
    if (upd.rationale !== undefined) patch.rationale = upd.rationale;
    if (upd.decidedBy !== undefined) patch.decidedBy = upd.decidedBy;
    if (Object.keys(patch).length > 0) {
      plan.decisions.updates.push({ id: upd.id, patch });
    }
  }

  for (const draft of result.openQuestions.create) {
    if (deletedOqQuestions.has(normalizeText(draft.question))) {
      plan.openQuestions.skipped.push(`openQuestion:create:${draft.question}`);
      continue;
    }
    plan.openQuestions.creates.push({
      question: draft.question,
      context: draft.context,
      status: draft.status,
      answer: draft.answer,
    });
  }

  for (const upd of result.openQuestions.update) {
    const existing = activeOqById.get(upd.id);
    if (!existing || existing.source !== "ai" || existing.editedByHuman) {
      plan.openQuestions.skipped.push(`openQuestion:update:${upd.id}`);
      continue;
    }
    const patch: Partial<OpenQuestionCreatePlan> = {};
    if (upd.question !== undefined) patch.question = upd.question;
    if (upd.context !== undefined) patch.context = upd.context;
    if (upd.status !== undefined) patch.status = upd.status;
    if (upd.answer !== undefined) patch.answer = upd.answer;
    if (Object.keys(patch).length > 0) {
      plan.openQuestions.updates.push({ id: upd.id, patch });
    }
  }

  return plan;
}

export async function applySummary(
  db: AppDb,
  workspaceId: string,
  lastMessageId: string,
  plan: MergePlan
): Promise<{ upserted: ItemUpsertedPayload[] }> {
  const now = new Date();
  const upserted: ItemUpsertedPayload[] = [];

  await db.transaction(async (tx) => {
    for (const create of plan.tasks.creates) {
      const [row] = await tx
        .insert(tasks)
        .values({
          workspaceId,
          ...create,
          source: "ai",
          editedByHuman: false,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      upserted.push({ itemType: "task", item: serializeTask(row) });
    }

    for (const upd of plan.tasks.updates) {
      const [row] = await tx
        .update(tasks)
        .set({ ...upd.patch, updatedAt: now })
        .where(
          and(
            eq(tasks.id, upd.id),
            eq(tasks.workspaceId, workspaceId),
            eq(tasks.source, "ai"),
            eq(tasks.editedByHuman, false),
            isNull(tasks.deletedAt)
          )
        )
        .returning();
      if (row) upserted.push({ itemType: "task", item: serializeTask(row) });
    }

    for (const create of plan.decisions.creates) {
      const [row] = await tx
        .insert(decisions)
        .values({
          workspaceId,
          ...create,
          source: "ai",
          editedByHuman: false,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      upserted.push({ itemType: "decision", item: serializeDecision(row) });
    }

    for (const upd of plan.decisions.updates) {
      const [row] = await tx
        .update(decisions)
        .set({ ...upd.patch, updatedAt: now })
        .where(
          and(
            eq(decisions.id, upd.id),
            eq(decisions.workspaceId, workspaceId),
            eq(decisions.source, "ai"),
            eq(decisions.editedByHuman, false),
            isNull(decisions.deletedAt)
          )
        )
        .returning();
      if (row) upserted.push({ itemType: "decision", item: serializeDecision(row) });
    }

    for (const create of plan.openQuestions.creates) {
      const [row] = await tx
        .insert(openQuestions)
        .values({
          workspaceId,
          ...create,
          source: "ai",
          editedByHuman: false,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      upserted.push({ itemType: "openQuestion", item: serializeOpenQuestion(row) });
    }

    for (const upd of plan.openQuestions.updates) {
      const [row] = await tx
        .update(openQuestions)
        .set({ ...upd.patch, updatedAt: now })
        .where(
          and(
            eq(openQuestions.id, upd.id),
            eq(openQuestions.workspaceId, workspaceId),
            eq(openQuestions.source, "ai"),
            eq(openQuestions.editedByHuman, false),
            isNull(openQuestions.deletedAt)
          )
        )
        .returning();
      if (row) upserted.push({ itemType: "openQuestion", item: serializeOpenQuestion(row) });
    }

    await tx
      .update(workspaces)
      .set({ lastSummarizedMessageId: BigInt(lastMessageId) })
      .where(eq(workspaces.id, workspaceId));
  });

  return { upserted };
}
