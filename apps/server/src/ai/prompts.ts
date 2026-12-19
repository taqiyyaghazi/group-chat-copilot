import type { Message, Participant, WorkspaceItems } from "@gcc/shared";

function formatMessages(messages: Message[]): string {
  if (messages.length === 0) return "(Belum ada pesan)";
  return messages
    .map((m) => {
      const label = m.role === "ai" ? "[AI]" : m.participantName ?? "Peserta";
      return `${label}: ${m.content}`;
    })
    .join("\n");
}

function formatActiveItems(items: WorkspaceItems): string {
  const tasksText =
    items.tasks.length === 0
      ? "- (kosong)"
      : items.tasks
          .map(
            (t) =>
              `- [id=${t.id}] [source=${t.source}] [editedByHuman=${t.editedByHuman}] ${t.title} | status=${t.status} | assignee=${t.assigneeName ?? "-"} | due=${t.dueDate ?? "-"}`
          )
          .join("\n");

  const decisionsText =
    items.decisions.length === 0
      ? "- (kosong)"
      : items.decisions
          .map(
            (d) =>
              `- [id=${d.id}] [source=${d.source}] [editedByHuman=${d.editedByHuman}] ${d.content} | oleh=${d.decidedBy || "-"} | alasan=${d.rationale || "-"}`
          )
          .join("\n");

  const oqText =
    items.openQuestions.length === 0
      ? "- (kosong)"
      : items.openQuestions
          .map(
            (q) =>
              `- [id=${q.id}] [source=${q.source}] [editedByHuman=${q.editedByHuman}] ${q.question} | status=${q.status} | jawaban=${q.answer ?? "-"}`
          )
          .join("\n");

  return `Tasks:\n${tasksText}\n\nDecisions:\n${decisionsText}\n\nOpen Questions:\n${oqText}`;
}

export function buildAskPrompt(messages: Message[], items: WorkspaceItems): {
  system: string;
  prompt: string;
} {
  return {
    system:
      "Kamu adalah asisten AI rapat berbahasa Indonesia di ruang diskusi tim. Berikan jawaban singkat, jelas, praktis, dan langsung relevan dengan konteks diskusi serta workspace saat ini.",
    prompt: `=== ISI WORKSPACE SAAT INI ===\n${formatActiveItems(items)}\n\n=== RIWAYAT DISKUSI TERBARU ===\n${formatMessages(messages)}\n\nJawab pertanyaan atau tanggapi pesan terbaru secara ringkas.`,
  };
}

export function buildSummarizePrompt(
  messages: Message[],
  activeItems: WorkspaceItems,
  deletedItems: WorkspaceItems,
  participants: Participant[]
): { system: string; prompt: string } {
  const deletedList = [
    ...deletedItems.tasks.map((t) => `- Task: ${t.title}`),
    ...deletedItems.decisions.map((d) => `- Decision: ${d.content}`),
    ...deletedItems.openQuestions.map((q) => `- Open Question: ${q.question}`),
  ].join("\n");

  const participantNames = participants.map((p) => p.name).join(", ") || "(belum ada)";

  const schemaExample = JSON.stringify(
    {
      tasks: {
        create: [
          {
            title: "Judul tugas",
            description: "Deskripsi singkat",
            assigneeName: "Nama atau null",
            dueDate: "Tenggat atau null",
            status: "todo",
          },
        ],
        update: [
          {
            id: "id-item-ai-yang-belum-diedit-manusia",
            status: "doing",
          },
        ],
      },
      decisions: {
        create: [
          {
            content: "Isi keputusan",
            rationale: "Alasan",
            decidedBy: "Yang memutuskan",
          },
        ],
        update: [],
      },
      openQuestions: {
        create: [
          {
            question: "Pertanyaan terbuka",
            context: "Konteks",
            status: "open",
            answer: null,
          },
        ],
        update: [],
      },
    },
    null,
    2
  );

  return {
    system:
      "Kamu adalah notulis AI rapat berbahasa Indonesia. Tugasmu mengekstrak Task, Decision, dan Open Question dari diskusi menjadi objek JSON valid. Balas HANYA JSON tanpa teks penjelasan.",
    prompt: `Peserta workspace: ${participantNames}

=== WORKSPACE AKTIF ===
${formatActiveItems(activeItems)}

=== ITEM YANG SUDAH DIHAPUS (JANGAN dibuat ulang!) ===
${deletedList || "- (tidak ada)"}

=== PESAN BARU UNTUK DIRANGKUM ===
${formatMessages(messages)}

Aturan:
1. Untuk update, HANYA ubah item yang memiliki source=ai DAN editedByHuman=false.
2. Jangan membuat ulang item yang tercantum pada daftar item yang sudah dihapus.
3. Status task hanya boleh: "todo", "doing", "done".
4. Status openQuestion hanya boleh: "open", "resolved".
5. Jika tidak ada perubahan pada suatu bagian, isi array kosong [].

Balas HANYA satu objek JSON mengikuti struktur ini:
${schemaExample}`,
  };
}
