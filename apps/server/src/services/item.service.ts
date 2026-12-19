import {
  DecisionCreateInputSchema,
  DecisionUpdateInputSchema,
  OpenQuestionCreateInputSchema,
  OpenQuestionUpdateInputSchema,
  TaskCreateInputSchema,
  TaskUpdateInputSchema,
  type Decision,
  type ItemType,
  type ItemUpsertedPayload,
  type OpenQuestion,
  type Task,
  type WorkspaceItems,
} from "@gcc/shared";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import type { AppDb } from "../db/client.js";
import { decisions, openQuestions, tasks } from "../db/schema.js";

export function serializeTask(row: typeof tasks.$inferSelect): Task {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    description: row.description,
    assigneeParticipantId: row.assigneeParticipantId,
    assigneeName: row.assigneeName,
    dueDate: row.dueDate,
    status: row.status,
    source: row.source,
    editedByHuman: row.editedByHuman,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeDecision(row: typeof decisions.$inferSelect): Decision {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    content: row.content,
    rationale: row.rationale,
    decidedBy: row.decidedBy,
    source: row.source,
    editedByHuman: row.editedByHuman,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeOpenQuestion(row: typeof openQuestions.$inferSelect): OpenQuestion {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    question: row.question,
    context: row.context,
    status: row.status,
    answer: row.answer,
    source: row.source,
    editedByHuman: row.editedByHuman,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createItemService(db: AppDb) {
  return {
    async listActiveItems(workspaceId: string): Promise<WorkspaceItems> {
      const [taskRows, decisionRows, oqRows] = await Promise.all([
        db
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspaceId), isNull(tasks.deletedAt)))
          .orderBy(asc(tasks.createdAt)),
        db
          .select()
          .from(decisions)
          .where(and(eq(decisions.workspaceId, workspaceId), isNull(decisions.deletedAt)))
          .orderBy(asc(decisions.createdAt)),
        db
          .select()
          .from(openQuestions)
          .where(
            and(eq(openQuestions.workspaceId, workspaceId), isNull(openQuestions.deletedAt))
          )
          .orderBy(asc(openQuestions.createdAt)),
      ]);
      return {
        tasks: taskRows.map(serializeTask),
        decisions: decisionRows.map(serializeDecision),
        openQuestions: oqRows.map(serializeOpenQuestion),
      };
    },

    async listDeletedItems(workspaceId: string): Promise<WorkspaceItems> {
      const [taskRows, decisionRows, oqRows] = await Promise.all([
        db
          .select()
          .from(tasks)
          .where(and(eq(tasks.workspaceId, workspaceId), isNotNull(tasks.deletedAt))),
        db
          .select()
          .from(decisions)
          .where(and(eq(decisions.workspaceId, workspaceId), isNotNull(decisions.deletedAt))),
        db
          .select()
          .from(openQuestions)
          .where(
            and(eq(openQuestions.workspaceId, workspaceId), isNotNull(openQuestions.deletedAt))
          ),
      ]);
      return {
        tasks: taskRows.map(serializeTask),
        decisions: decisionRows.map(serializeDecision),
        openQuestions: oqRows.map(serializeOpenQuestion),
      };
    },

    async createManualItem(
      workspaceId: string,
      itemType: ItemType,
      rawInput: unknown
    ): Promise<ItemUpsertedPayload> {
      if (itemType === "task") {
        const data = TaskCreateInputSchema.parse(rawInput);
        const [row] = await db
          .insert(tasks)
          .values({
            workspaceId,
            title: data.title,
            description: data.description,
            assigneeParticipantId: data.assigneeParticipantId ?? null,
            assigneeName: data.assigneeName ?? null,
            dueDate: data.dueDate ?? null,
            status: data.status,
            source: "manual",
            editedByHuman: false,
          })
          .returning();
        return { itemType: "task", item: serializeTask(row) };
      }

      if (itemType === "decision") {
        const data = DecisionCreateInputSchema.parse(rawInput);
        const [row] = await db
          .insert(decisions)
          .values({
            workspaceId,
            content: data.content,
            rationale: data.rationale,
            decidedBy: data.decidedBy,
            source: "manual",
            editedByHuman: false,
          })
          .returning();
        return { itemType: "decision", item: serializeDecision(row) };
      }

      const data = OpenQuestionCreateInputSchema.parse(rawInput);
      const [row] = await db
        .insert(openQuestions)
        .values({
          workspaceId,
          question: data.question,
          context: data.context,
          status: data.status,
          answer: data.answer ?? null,
          source: "manual",
          editedByHuman: false,
        })
        .returning();
      return { itemType: "openQuestion", item: serializeOpenQuestion(row) };
    },

    async updateManualItem(
      workspaceId: string,
      itemType: ItemType,
      id: string,
      rawPatch: unknown
    ): Promise<ItemUpsertedPayload | null> {
      const now = new Date();
      if (itemType === "task") {
        const patch = TaskUpdateInputSchema.parse(rawPatch);
        const [row] = await db
          .update(tasks)
          .set({ ...patch, editedByHuman: true, updatedAt: now })
          .where(and(eq(tasks.id, id), eq(tasks.workspaceId, workspaceId), isNull(tasks.deletedAt)))
          .returning();
        return row ? { itemType: "task", item: serializeTask(row) } : null;
      }

      if (itemType === "decision") {
        const patch = DecisionUpdateInputSchema.parse(rawPatch);
        const [row] = await db
          .update(decisions)
          .set({ ...patch, editedByHuman: true, updatedAt: now })
          .where(
            and(
              eq(decisions.id, id),
              eq(decisions.workspaceId, workspaceId),
              isNull(decisions.deletedAt)
            )
          )
          .returning();
        return row ? { itemType: "decision", item: serializeDecision(row) } : null;
      }

      const patch = OpenQuestionUpdateInputSchema.parse(rawPatch);
      const [row] = await db
        .update(openQuestions)
        .set({ ...patch, editedByHuman: true, updatedAt: now })
        .where(
          and(
            eq(openQuestions.id, id),
            eq(openQuestions.workspaceId, workspaceId),
            isNull(openQuestions.deletedAt)
          )
        )
        .returning();
      return row ? { itemType: "openQuestion", item: serializeOpenQuestion(row) } : null;
    },

    async softDeleteItem(workspaceId: string, itemType: ItemType, id: string): Promise<boolean> {
      const now = new Date();
      if (itemType === "task") {
        const rows = await db
          .update(tasks)
          .set({ deletedAt: now, updatedAt: now })
          .where(and(eq(tasks.id, id), eq(tasks.workspaceId, workspaceId), isNull(tasks.deletedAt)))
          .returning({ id: tasks.id });
        return rows.length > 0;
      }
      if (itemType === "decision") {
        const rows = await db
          .update(decisions)
          .set({ deletedAt: now, updatedAt: now })
          .where(
            and(
              eq(decisions.id, id),
              eq(decisions.workspaceId, workspaceId),
              isNull(decisions.deletedAt)
            )
          )
          .returning({ id: decisions.id });
        return rows.length > 0;
      }
      const rows = await db
        .update(openQuestions)
        .set({ deletedAt: now, updatedAt: now })
        .where(
          and(
            eq(openQuestions.id, id),
            eq(openQuestions.workspaceId, workspaceId),
            isNull(openQuestions.deletedAt)
          )
        )
        .returning({ id: openQuestions.id });
      return rows.length > 0;
    },
  };
}

export type ItemService = ReturnType<typeof createItemService>;
