import type { AiStatus } from "@gcc/shared";

export type AiJobKind = "ask" | "summarize";

export interface AiJob {
  kind: AiJobKind;
  run: (signal: AbortSignal) => Promise<void>;
}

interface WorkspaceQueueState {
  running: AiJobKind | null;
  pending: AiJob[];
}

export class AiQueue {
  private readonly timeoutMs: number;
  private readonly onStatus: (workspaceId: string, status: AiStatus) => void;
  private readonly states = new Map<string, WorkspaceQueueState>();

  constructor(opts: {
    timeoutMs: number;
    onStatus: (workspaceId: string, status: AiStatus) => void;
  }) {
    this.timeoutMs = opts.timeoutMs;
    this.onStatus = opts.onStatus;
  }

  getStatus(workspaceId: string): AiStatus {
    const state = this.states.get(workspaceId);
    if (!state) return { processing: null, pending: 0 };
    return {
      processing: state.running,
      pending: state.pending.length,
    };
  }

  enqueue(workspaceId: string, job: AiJob): boolean {
    let state = this.states.get(workspaceId);
    if (!state) {
      state = { running: null, pending: [] };
      this.states.set(workspaceId, state);
    }

    if (job.kind === "summarize") {
      const hasSummarize =
        state.running === "summarize" || state.pending.some((j) => j.kind === "summarize");
      if (hasSummarize) return false;
    }

    state.pending.push(job);
    if (!state.running) {
      void this.drain(workspaceId);
    } else {
      this.onStatus(workspaceId, this.getStatus(workspaceId));
    }
    return true;
  }

  private async drain(workspaceId: string): Promise<void> {
    const state = this.states.get(workspaceId);
    if (!state || state.running) return;

    while (state.pending.length > 0) {
      const job = state.pending.shift()!;
      state.running = job.kind;
      this.onStatus(workspaceId, this.getStatus(workspaceId));

      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          const err = new Error("AI timeout");
          controller.abort(err);
          reject(err);
        }, this.timeoutMs);
      });
      try {
        await Promise.race([job.run(controller.signal), timeoutPromise]);
      } catch {
        // Error handling is done inside the job; never stall the queue.
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    state.running = null;
    this.onStatus(workspaceId, this.getStatus(workspaceId));
    this.states.delete(workspaceId);
  }
}
