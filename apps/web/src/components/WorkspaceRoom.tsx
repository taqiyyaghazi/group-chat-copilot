import type {
  AiStatus,
  ItemCreatePayload,
  ItemType,
  ItemUpdatePayload,
  Participant,
} from "@gcc/shared";
import { useEffect, useReducer, useRef, useState } from "react";
import { api, type SessionInfo } from "@/lib/api";
import { createTypedSocket, type TypedSocket } from "@/lib/socket";
import { chatReducer, initialChatState } from "@/state/chat-reducer";
import { initialItemsState, itemsReducer } from "@/state/items-reducer";
import { ChatPanel } from "./ChatPanel";
import { WorkspacePanel } from "./WorkspacePanel";

interface WorkspaceRoomProps {
  session: SessionInfo;
  sessionToken: string;
  onLeave: () => void;
}

export function WorkspaceRoom({ session, sessionToken, onLeave }: WorkspaceRoomProps) {
  const [chat, dispatchChat] = useReducer(chatReducer, initialChatState);
  const [items, dispatchItems] = useReducer(itemsReducer, initialItemsState);
  const [online, setOnline] = useState<Participant[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatus>({ processing: null, pending: 0 });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const socketRef = useRef<TypedSocket | null>(null);

  useEffect(() => {
    let active = true;
    const code = session.workspace.code;

    Promise.all([api.getMessages(code, sessionToken), api.getItems(code, sessionToken)])
      .then(([msgRes, itemsRes]) => {
        if (!active) return;
        dispatchChat({
          type: "history_loaded",
          messages: msgRes.messages,
          hasMore: msgRes.hasMore,
        });
        dispatchItems({ type: "items_loaded", items: itemsRes });
      })
      .catch((err) => console.error("Failed to load initial room data", err));

    const socket = createTypedSocket(sessionToken);
    socketRef.current = socket;

    socket.on("message:new", (message) => dispatchChat({ type: "message_received", message }));
    socket.on("presence:update", (list) => setOnline(list));
    socket.on("ai:status", (status) => setAiStatus(status));
    socket.on("ai:stream:start", ({ streamId }) =>
      dispatchChat({ type: "stream_started", streamId })
    );
    socket.on("ai:stream:chunk", ({ streamId, delta }) =>
      dispatchChat({ type: "stream_chunk", streamId, delta })
    );
    socket.on("ai:stream:end", ({ streamId, message }) =>
      dispatchChat({ type: "stream_ended", streamId, message })
    );
    socket.on("item:upserted", (payload) => dispatchItems({ type: "item_upserted", payload }));
    socket.on("item:deleted", ({ itemType, id }) =>
      dispatchItems({ type: "item_deleted", itemType, id })
    );

    return () => {
      active = false;
      socket.disconnect();
      socketRef.current = null;
    };
  }, [session.workspace.code, sessionToken]);

  async function handleLoadOlder() {
    const oldest = chat.messages[0];
    if (!oldest || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await api.getMessages(session.workspace.code, sessionToken, {
        before: oldest.id,
      });
      dispatchChat({ type: "older_prepended", messages: res.messages, hasMore: res.hasMore });
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleSendMessage(content: string) {
    const socket = socketRef.current;
    if (!socket) throw new Error("Koneksi terputus");
    const ack = await socket.emitWithAck("message:send", { content });
    if (!ack.ok) throw new Error(ack.error);
  }

  async function handleAskAi(content: string) {
    const socket = socketRef.current;
    if (!socket) throw new Error("Koneksi terputus");
    const ack = await socket.emitWithAck("ai:ask", { content });
    if (!ack.ok) throw new Error(ack.error);
  }

  async function handleCreateItem(itemType: ItemType, data: Record<string, unknown>) {
    const socket = socketRef.current;
    if (!socket) throw new Error("Koneksi terputus");
    const payload = { itemType, data } as ItemCreatePayload;
    const ack = await socket.emitWithAck("item:create", payload);
    if (!ack.ok) throw new Error(ack.error);
  }

  async function handleUpdateItem(itemType: ItemType, id: string, data: Record<string, unknown>) {
    const socket = socketRef.current;
    if (!socket) throw new Error("Koneksi terputus");
    const payload = { itemType, id, data } as ItemUpdatePayload;
    const ack = await socket.emitWithAck("item:update", payload);
    if (!ack.ok) throw new Error(ack.error);
  }

  async function handleDeleteItem(itemType: ItemType, id: string) {
    const socket = socketRef.current;
    if (!socket) throw new Error("Koneksi terputus");
    const ack = await socket.emitWithAck("item:delete", { itemType, id });
    if (!ack.ok) throw new Error(ack.error);
  }

  async function handleSummarize() {
    const socket = socketRef.current;
    if (!socket) throw new Error("Koneksi terputus");
    const ack = await socket.emitWithAck("summarize:request");
    if (!ack.ok) throw new Error(ack.error);
  }

  return (
    <div className="grid h-screen grid-cols-1 md:grid-cols-2">
      <ChatPanel
        workspaceCode={session.workspace.code}
        currentParticipant={session.participant}
        messages={chat.messages}
        hasMore={chat.hasMore}
        loadingOlder={loadingOlder}
        streams={chat.streams}
        aiStatus={aiStatus}
        online={online}
        onLoadOlder={handleLoadOlder}
        onSendMessage={handleSendMessage}
        onAskAi={handleAskAi}
        onLeave={onLeave}
      />
      <WorkspacePanel
        items={items}
        participants={online}
        aiStatus={aiStatus}
        onCreateItem={handleCreateItem}
        onUpdateItem={handleUpdateItem}
        onDeleteItem={handleDeleteItem}
        onSummarize={handleSummarize}
      />
    </div>
  );
}
