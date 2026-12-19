import { SummaryResultSchema, type SummaryResult } from "@gcc/shared";

export function extractJson(text: string): unknown {
  const trimmed = text.trim();

  // 1. Try fenced code block ```json ... ``` or ``` ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // fall through to other strategies
    }
  }

  // 2. Try direct JSON.parse
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through
  }

  // 3. Try substring from first '{' to last '}'
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last > first) {
    return JSON.parse(trimmed.slice(first, last + 1));
  }

  throw new Error("Tidak ditemukan objek JSON yang valid dalam respons AI");
}

export interface SummarizeModelDeps {
  generateText: (args: {
    system: string;
    prompt: string;
    abortSignal?: AbortSignal;
  }) => Promise<{ text: string }>;
}

export async function runSummarizeModel(
  deps: SummarizeModelDeps,
  input: { system: string; prompt: string; abortSignal?: AbortSignal }
): Promise<SummaryResult> {
  let lastError = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt =
      attempt === 0
        ? input.prompt
        : `${input.prompt}\n\nPERINGATAN: Respons JSON sebelumnya tidak valid (${lastError}). Balas HANYA satu objek JSON yang valid sesuai skema, tanpa teks tambahan.`;

    const { text } = await deps.generateText({
      system: input.system,
      prompt,
      abortSignal: input.abortSignal,
    });

    try {
      const raw = extractJson(text);
      const parsed = SummaryResultSchema.safeParse(raw);
      if (parsed.success) {
        return parsed.data;
      }
      lastError = parsed.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Gagal mem-parse JSON";
    }
  }

  throw new Error(`Validasi JSON rangkuman AI gagal setelah percobaan ulang: ${lastError}`);
}
