import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { LandingPage } from "./components/LandingPage";
import { WorkspaceRoom } from "./components/WorkspaceRoom";
import { api, ApiError, type JoinResponse, type SessionInfo } from "./lib/api";
import { clearSessionToken, loadSessionToken, saveSessionToken } from "./lib/session";

export default function App() {
  const [checking, setChecking] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);

  useEffect(() => {
    const token = loadSessionToken();
    if (!token) {
      setChecking(false);
      return;
    }

    api
      .resumeSession(token)
      .then((info) => {
        setSessionToken(token);
        setSession(info);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          clearSessionToken();
        }
      })
      .finally(() => setChecking(false));
  }, []);

  function handleJoined(data: JoinResponse) {
    saveSessionToken(data.sessionToken);
    setSessionToken(data.sessionToken);
    setSession({ workspace: data.workspace, participant: data.participant });
  }

  function handleLeave() {
    clearSessionToken();
    setSessionToken(null);
    setSession(null);
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </main>
    );
  }

  if (!session || !sessionToken) {
    return <LandingPage onJoined={handleJoined} />;
  }

  return <WorkspaceRoom session={session} sessionToken={sessionToken} onLeave={handleLeave} />;
}
