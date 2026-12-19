import type { Task } from "@gcc/shared";
import { describe, expect, it } from "vitest";
import { initialItemsState, itemsReducer } from "./items-reducer.js";

function task(id: string, title: string): Task {
  const now = new Date().toISOString();
  return {
    id,
    workspaceId: "00000000-0000-4000-8000-000000000001",
    title,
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
  };
}

describe("itemsReducer", () => {
  it("inserts new item and updates existing item on item_upserted", () => {
    let state = itemsReducer(initialItemsState, {
      type: "item_upserted",
      payload: { itemType: "task", item: task("t1", "Rilis v1") },
    });
    expect(state.tasks).toHaveLength(1);

    state = itemsReducer(state, {
      type: "item_upserted",
      payload: { itemType: "task", item: { ...task("t1", "Rilis v2"), status: "doing" } },
    });
    expect(state.tasks).toHaveLength(1);
    expect(state.tasks[0].title).toBe("Rilis v2");
    expect(state.tasks[0].status).toBe("doing");
  });

  it("removes item on item_deleted", () => {
    let state = itemsReducer(initialItemsState, {
      type: "item_upserted",
      payload: { itemType: "task", item: task("t1", "Rilis") },
    });
    state = itemsReducer(state, {
      type: "item_deleted",
      itemType: "task",
      id: "t1",
    });
    expect(state.tasks).toHaveLength(0);
  });

  it("preserves items received via socket when initial items_loaded arrives", () => {
    let state = itemsReducer(initialItemsState, {
      type: "item_upserted",
      payload: { itemType: "task", item: task("t-live", "Live item") },
    });
    state = itemsReducer(state, {
      type: "items_loaded",
      items: { tasks: [task("t-db", "DB item")], decisions: [], openQuestions: [] },
    });
    expect(state.tasks.map((t) => t.id).sort()).toEqual(["t-db", "t-live"]);
  });
});
