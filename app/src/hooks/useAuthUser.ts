"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import type { DummyAccount } from "@/data/dummyAccounts";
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
}

const DEMO_STORAGE_KEY = "arci-active-demo-account";

export function setActiveDemoAccount(account: DummyAccount) {
  if (typeof window !== "undefined") {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(account));
  }
}

export function clearActiveDemoAccount() {
  if (typeof window !== "undefined") {
    localStorage.removeItem(DEMO_STORAGE_KEY);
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
  const [demoAccount, setDemoAccount] = useState<DummyAccount | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const saved = localStorage.getItem(DEMO_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as DummyAccount;
    } catch {
      // ignore invalid JSON
    }
    return null;
  });
  const [loading, setLoading] = useState(true);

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

  const profile: AuthProfile = user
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

  async function signOut() {
    clearActiveDemoAccount();
    setDemoAccount(null);
    setDbProfile(null);
    await supabase.auth.signOut();
    setUser(null);
  }

  return { user, profile, loading, signOut, supabase };
}
