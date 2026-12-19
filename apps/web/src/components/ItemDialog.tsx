import type {
  Decision,
  ItemType,
  OpenQuestion,
  OpenQuestionStatus,
  Participant,
  Task,
  TaskStatus,
} from "@gcc/shared";
import { X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

interface ItemDialogProps {
  itemType: ItemType;
  existing?: Task | Decision | OpenQuestion | null;
  participants: Participant[];
  onClose: () => void;
  onSave: (data: Record<string, unknown>) => Promise<void>;
}

export function ItemDialog({ itemType, existing, participants, onClose, onSave }: ItemDialogProps) {
  const existingTask = itemType === "task" ? (existing as Task | null | undefined) : null;
  const existingDecision = itemType === "decision" ? (existing as Decision | null | undefined) : null;
  const existingOq = itemType === "openQuestion" ? (existing as OpenQuestion | null | undefined) : null;

  // Task state
  const [title, setTitle] = useState(existingTask?.title ?? "");
  const [description, setDescription] = useState(existingTask?.description ?? "");
  const [assigneeName, setAssigneeName] = useState(existingTask?.assigneeName ?? "");
  const [dueDate, setDueDate] = useState(existingTask?.dueDate ?? "");
  const [taskStatus, setTaskStatus] = useState<TaskStatus>(existingTask?.status ?? "todo");

  // Decision state
  const [content, setContent] = useState(existingDecision?.content ?? "");
  const [rationale, setRationale] = useState(existingDecision?.rationale ?? "");
  const [decidedBy, setDecidedBy] = useState(existingDecision?.decidedBy ?? "");

  // Open question state
  const [question, setQuestion] = useState(existingOq?.question ?? "");
  const [context, setContext] = useState(existingOq?.context ?? "");
  const [oqStatus, setOqStatus] = useState<OpenQuestionStatus>(existingOq?.status ?? "open");
  const [answer, setAnswer] = useState(existingOq?.answer ?? "");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label =
    itemType === "task" ? "Task" : itemType === "decision" ? "Decision" : "Open Question";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (itemType === "task") {
        const trimmedAssignee = assigneeName.trim();
        const match = participants.find(
          (p) => p.name.toLowerCase() === trimmedAssignee.toLowerCase()
        );
        const preservedId =
          !match &&
          existingTask &&
          trimmedAssignee &&
          existingTask.assigneeName?.toLowerCase() === trimmedAssignee.toLowerCase()
            ? existingTask.assigneeParticipantId
            : null;
        await onSave({
          title,
          description,
          assigneeParticipantId: match ? match.id : preservedId,
          assigneeName: trimmedAssignee || null,
          dueDate: dueDate.trim() || null,
          status: taskStatus,
        });
      } else if (itemType === "decision") {
        await onSave({ content, rationale, decidedBy });
      } else {
        await onSave({
          question,
          context,
          status: oqStatus,
          answer: answer.trim() || null,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-xl border bg-card p-5 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold">
            {existing ? `Edit ${label}` : `Tambah ${label}`}
          </h3>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Tutup">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {itemType === "task" && (
            <>
              <div className="space-y-1">
                <label className="text-xs font-medium">Judul</label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Deskripsi</label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Penanggung Jawab</label>
                  <Input
                    list="participants-list"
                    value={assigneeName}
                    onChange={(e) => setAssigneeName(e.target.value)}
                    placeholder="Nama peserta"
                  />
                  <datalist id="participants-list">
                    {participants.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Tenggat</label>
                  <Input
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    placeholder="Jumat / 2026-12-25"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Status</label>
                <select
                  value={taskStatus}
                  onChange={(e) => setTaskStatus(e.target.value as TaskStatus)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="todo">Todo</option>
                  <option value="doing">Doing</option>
                  <option value="done">Done</option>
                </select>
              </div>
            </>
          )}

          {itemType === "decision" && (
            <>
              <div className="space-y-1">
                <label className="text-xs font-medium">Keputusan</label>
                <Textarea value={content} onChange={(e) => setContent(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Alasan</label>
                <Textarea value={rationale} onChange={(e) => setRationale(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Diputuskan oleh</label>
                <Input
                  value={decidedBy}
                  onChange={(e) => setDecidedBy(e.target.value)}
                  placeholder="Tim / Budi"
                />
              </div>
            </>
          )}

          {itemType === "openQuestion" && (
            <>
              <div className="space-y-1">
                <label className="text-xs font-medium">Pertanyaan</label>
                <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Konteks</label>
                <Textarea value={context} onChange={(e) => setContext(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Status</label>
                <select
                  value={oqStatus}
                  onChange={(e) => setOqStatus(e.target.value as OpenQuestionStatus)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="open">Open</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Jawaban</label>
                <Textarea value={answer} onChange={(e) => setAnswer(e.target.value)} />
              </div>
            </>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
