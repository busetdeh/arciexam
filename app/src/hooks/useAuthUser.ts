"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import type { DummyAccount } from "@/data/dummyAccounts";
import {
  addOrUpdateSession,
  clearTabSession,
  createSessionFromDummy,
  getActiveSessionForTab,
  getAllSessions,
  removeSession,
  setTabSessionId,
  type UserSession,
} from "@/lib/multiSession";
import { createClient } from "@/lib/supabase/client";

export interface AuthProfile {
  id: string;
  email: string;
  fullName: string;
  role: string;
  institution: string;
  canManageStudents: boolean;
  isSuperadmin: boolean;
  isDemo: boolean;
  sessionId?: string;
  route?: string;
}

const DEMO_STORAGE_KEY = "arci-active-demo-account";

export function setActiveDemoAccount(account: DummyAccount) {
  if (typeof window !== "undefined") {
    const sess = createSessionFromDummy(account);
    addOrUpdateSession(sess);
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(account));
  }
}

export function clearActiveDemoAccount(options?: { keepTabSession?: boolean }) {
  if (typeof window !== "undefined") {
    localStorage.removeItem(DEMO_STORAGE_KEY);
    if (!options?.keepTabSession) clearTabSession();
  }
}

export function useAuthUser(fallbackName: string, fallbackMeta: string) {
  const [supabase] = useState(() => createClient());
  const [user, setUser] = useState<User | null>(null);
  const [dbProfile, setDbProfile] = useState<{
    full_name: string;
    role: string;
    institution: string;
    can_manage_students: boolean;
  } | null>(null);
  const [demoAccount, setDemoAccount] = useState<DummyAccount | null>(null);
  const [activeSession, setActiveSession] = useState<UserSession | null>(null);
  const [allSessions, setAllSessions] = useState<UserSession[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    function syncSessions() {
      const sess = getActiveSessionForTab();
      setActiveSession(sess);
      setAllSessions(getAllSessions());

      try {
        const saved = localStorage.getItem(DEMO_STORAGE_KEY);
        if (saved) {
          setDemoAccount(JSON.parse(saved) as DummyAccount);
        }
      } catch {
        // ignore
      }
    }

    syncSessions();

    window.addEventListener("storage", syncSessions);
    return () => window.removeEventListener("storage", syncSessions);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadUserAndProfile() {
      const { data } = await supabase.auth.getUser();
      if (!active) return;
      const authUser = data.user ?? null;
      setUser(authUser);

      if (authUser) {
        const { data: row } = await supabase
          .from("profiles")
          .select("full_name, role, institution, can_manage_students")
          .eq("id", authUser.id)
          .maybeSingle();
        if (active && row) {
          setDbProfile(row);
        }
      }
      if (active) setLoading(false);
    }

    loadUserAndProfile();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      if (!session?.user) {
        setDbProfile(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const isSuperadmin = Boolean(
    user?.app_metadata?.is_superadmin ||
      user?.app_metadata?.role === "superadmin" ||
      user?.email?.toLowerCase() === "guntur@arciexam.com" ||
      dbProfile?.institution?.toLowerCase().includes("arci exam pusat") ||
      dbProfile?.institution?.toLowerCase().includes("superadmin")
  );

  const profile: AuthProfile = activeSession
    ? {
        id: activeSession.userId,
        email: activeSession.email,
        fullName: activeSession.fullName,
        role: activeSession.role,
        institution: activeSession.institution,
        canManageStudents: Boolean(activeSession.canManageStudents),
        isSuperadmin: Boolean(activeSession.isSuperadmin),
        isDemo: activeSession.isDemo,
        sessionId: activeSession.id,
        route: activeSession.route,
      }
    : user
    ? {
        id: user.id,
        email: user.email ?? "",
        fullName:
          dbProfile?.full_name ||
          user.email?.split("@")[0] ||
          fallbackName,
        role: dbProfile?.role || "mahasiswa",
        institution: dbProfile?.institution || fallbackMeta,
        canManageStudents: Boolean(dbProfile?.can_manage_students),
        isSuperadmin,
        isDemo: false,
        sessionId: `sess-${user.id}`,
        route:
          dbProfile?.role === "admin"
            ? "/admin"
            : dbProfile?.role === "dosen"
            ? "/instructor"
            : dbProfile?.role === "proctor"
            ? "/proctor"
            : "/student",
      }
    : demoAccount
    ? {
        id: demoAccount.id,
        email: demoAccount.email,
        fullName: demoAccount.name,
        role: demoAccount.role,
        institution: `${demoAccount.unit} • ${demoAccount.identifier}`,
        canManageStudents:
          demoAccount.role === "admin" || demoAccount.id === "guru-sma",
        isSuperadmin:
          demoAccount.role === "admin" &&
          demoAccount.unit.toLowerCase().includes("superadmin"),
        isDemo: true,
        sessionId: `sess-${demoAccount.id}`,
        route: demoAccount.route,
      }
    : {
        id: "unauthenticated",
        email: "",
        fullName: fallbackName,
        role: "",
        institution: fallbackMeta,
        canManageStudents: false,
        isSuperadmin: false,
        isDemo: true,
      };

  function switchSession(sessionId: string, openInNewTab: boolean = false) {
    const target = allSessions.find((s) => s.id === sessionId);
    if (!target) return;
    if (openInNewTab) {
      window.open(`${target.route}?session=${target.id}`, "_blank");
    } else {
      setTabSessionId(target.id);
      setActiveSession(target);
      window.location.href = `${target.route}?session=${target.id}`;
    }
  }

  function launchNewSession(account: DummyAccount, openInNewTab: boolean = true) {
    const sess = createSessionFromDummy(account);
    addOrUpdateSession(sess);
    if (openInNewTab) {
      window.open(`${sess.route}?session=${sess.id}`, "_blank");
    } else {
      setTabSessionId(sess.id);
      setActiveSession(sess);
      window.location.href = `${sess.route}?session=${sess.id}`;
    }
  }

  async function signOut(everywhere: boolean = false) {
    if (activeSession) {
      removeSession(activeSession.id);
    }
    clearTabSession();
    clearActiveDemoAccount();
    setActiveSession(null);
    setDemoAccount(null);
    setDbProfile(null);
    if (everywhere) {
      await supabase.auth.signOut();
      setUser(null);
    }
  }

  return {
    user,
    profile,
    loading,
    signOut,
    supabase,
    sessions: allSessions,
    activeSession,
    switchSession,
    launchNewSession,
  };
}
