const SESSION_KEY = "gcc:sessionToken";

function getStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function loadSessionToken(storage?: Storage): string | null {
  return getStorage(storage)?.getItem(SESSION_KEY) ?? null;
}

export function saveSessionToken(token: string, storage?: Storage): void {
  getStorage(storage)?.setItem(SESSION_KEY, token);
}

export function clearSessionToken(storage?: Storage): void {
  getStorage(storage)?.removeItem(SESSION_KEY);
}
