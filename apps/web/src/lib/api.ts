import type { Message, Participant, Workspace, WorkspaceItems } from "@gcc/shared";

export interface SessionInfo {
  workspace: Workspace;
  participant: Participant;
}

export interface JoinResponse extends SessionInfo {
  sessionToken: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new ApiError(res.status, body.error ?? "Permintaan gagal");
  }
  return body;
}

export const api = {
  createWorkspace(name: string): Promise<JoinResponse> {
    return requestJson<JoinResponse>("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  },

  joinWorkspace(code: string, name: string): Promise<JoinResponse> {
    return requestJson<JoinResponse>(
      `/api/workspaces/${encodeURIComponent(code.trim().toUpperCase())}/join`,
      {
        method: "POST",
        body: JSON.stringify({ name }),
      }
    );
  },

  resumeSession(token: string): Promise<SessionInfo> {
    return requestJson<SessionInfo>("/api/session", {
      headers: { "x-session-token": token },
    });
  },

  getMessages(
    code: string,
    token: string,
    opts: { before?: string; limit?: number } = {}
  ): Promise<{ messages: Message[]; hasMore: boolean }> {
    const params = new URLSearchParams();
    if (opts.before) params.set("before", opts.before);
    if (opts.limit) params.set("limit", String(opts.limit));
    const qs = params.toString();
    return requestJson<{ messages: Message[]; hasMore: boolean }>(
      `/api/workspaces/${encodeURIComponent(code)}/messages${qs ? `?${qs}` : ""}`,
      { headers: { "x-session-token": token } }
    );
  },

  getItems(code: string, token: string): Promise<WorkspaceItems> {
    return requestJson<WorkspaceItems>(`/api/workspaces/${encodeURIComponent(code)}/items`, {
      headers: { "x-session-token": token },
    });
  },
};
