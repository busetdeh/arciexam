"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { safeStorage } from "@/lib/safeStorage";

export type Locale = "id" | "en";

export const DICTIONARY = {
  id: {
    navFeatures: "Fitur Utama",
    navDemo: "Demo Peran",
    navPricing: "Paket Harga",
    navSecurity: "Keamanan",
    loginBtn: "Masuk",
    getStartedBtn: "Mulai Sekarang",
    heroBadge: "Platform Ujian Resmi SMP, SMU/SMK & Perguruan Tinggi",
    heroTitle: "Platform Asesmen Digital & Pengawasan Ujian Berbasis AI",
    heroSubtitle:
      "Bangun bank soal, selenggarakan ujian berisiko tinggi secara aman, dan analisis metrik kognitif waktu-nyata dalam satu portal terpadu berstandar WCAG 2.1 AA.",
    logout: "Keluar",
    switchAccount: "Ganti Akun",
    portal: "Portal",
  },
  en: {
    navFeatures: "Features",
    navDemo: "Role Demo",
    navPricing: "Pricing",
    navSecurity: "Security",
    loginBtn: "Sign In",
    getStartedBtn: "Get Started",
    heroBadge: "Official Exam Platform for Junior/Senior High & Universities",
    heroTitle: "Digital Assessment & AI-Proctored Examination Platform",
    heroSubtitle:
      "Build question banks, deliver high-stakes exams securely, and analyze real-time psychometric metrics in one WCAG 2.1 AA compliant portal.",
    logout: "Sign Out",
    switchAccount: "Switch Account",
    portal: "Portal",
  },
} as const;

interface I18nState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

export const useI18nStore = create<I18nState>()(
  persist(
    (set) => ({
      locale: "id",
      setLocale: (locale) => set({ locale }),
    }),
    {
      name: "arci-locale",
      storage: createJSONStorage(() => safeStorage),
    }
  )
);

export function useT() {
  const locale = useI18nStore((s) => s.locale);
  return { locale: locale || "id", t: DICTIONARY[locale] ?? DICTIONARY.id };
}
