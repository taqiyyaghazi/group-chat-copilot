import {
  bigint,
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const messageRoleEnum = pgEnum("message_role", ["user", "ai", "system"]);
export const itemSourceEnum = pgEnum("item_source", ["ai", "manual"]);
export const taskStatusEnum = pgEnum("task_status", ["todo", "doing", "done"]);
export const openQuestionStatusEnum = pgEnum("open_question_status", ["open", "resolved"]);

export const workspaces = pgTable("workspaces", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  lastSummarizedMessageId: bigint("last_summarized_message_id", { mode: "bigint" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const participants = pgTable(
  "participants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sessionToken: text("session_token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique("participants_workspace_name_unique").on(table.workspaceId, table.name)]
);

export const messages = pgTable(
  "messages",
  {
    id: bigint("id", { mode: "bigint" }).generatedAlwaysAsIdentity().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    participantId: uuid("participant_id").references(() => participants.id, { onDelete: "set null" }),
    role: messageRoleEnum("role").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("messages_workspace_id_idx").on(table.workspaceId, table.id)]
);

export const tasks = pgTable("tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  assigneeParticipantId: uuid("assignee_participant_id").references(() => participants.id, {
    onDelete: "set null",
  }),
  assigneeName: text("assignee_name"),
  dueDate: text("due_date"),
  status: taskStatusEnum("status").notNull().default("todo"),
  source: itemSourceEnum("source").notNull(),
  editedByHuman: boolean("edited_by_human").notNull().default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const decisions = pgTable("decisions", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  rationale: text("rationale").notNull().default(""),
  decidedBy: text("decided_by").notNull().default(""),
  source: itemSourceEnum("source").notNull(),
  editedByHuman: boolean("edited_by_human").notNull().default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const openQuestions = pgTable("open_questions", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  context: text("context").notNull().default(""),
  status: openQuestionStatusEnum("status").notNull().default("open"),
  answer: text("answer"),
  source: itemSourceEnum("source").notNull(),
  editedByHuman: boolean("edited_by_human").notNull().default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
