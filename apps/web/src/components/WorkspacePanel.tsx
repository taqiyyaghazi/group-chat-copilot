import type {
  AiStatus,
  Decision,
  ItemType,
  OpenQuestion,
  Participant,
  Task,
  WorkspaceItems,
} from "@gcc/shared";
import { Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { ItemDialog } from "./ItemDialog";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

interface WorkspacePanelProps {
  items: WorkspaceItems;
  participants: Participant[];
  aiStatus: AiStatus;
  onCreateItem: (itemType: ItemType, data: Record<string, unknown>) => Promise<void>;
  onUpdateItem: (itemType: ItemType, id: string, data: Record<string, unknown>) => Promise<void>;
  onDeleteItem: (itemType: ItemType, id: string) => Promise<void>;
  onSummarize: () => Promise<void>;
}

const TABS: Array<{ key: ItemType; label: string }> = [
  { key: "task", label: "Task" },
  { key: "decision", label: "Decision" },
  { key: "openQuestion", label: "Open Question" },
];

export function WorkspacePanel({
  items,
  participants,
  aiStatus,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onSummarize,
}: WorkspacePanelProps) {
  const [activeTab, setActiveTab] = useState<ItemType>("task");
  const [dialogState, setDialogState] = useState<{
    itemType: ItemType;
    existing: Task | Decision | OpenQuestion | null;
  } | null>(null);
  const [requestingSummary, setRequestingSummary] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const summarizeDisabled = requestingSummary || aiStatus.processing === "summarize";

  async function handleSummarize() {
    if (summarizeDisabled) return;
    setActionError(null);
    setRequestingSummary(true);
    try {
      await onSummarize();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal meminta rangkuman");
    } finally {
      setRequestingSummary(false);
    }
  }

  async function handleDelete(itemType: ItemType, id: string) {
    setActionError(null);
    try {
      await onDeleteItem(itemType, id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal menghapus item");
    }
  }

  function renderSourceBadges(source: "ai" | "manual", editedByHuman: boolean) {
    return (
      <div className="flex items-center gap-1">
        <Badge variant={source === "ai" ? "ai" : "manual"}>
          {source === "ai" ? "AI" : "Manual"}
        </Badge>
        {source === "ai" && editedByHuman && <Badge variant="edited">Diedit manual</Badge>}
      </div>
    );
  }

  const countFor = (tab: ItemType) =>
    tab === "task"
      ? items.tasks.length
      : tab === "decision"
        ? items.decisions.length
        : items.openQuestions.length;

  return (
    <section className="flex h-full flex-col bg-muted/20">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-3">
        <h2 className="text-sm font-semibold">Workspace Bersama</h2>
        <Button size="sm" onClick={handleSummarize} disabled={summarizeDisabled}>
          {aiStatus.processing === "summarize" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          ✨ Rangkum ke workspace
        </Button>
      </header>

      {/* Tabs */}
      <div className="flex items-center justify-between border-b bg-background px-4 py-2">
        <div className="flex gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === tab.key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {tab.label} ({countFor(tab.key)})
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setDialogState({ itemType: activeTab, existing: null })}
        >
          <Plus className="h-3.5 w-3.5" />
          Tambah
        </Button>
      </div>

      {/* Item List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
        {actionError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {actionError}
          </p>
        )}
        {activeTab === "task" && (
          <>
            {items.tasks.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">Belum ada task.</p>
            )}
            {items.tasks.map((t) => (
              <article key={t.id} className="rounded-lg border bg-card p-3 shadow-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-medium">{t.title}</h3>
                    {t.description && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{t.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDialogState({ itemType: "task", existing: t })}
                      aria-label="Edit task"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete("task", t.id)}
                      aria-label="Hapus task"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <Badge variant="outline">{t.status}</Badge>
                  {t.assigneeName && <Badge variant="secondary">{t.assigneeName}</Badge>}
                  {t.dueDate && <Badge variant="outline">due: {t.dueDate}</Badge>}
                  {renderSourceBadges(t.source, t.editedByHuman)}
                </div>
              </article>
            ))}
          </>
        )}

        {activeTab === "decision" && (
          <>
            {items.decisions.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">Belum ada decision.</p>
            )}
            {items.decisions.map((d) => (
              <article key={d.id} className="rounded-lg border bg-card p-3 shadow-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-medium">{d.content}</h3>
                    {d.rationale && (
                      <p className="mt-0.5 text-xs text-muted-foreground">Alasan: {d.rationale}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDialogState({ itemType: "decision", existing: d })}
                      aria-label="Edit decision"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete("decision", d.id)}
                      aria-label="Hapus decision"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {d.decidedBy && <Badge variant="secondary">oleh: {d.decidedBy}</Badge>}
                  {renderSourceBadges(d.source, d.editedByHuman)}
                </div>
              </article>
            ))}
          </>
        )}

        {activeTab === "openQuestion" && (
          <>
            {items.openQuestions.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Belum ada open question.
              </p>
            )}
            {items.openQuestions.map((q) => (
              <article key={q.id} className="rounded-lg border bg-card p-3 shadow-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-medium">{q.question}</h3>
                    {q.context && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{q.context}</p>
                    )}
                    {q.answer && (
                      <p className="mt-1 rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">
                        Jawaban: {q.answer}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDialogState({ itemType: "openQuestion", existing: q })}
                      aria-label="Edit open question"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete("openQuestion", q.id)}
                      aria-label="Hapus open question"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <Badge variant="outline">{q.status}</Badge>
                  {renderSourceBadges(q.source, q.editedByHuman)}
                </div>
              </article>
            ))}
          </>
        )}
      </div>

      {dialogState && (
        <ItemDialog
          itemType={dialogState.itemType}
          existing={dialogState.existing}
          participants={participants}
          onClose={() => setDialogState(null)}
          onSave={async (data) => {
            if (dialogState.existing) {
              await onUpdateItem(dialogState.itemType, dialogState.existing.id, data);
            } else {
              await onCreateItem(dialogState.itemType, data);
            }
          }}
        />
      )}
    </section>
  );
}
