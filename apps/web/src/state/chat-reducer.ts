import type { Message } from "@gcc/shared";

export interface ChatState {
  messages: Message[];
  hasMore: boolean;
  streams: Record<string, string>;
}

export const initialChatState: ChatState = {
  messages: [],
  hasMore: false,
  streams: {},
};

export type ChatAction =
  | { type: "history_loaded"; messages: Message[]; hasMore: boolean }
  | { type: "older_prepended"; messages: Message[]; hasMore: boolean }
  | { type: "message_received"; message: Message }
  | { type: "stream_started"; streamId: string }
  | { type: "stream_chunk"; streamId: string; delta: string }
  | { type: "stream_ended"; streamId: string; message?: Message };

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "history_loaded": {
      const byId = new Map<string, Message>();
      for (const m of action.messages) byId.set(m.id, m);
      for (const m of state.messages) byId.set(m.id, m);
      const merged = Array.from(byId.values()).sort((a, b) => {
        const diff = BigInt(a.id) - BigInt(b.id);
        return diff < 0n ? -1 : diff > 0n ? 1 : 0;
      });
      return {
        ...state,
        messages: merged,
        hasMore: action.hasMore,
      };
    }

    case "older_prepended": {
      const existingIds = new Set(state.messages.map((m) => m.id));
      const uniqueOlder = action.messages.filter((m) => !existingIds.has(m.id));
      return {
        ...state,
        messages: [...uniqueOlder, ...state.messages],
        hasMore: action.hasMore,
      };
    }

    case "message_received": {
      if (state.messages.some((m) => m.id === action.message.id)) {
        return state;
      }
      return {
        ...state,
        messages: [...state.messages, action.message],
      };
    }

    case "stream_started":
      return {
        ...state,
        streams: { ...state.streams, [action.streamId]: "" },
      };

    case "stream_chunk":
      return {
        ...state,
        streams: {
          ...state.streams,
          [action.streamId]: (state.streams[action.streamId] ?? "") + action.delta,
        },
      };

    case "stream_ended": {
      const nextStreams = { ...state.streams };
      delete nextStreams[action.streamId];
      if (!action.message || state.messages.some((m) => m.id === action.message!.id)) {
        return { ...state, streams: nextStreams };
      }
      return {
        ...state,
        streams: nextStreams,
        messages: [...state.messages, action.message],
      };
    }
  }
}
