import { z } from "zod";

export const AI_MENTION_REGEX = /(^|\s)@ai\b/i;

export const WorkspaceCodeSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9]{6}$/, "Kode workspace harus 6 karakter huruf/angka"));

export const ParticipantNameSchema = z
  .string()
  .trim()
  .min(1, "Nama tidak boleh kosong")
  .max(32, "Nama maksimal 32 karakter");

export const MessageContentSchema = z
  .string()
  .trim()
  .min(1, "Pesan tidak boleh kosong")
  .max(4000, "Pesan maksimal 4000 karakter");

export const MessageRoleSchema = z.enum(["user", "ai", "system"]);
export const TaskStatusSchema = z.enum(["todo", "doing", "done"]);
export const OpenQuestionStatusSchema = z.enum(["open", "resolved"]);
export const ItemSourceSchema = z.enum(["ai", "manual"]);
export const ItemTypeSchema = z.enum(["task", "decision", "openQuestion"]);

export type MessageRole = z.infer<typeof MessageRoleSchema>;
export type TaskStatus = z.infer<typeof TaskStatusSchema>;
export type OpenQuestionStatus = z.infer<typeof OpenQuestionStatusSchema>;
export type ItemSource = z.infer<typeof ItemSourceSchema>;
export type ItemType = z.infer<typeof ItemTypeSchema>;

export const WorkspaceSchema = z.object({
  id: z.string().uuid(),
  code: WorkspaceCodeSchema,
  createdAt: z.string(),
  lastSummarizedMessageId: z.string().nullable(),
});

export const ParticipantSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  name: ParticipantNameSchema,
  createdAt: z.string(),
});

export const MessageSchema = z.object({
  id: z.string(),
  workspaceId: z.string().uuid(),
  participantId: z.string().uuid().nullable(),
  participantName: z.string().nullable().optional(),
  role: MessageRoleSchema,
  content: z.string(),
  createdAt: z.string(),
});

const BaseItemFields = {
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  source: ItemSourceSchema,
  editedByHuman: z.boolean(),
  deletedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
};

export const TaskSchema = z.object({
  ...BaseItemFields,
  title: z.string().min(1),
  description: z.string(),
  assigneeParticipantId: z.string().uuid().nullable(),
  assigneeName: z.string().nullable(),
  dueDate: z.string().nullable(),
  status: TaskStatusSchema,
});

export const DecisionSchema = z.object({
  ...BaseItemFields,
  content: z.string().min(1),
  rationale: z.string(),
  decidedBy: z.string(),
});

export const OpenQuestionSchema = z.object({
  ...BaseItemFields,
  question: z.string().min(1),
  context: z.string(),
  status: OpenQuestionStatusSchema,
  answer: z.string().nullable(),
});

export const WorkspaceItemsSchema = z.object({
  tasks: z.array(TaskSchema),
  decisions: z.array(DecisionSchema),
  openQuestions: z.array(OpenQuestionSchema),
});

export type Workspace = z.infer<typeof WorkspaceSchema>;
export type Participant = z.infer<typeof ParticipantSchema>;
export type Message = z.infer<typeof MessageSchema>;
export type Task = z.infer<typeof TaskSchema>;
export type Decision = z.infer<typeof DecisionSchema>;
export type OpenQuestion = z.infer<typeof OpenQuestionSchema>;
export type WorkspaceItems = z.infer<typeof WorkspaceItemsSchema>;

// Draft schemas (used for AI summaries)
export const TaskDraftSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().optional().default(""),
  assigneeName: z.string().trim().nullable().optional().default(null),
  dueDate: z.string().trim().nullable().optional().default(null),
  status: TaskStatusSchema.optional().default("todo"),
});

export const DecisionDraftSchema = z.object({
  content: z.string().trim().min(1),
  rationale: z.string().optional().default(""),
  decidedBy: z.string().optional().default(""),
});

export const OpenQuestionDraftSchema = z.object({
  question: z.string().trim().min(1),
  context: z.string().optional().default(""),
  status: OpenQuestionStatusSchema.optional().default("open"),
  answer: z.string().trim().nullable().optional().default(null),
});

export type TaskDraft = z.infer<typeof TaskDraftSchema>;
export type DecisionDraft = z.infer<typeof DecisionDraftSchema>;
export type OpenQuestionDraft = z.infer<typeof OpenQuestionDraftSchema>;

// Manual create/update input schemas
export const TaskCreateInputSchema = TaskDraftSchema.extend({
  assigneeParticipantId: z.string().uuid().nullable().optional().default(null),
});
export const TaskUpdateInputSchema = TaskCreateInputSchema.partial();

export const DecisionCreateInputSchema = DecisionDraftSchema;
export const DecisionUpdateInputSchema = DecisionDraftSchema.partial();

export const OpenQuestionCreateInputSchema = OpenQuestionDraftSchema;
export const OpenQuestionUpdateInputSchema = OpenQuestionDraftSchema.partial();

export type TaskCreateInput = z.infer<typeof TaskCreateInputSchema>;
export type TaskUpdateInput = z.infer<typeof TaskUpdateInputSchema>;
export type DecisionCreateInput = z.infer<typeof DecisionCreateInputSchema>;
export type DecisionUpdateInput = z.infer<typeof DecisionUpdateInputSchema>;
export type OpenQuestionCreateInput = z.infer<typeof OpenQuestionCreateInputSchema>;
export type OpenQuestionUpdateInput = z.infer<typeof OpenQuestionUpdateInputSchema>;

// AI summary result schema
const TaskUpdateDraftSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).optional(),
  description: z.string().optional(),
  assigneeName: z.string().trim().nullable().optional(),
  dueDate: z.string().trim().nullable().optional(),
  status: TaskStatusSchema.optional(),
});

const DecisionUpdateDraftSchema = z.object({
  id: z.string().min(1),
  content: z.string().trim().min(1).optional(),
  rationale: z.string().optional(),
  decidedBy: z.string().optional(),
});

const OpenQuestionUpdateDraftSchema = z.object({
  id: z.string().min(1),
  question: z.string().trim().min(1).optional(),
  context: z.string().optional(),
  status: OpenQuestionStatusSchema.optional(),
  answer: z.string().trim().nullable().optional(),
});

export const SummaryResultSchema = z.object({
  tasks: z.object({
    create: z.array(TaskDraftSchema).default([]),
    update: z.array(TaskUpdateDraftSchema).default([]),
  }),
  decisions: z.object({
    create: z.array(DecisionDraftSchema).default([]),
    update: z.array(DecisionUpdateDraftSchema).default([]),
  }),
  openQuestions: z.object({
    create: z.array(OpenQuestionDraftSchema).default([]),
    update: z.array(OpenQuestionUpdateDraftSchema).default([]),
  }),
});

export type SummaryResult = z.infer<typeof SummaryResultSchema>;
