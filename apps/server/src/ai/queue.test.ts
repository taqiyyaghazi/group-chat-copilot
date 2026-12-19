import { describe, expect, it, vi } from "vitest";
import type { AiStatus } from "@gcc/shared";
import { AiQueue } from "./queue.js";

describe("AiQueue", () => {
  it("processes jobs strictly FIFO per workspace and emits status updates", async () => {
    const order: number[] = [];
    const statuses: AiStatus[] = [];
    const queue = new AiQueue({
      timeoutMs: 5000,
      onStatus: (_ws, status) => statuses.push({ ...status }),
    });

    let resolveFirst!: () => void;
    const firstDone = new Promise<void>((r) => {
      resolveFirst = r;
    });

    queue.enqueue("ws-1", {
      kind: "ask",
      run: async () => {
        order.push(1);
        await firstDone;
      },
    });
    queue.enqueue("ws-1", {
      kind: "ask",
      run: async () => {
        order.push(2);
      },
    });
    queue.enqueue("ws-1", {
      kind: "summarize",
      run: async () => {
        order.push(3);
      },
    });

    await Promise.resolve();
    expect(queue.getStatus("ws-1")).toEqual({ processing: "ask", pending: 2 });

    resolveFirst();
    await new Promise((r) => setTimeout(r, 20));

    expect(order).toEqual([1, 2, 3]);
    expect(queue.getStatus("ws-1")).toEqual({ processing: null, pending: 0 });
    expect(statuses[statuses.length - 1]).toEqual({ processing: null, pending: 0 });
  });

  it("runs jobs in different workspaces independently", async () => {
    const started: string[] = [];
    let releaseA!: () => void;
    let releaseB!: () => void;
    const gateA = new Promise<void>((r) => {
      releaseA = r;
    });
    const gateB = new Promise<void>((r) => {
      releaseB = r;
    });

    const queue = new AiQueue({ timeoutMs: 5000, onStatus: () => {} });
    queue.enqueue("ws-a", {
      kind: "ask",
      run: async () => {
        started.push("a");
        await gateA;
      },
    });
    queue.enqueue("ws-b", {
      kind: "ask",
      run: async () => {
        started.push("b");
        await gateB;
      },
    });

    await new Promise((r) => setTimeout(r, 10));
    expect(started.sort()).toEqual(["a", "b"]);
    releaseA();
    releaseB();
  });

  it("deduplicates concurrent summarize requests for the same workspace", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const queue = new AiQueue({ timeoutMs: 5000, onStatus: () => {} });

    expect(
      queue.enqueue("ws-1", {
        kind: "summarize",
        run: async () => {
          await gate;
        },
      })
    ).toBe(true);

    expect(
      queue.enqueue("ws-1", {
        kind: "summarize",
        run: async () => {},
      })
    ).toBe(false);

    release();
    await new Promise((r) => setTimeout(r, 20));

    expect(
      queue.enqueue("ws-1", {
        kind: "summarize",
        run: async () => {},
      })
    ).toBe(true);
  });

  it("continues queue after a job throws or times out", async () => {
    vi.useFakeTimers();
    const ran: string[] = [];
    const queue = new AiQueue({ timeoutMs: 100, onStatus: () => {} });

    queue.enqueue("ws-1", {
      kind: "ask",
      run: async () => {
        ran.push("throws");
        throw new Error("boom");
      },
    });
    queue.enqueue("ws-1", {
      kind: "ask",
      run: async (signal) => {
        ran.push("hangs");
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        });
      },
    });
    queue.enqueue("ws-1", {
      kind: "ask",
      run: async () => {
        ran.push("after");
      },
    });

    await vi.advanceTimersByTimeAsync(150);
    vi.useRealTimers();

    expect(ran).toEqual(["throws", "hangs", "after"]);
    expect(queue.getStatus("ws-1")).toEqual({ processing: null, pending: 0 });
  });

  it("enforces timeout even when a job ignores AbortSignal", async () => {
    vi.useFakeTimers();
    const ran: string[] = [];
    const queue = new AiQueue({ timeoutMs: 50, onStatus: () => {} });

    queue.enqueue("ws-1", {
      kind: "ask",
      run: async () => {
        ran.push("uncooperative");
        await new Promise(() => {}); // never resolves and ignores signal
      },
    });
    queue.enqueue("ws-1", {
      kind: "ask",
      run: async () => {
        ran.push("next");
      },
    });

    await vi.advanceTimersByTimeAsync(100);
    vi.useRealTimers();

    expect(ran).toEqual(["uncooperative", "next"]);
    expect(queue.getStatus("ws-1")).toEqual({ processing: null, pending: 0 });
  });
});
