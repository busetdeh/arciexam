"use client";

import { useEffect, useState } from "react";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import {
  fetchSettingsFromSupabase,
  upsertSettingsToSupabase,
} from "@/lib/supabase/dbSync";
import { useExamStore } from "@/store/examStore";

const ADMIN_NAV: NavItem[] = [
  { label: "Dasbor Admin", href: "/admin", icon: "dashboard" },
  { label: "Sekolah & Institusi", href: "/admin/institutions", icon: "apartment" },
  { label: "Paket Harga", href: "/admin/pricing", icon: "sell" },
  { label: "Tagihan & Reporting", href: "/admin/billing", icon: "receipt_long" },
  { label: "Konten Portal", href: "/admin/portal-content", icon: "web" },
  { label: "Pengaturan & Integrasi", href: "/admin/settings", icon: "settings" },
];

export default function AdminSettingsPage() {
  const { settings, updateSettings } = useExamStore();
  const { profile } = useAuthUser(
    "Budi Santoso, M.T.",
    "Superadmin • SMP/SMU/SMK & PT"
  );
  const [saved, setSaved] = useState(false);
  const [webhookError, setWebhookError] = useState<string | null>(null);

  useEffect(() => {
    if (profile.isDemo || !profile.id || profile.id === "unauthenticated") return;
    fetchSettingsFromSupabase(profile.id).then((remote) => {
      if (remote) updateSettings(remote);
    });
  }, [profile.id, profile.isDemo, updateSettings]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setWebhookError(null);
    const hook = settings.lmsWebhook.trim();
    if (hook) {
      try {
        const u = new URL(hook);
        const h = u.hostname.toLowerCase();
        if (
          u.protocol !== "https:" ||
          h === "localhost" ||
          h.endsWith(".local") ||
          h.endsWith(".internal") ||
          /^127\.|^10\.|^192\.168\.|^169\.254\./.test(h)
        ) {
          setWebhookError(
            "LMS Webhook wajib menggunakan HTTPS publik (bukan localhost/IP privat)."
          );
          return;
        }
      } catch {
        setWebhookError("Format URL LMS Webhook tidak valid.");
        return;
      }
    }
    if (!profile.isDemo && profile.id !== "unauthenticated") {
      await upsertSettingsToSupabase(profile.id, settings);
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <DashboardShell
      roleLabel="Administrator Institusi"
      userName="Budi Santoso, M.T."
      userMeta="Superadmin • SMP/SMU/SMK & PT"
      navItems={ADMIN_NAV}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Pengaturan Sistem, AI Proctoring &amp; Integrasi
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Seluruh perubahan konfigurasi tersimpan dinamis di store aplikasi.
            </p>
          </div>
          {saved && (
            <span className="px-3 py-1.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-xs font-bold">
              Konfigurasi Tersimpan ✓
            </span>
          )}
        </div>

        <form
          className="grid grid-cols-1 lg:grid-cols-2 gap-6"
          onSubmit={handleSaveSettings}
        >
          {/* Proctoring AI */}
          <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <h2 className="font-headline-sm text-primary font-bold">
              Proctoring AI &amp; Ambang Toleransi
            </h2>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Sensitivitas Gaze Tracking
              </label>
              <select
                value={settings.gazeSensitivity}
                onChange={(e) =>
                  updateSettings({ gazeSensitivity: e.target.value })
                }
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low"
              >
                <option>Ketat (3 detik di luar layar)</option>
                <option>Standar (5 detik di luar layar)</option>
                <option>Toleran (8 detik di luar layar)</option>
              </select>
            </div>
            <label className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low cursor-pointer">
              <span className="text-sm font-semibold">
                Deteksi Suara Sekunder (Silero VAD)
              </span>
              <input
                type="checkbox"
                checked={settings.vadEnabled}
                onChange={(e) =>
                  updateSettings({ vadEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-secondary"
              />
            </label>
          </section>

          {/* Email SMTP & Notifications */}
          <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <h2 className="font-headline-sm text-primary font-bold">
              Email SMTP &amp; Notifikasi
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={settings.smtpHost}
                onChange={(e) => updateSettings({ smtpHost: e.target.value })}
                placeholder="SMTP Host"
                className="px-3.5 py-2 rounded-lg bg-surface-container-low"
              />
              <input
                type="number"
                value={settings.smtpPort}
                onChange={(e) =>
                  updateSettings({ smtpPort: Number(e.target.value) })
                }
                placeholder="Port"
                className="px-3.5 py-2 rounded-lg bg-surface-container-low"
              />
            </div>
            <input
              type="url"
              placeholder="Slack / Webhook Notifikasi URL"
              value={settings.slackWebhook}
              onChange={(e) =>
                updateSettings({ slackWebhook: e.target.value })
              }
              className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low"
            />
          </section>

          {/* Branding */}
          <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <h2 className="font-headline-sm text-primary font-bold">
              Branding Sekolah / Kampus
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-on-surface-variant mb-1">
                  Warna Utama (Primary)
                </label>
                <input
                  type="color"
                  value={settings.primaryColor}
                  onChange={(e) =>
                    updateSettings({ primaryColor: e.target.value })
                  }
                  className="w-full h-10 rounded-lg cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs text-on-surface-variant mb-1">
                  Warna Aksen (Secondary)
                </label>
                <input
                  type="color"
                  value={settings.secondaryColor}
                  onChange={(e) =>
                    updateSettings({ secondaryColor: e.target.value })
                  }
                  className="w-full h-10 rounded-lg cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* API Keys & LMS */}
          <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <h2 className="font-headline-sm text-primary font-bold">
              API Keys &amp; LMS Integration (LTI 1.3 / Webhook)
            </h2>
            <div className="flex gap-2">
              <input
                readOnly
                type="text"
                value={settings.apiKey}
                className="flex-1 px-3.5 py-2 rounded-lg bg-surface-container-low font-mono text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    apiKey: `arci_live_${Math.random()
                      .toString(36)
                      .slice(2, 14)}`,
                  })
                }
                className="px-3 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-bold"
              >
                Regenerate
              </button>
            </div>
            <input
              type="url"
              value={settings.lmsWebhook}
              onChange={(e) => updateSettings({ lmsWebhook: e.target.value })}
              placeholder="https://lms.sekolah.sch.id/api/arci-webhook"
              className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-sm"
            />
            {webhookError && (
              <p className="text-xs font-semibold text-error">
                {webhookError}
              </p>
            )}
          </section>

          <div className="lg:col-span-2 flex justify-end">
            <button
              type="submit"
              className="px-6 py-3 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-lg font-bold shadow-sm"
            >
              Simpan Semua Pengaturan
            </button>
          </div>
        </form>
      </div>
    </DashboardShell>
  );
}
