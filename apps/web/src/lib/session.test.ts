import { beforeEach, describe, expect, it } from "vitest";
import { clearSessionToken, loadSessionToken, saveSessionToken } from "./session.js";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

describe("session storage helpers", () => {
  const storage = new MemoryStorage();

  beforeEach(() => {
    storage.clear();
  });

  it("saves, loads, and clears sessionToken from storage", () => {
    saveSessionToken("tok-123", storage);
    expect(loadSessionToken(storage)).toBe("tok-123");
    clearSessionToken(storage);
    expect(loadSessionToken(storage)).toBeNull();
  });

  it("returns null when storage is empty", () => {
    expect(loadSessionToken(storage)).toBeNull();
  });
});
