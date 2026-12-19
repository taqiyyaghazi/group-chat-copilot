import type { ItemType, ItemUpsertedPayload, WorkspaceItems } from "@gcc/shared";

export const initialItemsState: WorkspaceItems = {
  tasks: [],
  decisions: [],
  openQuestions: [],
};

export type ItemsAction =
  | { type: "items_loaded"; items: WorkspaceItems }
  | { type: "item_upserted"; payload: ItemUpsertedPayload }
  | { type: "item_deleted"; itemType: ItemType; id: string };

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx === -1) return [...list, item];
  const next = list.slice();
  next[idx] = item;
  return next;
}

export function itemsReducer(state: WorkspaceItems, action: ItemsAction): WorkspaceItems {
  switch (action.type) {
    case "items_loaded":
      return action.items;

    case "item_upserted": {
      const { payload } = action;
      if (payload.itemType === "task") {
        return { ...state, tasks: upsertById(state.tasks, payload.item) };
      }
      if (payload.itemType === "decision") {
        return { ...state, decisions: upsertById(state.decisions, payload.item) };
      }
      return { ...state, openQuestions: upsertById(state.openQuestions, payload.item) };
    }

    case "item_deleted": {
      if (action.itemType === "task") {
        return { ...state, tasks: state.tasks.filter((t) => t.id !== action.id) };
      }
      if (action.itemType === "decision") {
        return { ...state, decisions: state.decisions.filter((d) => d.id !== action.id) };
      }
      return {
        ...state,
        openQuestions: state.openQuestions.filter((q) => q.id !== action.id),
      };
    }
  }
}
