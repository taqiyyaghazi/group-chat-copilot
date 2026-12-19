import type { Participant } from "@gcc/shared";

interface SocketEntry {
  workspaceId: string;
  participant: Participant;
}

export class PresenceTracker {
  private readonly socketToEntry = new Map<string, SocketEntry>();
  private readonly workspaceSockets = new Map<string, Set<string>>();

  add(workspaceId: string, participant: Participant, socketId: string): Participant[] {
    this.socketToEntry.set(socketId, { workspaceId, participant });
    let set = this.workspaceSockets.get(workspaceId);
    if (!set) {
      set = new Set();
      this.workspaceSockets.set(workspaceId, set);
    }
    set.add(socketId);
    return this.list(workspaceId);
  }

  remove(socketId: string): { workspaceId: string; participants: Participant[] } | null {
    const entry = this.socketToEntry.get(socketId);
    if (!entry) return null;
    this.socketToEntry.delete(socketId);
    const set = this.workspaceSockets.get(entry.workspaceId);
    if (set) {
      set.delete(socketId);
      if (set.size === 0) {
        this.workspaceSockets.delete(entry.workspaceId);
      }
    }
    return {
      workspaceId: entry.workspaceId,
      participants: this.list(entry.workspaceId),
    };
  }

  list(workspaceId: string): Participant[] {
    const set = this.workspaceSockets.get(workspaceId);
    if (!set) return [];
    const byId = new Map<string, Participant>();
    for (const socketId of set) {
      const entry = this.socketToEntry.get(socketId);
      if (entry && !byId.has(entry.participant.id)) {
        byId.set(entry.participant.id, entry.participant);
      }
    }
    return Array.from(byId.values());
  }
}
