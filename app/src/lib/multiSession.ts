import type { DummyAccount } from "@/data/dummyAccounts";

export interface UserSession {
  id: string; // e.g. "sess-guru-smp", "sess-pelajar-smp-cilegon", or "sess-uid-..."
  userId: string;
  email: string;
  fullName: string;
  role: "mahasiswa" | "dosen" | "proctor" | "admin" | string;
  roleLabel: string;
  institution: string;
  canManageStudents?: boolean;
  isSuperadmin?: boolean;
  isDemo: boolean;
  route: string;
  lastActive: number;
}

export const MULTI_SESSIONS_STORAGE_KEY = "arci-multi-sessions-registry";
export const TAB_SESSION_STORAGE_KEY = "arci-active-tab-session-id";
export const LEGACY_DEMO_KEY = "arci-active-demo-account";
export const DEMO_SESSION_COOKIE = "arci-demo-session";

export function getAllSessions(): UserSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(MULTI_SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveAllSessions(sessions: UserSession[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MULTI_SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // storage quota or private mode
  }
}

export function getTabSessionId(): string | null {
  if (typeof window === "undefined") return null;
  // 1. Check URL query param "?session=..." first
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const paramSession = urlParams.get("session");
    if (paramSession) {
      sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, paramSession);
      return paramSession;
    }
  } catch {
    // ignore
  }

  // 2. Check tab-isolated sessionStorage
  try {
    return sessionStorage.getItem(TAB_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setTabSessionId(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, sessionId);
  } catch {
    // ignore
  }
}

export function clearTabSession(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(TAB_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function createSessionFromDummy(account: DummyAccount): UserSession {
  return {
    id: `sess-${account.id}`,
    userId: account.id,
    email: account.email,
    fullName: account.name,
    role: account.role,
    roleLabel: account.roleLabel,
    institution: `${account.unit} • ${account.identifier}`,
    canManageStudents: account.role === "admin" || account.id === "guru-sma",
    isSuperadmin:
      account.role === "admin" &&
      account.unit.toLowerCase().includes("superadmin"),
    isDemo: true,
    route: account.route,
    lastActive: Date.now(),
  };
}

export function addOrUpdateSession(session: UserSession): void {
  if (typeof window === "undefined") return;
  const sessions = getAllSessions().filter((s) => s.id !== session.id);
  const updated: UserSession = { ...session, lastActive: Date.now() };
  saveAllSessions([updated, ...sessions]);
  setTabSessionId(updated.id);
  // The cookie only lets middleware recognize local demo mode. The selected
  // account itself remains tab-isolated in sessionStorage.
  const demoSession = [updated, ...sessions].find((item) => item.isDemo);
  try {
    document.cookie = demoSession
      ? `${DEMO_SESSION_COOKIE}=${encodeURIComponent(
          demoSession.id
        )}; path=/; SameSite=Lax`
      : `${DEMO_SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  } catch {
    // ignore cookie restrictions
  }
}

export function removeSession(sessionId: string): void {
  if (typeof window === "undefined") return;
  const sessions = getAllSessions().filter((s) => s.id !== sessionId);
  saveAllSessions(sessions);
  const currentTab = getTabSessionId();
  if (currentTab === sessionId) {
    clearTabSession();
  }
  if (sessions.length === 0) {
    try {
      document.cookie = `${DEMO_SESSION_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
    } catch {
      // ignore cookie restrictions
    }
  }
}

export function getActiveSessionForTab(): UserSession | null {
  if (typeof window === "undefined") return null;
  const sessions = getAllSessions();
  const tabId = getTabSessionId();

  if (tabId) {
    const found = sessions.find((s) => s.id === tabId);
    if (found) return found;
  }

  // Fallback: check legacy demo account if multi-sessions is empty
  try {
    const legacy = localStorage.getItem(LEGACY_DEMO_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as DummyAccount;
      if (parsed && parsed.id) {
        const converted = createSessionFromDummy(parsed);
        addOrUpdateSession(converted);
        return converted;
      }
    }
  } catch {
    // ignore
  }

  // If no tab session, return the most recent active session
  return sessions[0] ?? null;
}
