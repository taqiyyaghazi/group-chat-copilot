import type { Message } from "@gcc/shared";
import { describe, expect, it } from "vitest";
import { chatReducer, initialChatState } from "./chat-reducer.js";

function msg(id: string, content: string): Message {
  return {
    id,
    workspaceId: "00000000-0000-4000-8000-000000000001",
    participantId: null,
    participantName: "Budi",
    role: "user",
    content,
    createdAt: new Date().toISOString(),
  };
}

describe("chatReducer", () => {
  it("appends incoming message and ignores duplicates by id", () => {
    let state = chatReducer(initialChatState, { type: "message_received", message: msg("1", "hi") });
    state = chatReducer(state, { type: "message_received", message: msg("1", "hi dup") });
    state = chatReducer(state, { type: "message_received", message: msg("2", "yo") });
    expect(state.messages.map((m) => m.id)).toEqual(["1", "2"]);
  });

  it("prepends older messages in chronological order without duplicates", () => {
    let state = chatReducer(initialChatState, {
      type: "history_loaded",
      messages: [msg("3", "c"), msg("4", "d")],
      hasMore: true,
    });
    state = chatReducer(state, {
      type: "older_prepended",
      messages: [msg("1", "a"), msg("2", "b"), msg("3", "c dup")],
      hasMore: false,
    });
    expect(state.messages.map((m) => m.id)).toEqual(["1", "2", "3", "4"]);
    expect(state.hasMore).toBe(false);
  });

  it("accumulates stream chunks and replaces buffer with final message on end", () => {
    let state = chatReducer(initialChatState, { type: "stream_started", streamId: "s1" });
    state = chatReducer(state, { type: "stream_chunk", streamId: "s1", delta: "Halo " });
    state = chatReducer(state, { type: "stream_chunk", streamId: "s1", delta: "tim!" });
    expect(state.streams["s1"]).toBe("Halo tim!");

    state = chatReducer(state, {
      type: "stream_ended",
      streamId: "s1",
      message: msg("10", "Halo tim!"),
    });
    expect(state.streams["s1"]).toBeUndefined();
    expect(state.messages.map((m) => m.id)).toEqual(["10"]);
  });

  it("merges history_loaded with messages already received via socket without dropping them", () => {
    let state = chatReducer(initialChatState, { type: "message_received", message: msg("3", "live") });
    state = chatReducer(state, {
      type: "history_loaded",
      messages: [msg("1", "a"), msg("2", "b")],
      hasMore: true,
    });
    expect(state.messages.map((m) => m.id)).toEqual(["1", "2", "3"]);
    expect(state.hasMore).toBe(true);
  });
});
