import type { AiStatus, Message, Participant } from "@gcc/shared";
import { Bot, Check, Copy, Loader2, LogOut, Send, Sparkles, Users } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface ChatPanelProps {
  workspaceCode: string;
  currentParticipant: Participant;
  messages: Message[];
  hasMore: boolean;
  loadingOlder: boolean;
  streams: Record<string, string>;
  aiStatus: AiStatus;
  online: Participant[];
  onLoadOlder: () => void;
  onSendMessage: (content: string) => Promise<void>;
  onAskAi: (content: string) => Promise<void>;
  onLeave: () => void;
}

export function ChatPanel({
  workspaceCode,
  currentParticipant,
  messages,
  hasMore,
  loadingOlder,
  streams,
  aiStatus,
  online,
  onLoadOlder,
  onSendMessage,
  onAskAi,
  onLeave,
}: ChatPanelProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lastMessageIdRef = useRef<string | null>(null);

  const streamEntries = Object.entries(streams);
  const lastMessageId = messages.length > 0 ? messages[messages.length - 1].id : null;

  useEffect(() => {
    const isNewTail = lastMessageId !== null && lastMessageId !== lastMessageIdRef.current;
    lastMessageIdRef.current = lastMessageId;
    if (isNewTail || streamEntries.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [lastMessageId, streamEntries.length]);

  async function handleCopyCode() {
    await navigator.clipboard?.writeText(workspaceCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengirim pesan");
    } finally {
      setSending(false);
    }
  }

  async function handleAskAi() {
    if (sending) return;
    setError(null);
    setSending(true);
    try {
      await onAskAi(text.trim());
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memanggil AI");
    } finally {
      setSending(false);
    }
  }

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el || !hasMore || loadingOlder) return;
    if (el.scrollTop < 40) {
      onLoadOlder();
    }
  }

  return (
    <section className="flex h-full flex-col border-r bg-background">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">Ruang Diskusi</h2>
          <button
            type="button"
            onClick={handleCopyCode}
            title="Salin kode workspace"
            className="inline-flex items-center gap-1 rounded-md border bg-muted px-2 py-0.5 font-mono text-xs font-semibold tracking-wider hover:bg-accent cursor-pointer"
          >
            {workspaceCode}
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-xs text-muted-foreground" title={online.map((p) => p.name).join(", ")}>
            <Users className="h-3.5 w-3.5" />
            <span>{online.length} online</span>
          </div>
          <Button variant="ghost" size="sm" onClick={onLeave} title="Keluar dari workspace">
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </Button>
        </div>
      </header>

      {/* Online pills */}
      {online.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b bg-muted/30 px-4 py-2">
          {online.map((p) => (
            <Badge
              key={p.id}
              variant={p.id === currentParticipant.id ? "default" : "secondary"}
              className="gap-1"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {p.name}
            </Badge>
          ))}
        </div>
      )}

      {/* Messages */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
      >
        {hasMore && (
          <div className="flex justify-center">
            <Button variant="outline" size="sm" onClick={onLoadOlder} disabled={loadingOlder}>
              {loadingOlder ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Muat pesan sebelumnya
            </Button>
          </div>
        )}

        {messages.length === 0 && streamEntries.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Belum ada pesan. Mulai diskusi atau panggil <code className="rounded bg-muted px-1">@ai</code>.
          </p>
        )}

        {messages.map((m) => {
          if (m.role === "system") {
            return (
              <div key={m.id} className="flex justify-center">
                <p className="rounded-full border bg-muted/60 px-3 py-1 text-xs text-muted-foreground">
                  {m.content}
                </p>
              </div>
            );
          }

          if (m.role === "ai") {
            return (
              <div key={m.id} className="flex items-start gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="max-w-[85%] rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-sm">
                  <div className="mb-0.5 text-xs font-semibold text-indigo-700">AI Copilot</div>
                  <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                </div>
              </div>
            );
          }

          const isMe = m.participantId === currentParticipant.id;
          return (
            <div key={m.id} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
              <span className="mb-0.5 px-1 text-[11px] font-medium text-muted-foreground">
                {isMe ? "Kamu" : m.participantName ?? "Peserta"}
              </span>
              <div
                className={`max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap leading-relaxed ${
                  isMe ? "bg-primary text-primary-foreground" : "border bg-card text-card-foreground"
                }`}
              >
                {m.content}
              </div>
            </div>
          );
        })}

        {/* Active AI streams */}
        {streamEntries.map(([streamId, content]) => (
          <div key={streamId} className="flex items-start gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
              <Bot className="h-4 w-4" />
            </div>
            <div className="max-w-[85%] rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-sm">
              <div className="mb-0.5 flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                <span>AI Copilot</span>
                <Loader2 className="h-3 w-3 animate-spin" />
              </div>
              <div className="whitespace-pre-wrap leading-relaxed">{content || "Mengetik..."}</div>
            </div>
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      {/* AI queue indicator */}
      {aiStatus.processing && (
        <div className="flex items-center gap-2 border-t bg-indigo-50/60 px-4 py-1.5 text-xs text-indigo-800">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>
            AI sedang memproses ({aiStatus.processing === "ask" ? "menjawab" : "merangkum"})…
            {aiStatus.pending > 0 ? ` (${aiStatus.pending} dalam antrean)` : ""}
          </span>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSend} className="border-t p-3 space-y-2">
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex items-center gap-2">
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ketik pesan… gunakan @ai untuk memanggil AI"
            maxLength={4000}
            disabled={sending}
          />
          <Button type="button" variant="secondary" onClick={handleAskAi} disabled={sending}>
            <Sparkles className="h-4 w-4" />
            Ask @ai
          </Button>
          <Button type="submit" disabled={sending || !text.trim()} aria-label="Kirim pesan">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </section>
  );
}
