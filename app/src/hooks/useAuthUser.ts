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
  isDemo: boolean;
}

const DEMO_STORAGE_KEY = "arci-active-demo-account";

export function setActiveDemoAccount(account: DummyAccount) {
  if (typeof window !== "undefined") {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(account));
    document.cookie = `arci-demo-role=${encodeURIComponent(account.role)}; path=/; max-age=${60 * 60 * 24}; SameSite=Lax`;
  }
}

export function clearActiveDemoAccount() {
  if (typeof window !== "undefined") {
    localStorage.removeItem(DEMO_STORAGE_KEY);
    document.cookie = "arci-demo-role=; path=/; max-age=0; SameSite=Lax";
  }
}

export function useAuthUser(fallbackName: string, fallbackMeta: string) {
  const [supabase] = useState(() => createClient());
  const [user, setUser] = useState<User | null>(null);
  const [demoAccount, setDemoAccount] = useState<DummyAccount | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    try {
      const saved = localStorage.getItem(DEMO_STORAGE_KEY);
      if (saved) {
        setDemoAccount(JSON.parse(saved) as DummyAccount);
      }
    } catch {
      // ignore invalid JSON
    }

    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const profile: AuthProfile = user
    ? {
        id: user.id,
        email: user.email ?? "",
        fullName:
          (user.user_metadata?.full_name as string | undefined) ||
          user.email?.split("@")[0] ||
          fallbackName,
        role: (user.user_metadata?.role as string | undefined) || "mahasiswa",
        institution:
          (user.user_metadata?.institution as string | undefined) ||
          fallbackMeta,
        isDemo: false,
      }
    : demoAccount
    ? {
        id: demoAccount.id,
        email: demoAccount.email,
        fullName: demoAccount.name,
        role: demoAccount.role,
        institution: `${demoAccount.unit} • ${demoAccount.identifier}`,
        isDemo: true,
      }
    : {
        id: "demo-user",
        email: "demo@arci.id",
        fullName: fallbackName,
        role: "demo",
        institution: fallbackMeta,
        isDemo: true,
      };

  async function signOut() {
    clearActiveDemoAccount();
    setDemoAccount(null);
    await supabase.auth.signOut();
    setUser(null);
  }

  return { user, profile, loading, signOut, supabase };
}
