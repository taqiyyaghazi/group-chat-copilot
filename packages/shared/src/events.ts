import type {
  Decision,
  DecisionCreateInput,
  DecisionUpdateInput,
  ItemType,
  Message,
  OpenQuestion,
  OpenQuestionCreateInput,
  OpenQuestionUpdateInput,
  Participant,
  Task,
  TaskCreateInput,
  TaskUpdateInput,
} from "./schemas.js";

export type Ack<T extends Record<string, unknown> = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

export interface AiStatus {
  processing: "ask" | "summarize" | null;
  pending: number;
}

export type WorkspaceItemUnion = Task | Decision | OpenQuestion;

export type ItemCreatePayload =
  | { itemType: "task"; data: TaskCreateInput }
  | { itemType: "decision"; data: DecisionCreateInput }
  | { itemType: "openQuestion"; data: OpenQuestionCreateInput };

export type ItemUpdatePayload =
  | { itemType: "task"; id: string; data: TaskUpdateInput }
  | { itemType: "decision"; id: string; data: DecisionUpdateInput }
  | { itemType: "openQuestion"; id: string; data: OpenQuestionUpdateInput };

export type ItemUpsertedPayload =
  | { itemType: "task"; item: Task }
  | { itemType: "decision"; item: Decision }
  | { itemType: "openQuestion"; item: OpenQuestion };

export interface ClientToServerEvents {
  "message:send": (
    payload: { content: string },
    ack: (res: Ack<{ message: Message }>) => void
  ) => void;
  "ai:ask": (
    payload: { content?: string },
    ack: (res: Ack<{ queued: boolean; message?: Message }>) => void
  ) => void;
  "summarize:request": (
    ack: (res: Ack<{ queued: boolean }>) => void
  ) => void;
  "item:create": (
    payload: ItemCreatePayload,
    ack: (res: Ack<ItemUpsertedPayload>) => void
  ) => void;
  "item:update": (
    payload: ItemUpdatePayload,
    ack: (res: Ack<ItemUpsertedPayload>) => void
  ) => void;
  "item:delete": (
    payload: { itemType: ItemType; id: string },
    ack: (res: Ack<{ itemType: ItemType; id: string }>) => void
  ) => void;
}

export interface ServerToClientEvents {
  "message:new": (message: Message) => void;
  "presence:update": (participants: Participant[]) => void;
  "item:upserted": (payload: ItemUpsertedPayload) => void;
  "item:deleted": (payload: { itemType: ItemType; id: string }) => void;
  "ai:status": (status: AiStatus) => void;
  "ai:stream:start": (payload: { streamId: string }) => void;
  "ai:stream:chunk": (payload: { streamId: string; delta: string }) => void;
  "ai:stream:end": (payload: { streamId: string; message?: Message }) => void;
}
