import { MessageSquare, Plus, LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, type JoinResponse } from "@/lib/api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface LandingPageProps {
  onJoined: (data: JoinResponse) => void;
}

export function LandingPage({ onJoined }: LandingPageProps) {
  const [mode, setMode] = useState<"join" | "create">("create");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data =
        mode === "create"
          ? await api.createWorkspace(name)
          : await api.joinWorkspace(code, name);
      onJoined(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal masuk workspace");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-tight">Group Chat Copilot</h1>
            <p className="text-xs text-muted-foreground">
              Diskusi real-time dengan Task, Decision, dan Open Question
            </p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          <button
            type="button"
            onClick={() => {
              setMode("create");
              setError(null);
            }}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition cursor-pointer ${
              mode === "create" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground"
            }`}
          >
            Buat workspace
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("join");
              setError(null);
            }}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition cursor-pointer ${
              mode === "join" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground"
            }`}
          >
            Gabung
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "join" && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="workspace-code">
                Kode Workspace
              </label>
              <Input
                id="workspace-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="K7P2QX"
                maxLength={6}
                required
                autoComplete="off"
                className="font-mono tracking-widest uppercase"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="participant-name">
              Nama Kamu
            </label>
            <Input
              id="participant-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Budi"
              maxLength={32}
              required
              autoComplete="off"
            />
          </div>

          {error && (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={loading}>
            {mode === "create" ? <Plus className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
            {loading
              ? "Memproses..."
              : mode === "create"
                ? "Buat & Masuk Workspace"
                : "Gabung ke Workspace"}
          </Button>
        </form>
      </div>
    </main>
  );
}
