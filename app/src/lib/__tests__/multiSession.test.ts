import { beforeEach, describe, expect, it } from "vitest";
import { DUMMY_ACCOUNTS } from "@/data/dummyAccounts";
import {
  addOrUpdateSession,
  createSessionFromDummy,
  getActiveSessionForTab,
  getAllSessions,
  getTabSessionId,
  removeSession,
  setTabSessionId,
} from "@/lib/multiSession";

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length() {
    return this.store.size;
  }
  clear() {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
}

describe("MultiSession Manager", () => {
  beforeEach(() => {
    const mockLocal = new MockStorage();
    const mockSession = new MockStorage();

    // Setup window and storage in test env
    globalThis.window = {
      location: { search: "" } as unknown as Location,
    } as unknown as Window & typeof globalThis;
    globalThis.localStorage = mockLocal;
    globalThis.sessionStorage = mockSession;
  });

  it("creates a session from dummy account correctly", () => {
    const guru = DUMMY_ACCOUNTS.find((a) => a.id === "guru-smp-cilegon")!;
    const session = createSessionFromDummy(guru);

    expect(session.id).toBe(`sess-${guru.id}`);
    expect(session.fullName).toBe(guru.name);
    expect(session.role).toBe(guru.role);
    expect(session.route).toBe("/instructor");
    expect(session.isDemo).toBe(true);
  });

  it("stores multiple active accounts simultaneously", () => {
    const guru = DUMMY_ACCOUNTS.find((a) => a.id === "guru-smp-cilegon")!;
    const siswa = DUMMY_ACCOUNTS.find((a) => a.id === "pelajar-smp-cilegon")!;
    const pengawas = DUMMY_ACCOUNTS.find((a) => a.id === "pengawas-cilegon")!;

    addOrUpdateSession(createSessionFromDummy(guru));
    addOrUpdateSession(createSessionFromDummy(siswa));
    addOrUpdateSession(createSessionFromDummy(pengawas));

    const sessions = getAllSessions();
    expect(sessions.length).toBe(3);
    expect(sessions.some((s) => s.id === `sess-${guru.id}`)).toBe(true);
    expect(sessions.some((s) => s.id === `sess-${siswa.id}`)).toBe(true);
    expect(sessions.some((s) => s.id === `sess-${pengawas.id}`)).toBe(true);
  });

  it("isolates tab active session via sessionStorage", () => {
    const guru = DUMMY_ACCOUNTS.find((a) => a.id === "guru-smp-cilegon")!;
    const siswa = DUMMY_ACCOUNTS.find((a) => a.id === "pelajar-smp-cilegon")!;

    addOrUpdateSession(createSessionFromDummy(guru));
    addOrUpdateSession(createSessionFromDummy(siswa));

    // Tab 1 sets session to guru
    setTabSessionId(`sess-${guru.id}`);
    expect(getTabSessionId()).toBe(`sess-${guru.id}`);
    expect(getActiveSessionForTab()?.fullName).toBe(guru.name);

    // Tab 2 sets session to siswa
    setTabSessionId(`sess-${siswa.id}`);
    expect(getTabSessionId()).toBe(`sess-${siswa.id}`);
    expect(getActiveSessionForTab()?.fullName).toBe(siswa.name);
  });

  it("removes session cleanly", () => {
    const guru = DUMMY_ACCOUNTS.find((a) => a.id === "guru-smp-cilegon")!;
    const sess = createSessionFromDummy(guru);
    addOrUpdateSession(sess);
    expect(getAllSessions().length).toBe(1);

    removeSession(sess.id);
    expect(getAllSessions().length).toBe(0);
    expect(getTabSessionId()).toBeNull();
  });
});
