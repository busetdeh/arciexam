"use client";

import { useI18nStore } from "@/store/i18nStore";

export function LanguageSwitcher() {
  const { locale, setLocale } = useI18nStore();

  return (
    <div
      role="group"
      aria-label="Pilih Bahasa"
      className="inline-flex items-center p-0.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-[11px] font-bold"
    >
      <button
        type="button"
        onClick={() => setLocale("id")}
        className={`px-2 py-1 rounded-md transition-colors ${
          locale === "id"
            ? "bg-primary text-on-primary"
            : "text-on-surface-variant hover:text-primary"
        }`}
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => setLocale("en")}
        className={`px-2 py-1 rounded-md transition-colors ${
          locale === "en"
            ? "bg-primary text-on-primary"
            : "text-on-surface-variant hover:text-primary"
        }`}
      >
        EN
      </button>
    </div>
  );
}
