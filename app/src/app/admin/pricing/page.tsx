"use client";

import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getAdminNav, getAdminRoleLabel } from "@/app/admin/nav";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";

type BillingCycle = "Per Sesi Ujian" | "Per Bulan" | "Per Semester" | "Per Tahun";

interface PricingPlanRow {
  id: string;
  code: string;
  name: string;
  target_level: string;
  billing_cycle: BillingCycle;
  price_idr: number;
  student_quota: number;
  proctoring_included: boolean;
  features: string[];
  is_popular: boolean;
  is_active: boolean;
  sort_order: number;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function AdminPricingPage() {
  const { profile } = useAuthUser(
    "Guntur (Root / Owner)",
    "Superadmin • ARCI EXAM Pusat"
  );

  const [plans, setPlans] = useState<PricingPlanRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);

  // Create form state
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [targetLevel, setTargetLevel] = useState("SMP / SMA / SMK");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("Per Bulan");
  const [priceIdr, setPriceIdr] = useState(1500000);
  const [studentQuota, setStudentQuota] = useState(250);
  const [proctoringIncluded, setProctoringIncluded] = useState(true);
  const [isPopular, setIsPopular] = useState(false);
  const [sortOrder, setSortOrder] = useState(1);
  const [featuresText, setFeaturesText] = useState(
    "AI Proctoring Live (Kamera + VAD)\nBank Soal QTI 2.1 XML & JSON\nSegel Integritas SHA-256\nAnalitik Psikometrik & Ekspor Excel/PDF"
  );
  const [saving, setSaving] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<
    Partial<PricingPlanRow> & { featuresText?: string }
  >({});

  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/pricing-plans")
      .then((r) => r.json())
      .then((data: { plans?: PricingPlanRow[]; tableMissing?: boolean }) => {
        if (!active) return;
        setTableMissing(Boolean(data.tableMissing));
        if (Array.isArray(data.plans)) setPlans(data.plans);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setBanner(null);
    setSaving(true);

    try {
      const features = featuresText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      const res = await fetch("/api/admin/pricing-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          name: name.trim(),
          targetLevel: targetLevel.trim(),
          billingCycle,
          priceIdr,
          studentQuota,
          proctoringIncluded,
          features,
          isPopular,
          isActive: true,
          sortOrder,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        plan?: PricingPlanRow;
      };
      if (!res.ok || !data.plan) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal menyimpan paket harga.",
        });
        setSaving(false);
        return;
      }

      setPlans((prev) => {
        const rest = prev.filter((p) => p.id !== data.plan!.id);
        return [data.plan!, ...rest];
      });
      setCode("");
      setName("");
      setBanner({
        type: "ok",
        text: `Paket "${data.plan.name}" tersimpan dan siap digunakan di Portal & Tagihan.`,
      });
    } catch {
      setBanner({ type: "err", text: "Gagal menghubungi server." });
    } finally {
      setSaving(false);
    }
  }

  async function handleSeedDefaults() {
    setBanner(null);
    const defaults = [
      {
        code: "STARTER-UJIAN",
        name: "Starter Ujian Sekolah",
        targetLevel: "SMP / SMA / SMK",
        billingCycle: "Per Bulan",
        priceIdr: 750000,
        studentQuota: 150,
        proctoringIncluded: false,
        isPopular: false,
        sortOrder: 1,
        features: [
          "Ujian CBT Terjadwal & Acak Soal",
          "Tab-Lock & Auto-Save Jawaban",
          "Penilaian Server + Segel SHA-256",
          "Ekspor Nilai Excel (.xlsx) & PDF",
        ],
      },
      {
        code: "PRO-PROCTORING",
        name: "Pro Ujian + AI Proctoring",
        targetLevel: "SMA / SMK / Perguruan Tinggi",
        billingCycle: "Per Bulan",
        priceIdr: 1750000,
        studentQuota: 500,
        proctoringIncluded: true,
        isPopular: true,
        sortOrder: 2,
        features: [
          "Semua Fitur Paket Starter",
          "AI Proctoring Live (Kamera + VAD Audio)",
          "Konsol Pengawas Real-Time & Jeda Sesi",
          "Analitik Discrimination Index & Time-on-Question",
        ],
      },
      {
        code: "ENTERPRISE-KAMPUS",
        name: "Enterprise Kampus & Dinas",
        targetLevel: "Perguruan Tinggi / Dinas Pendidikan",
        billingCycle: "Per Semester",
        priceIdr: 7500000,
        studentQuota: 3000,
        proctoringIncluded: true,
        isPopular: false,
        sortOrder: 3,
        features: [
          "Multi-Fakultas / Multi-Sekolah Unlimited",
          "Integrasi LMS Webhook & Impor QTI 2.1 XML",
          "Custom Branding & SLA 99.9%",
          "Dukungan Pengawas Khusus",
        ],
      },
    ];

    const created: PricingPlanRow[] = [];
    for (const item of defaults) {
      const res = await fetch("/api/admin/pricing-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      const data = (await res.json()) as { plan?: PricingPlanRow };
      if (res.ok && data.plan) created.push(data.plan);
    }
    if (created.length > 0) {
      setPlans((prev) => {
        const ids = new Set(created.map((c) => c.id));
        return [...created, ...prev.filter((p) => !ids.has(p.id))];
      });
      setBanner({
        type: "ok",
        text: `${created.length} paket harga default berhasil dibuat.`,
      });
    }
  }

  async function handleSaveEdit(id: string) {
    setBanner(null);
    const features = (editDraft.featuresText ?? "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const res = await fetch("/api/admin/pricing-plans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        name: editDraft.name,
        targetLevel: editDraft.target_level,
        billingCycle: editDraft.billing_cycle,
        priceIdr: editDraft.price_idr,
        studentQuota: editDraft.student_quota,
        proctoringIncluded: editDraft.proctoring_included,
        isPopular: editDraft.is_popular,
        sortOrder: editDraft.sort_order,
        features,
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      plan?: PricingPlanRow;
    };
    if (!res.ok || !data.plan) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal memperbarui paket harga.",
      });
      return;
    }
    setPlans((prev) =>
      prev.map((row) => (row.id === id ? data.plan! : row))
    );
    setEditingId(null);
    setBanner({ type: "ok", text: "Paket harga berhasil diperbarui." });
  }

  async function handleToggleActive(plan: PricingPlanRow) {
    const res = await fetch("/api/admin/pricing-plans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: plan.id, isActive: !plan.is_active }),
    });
    const data = (await res.json()) as {
      error?: string;
      plan?: PricingPlanRow;
    };
    if (!res.ok || !data.plan) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal mengubah status paket.",
      });
      return;
    }
    setPlans((prev) =>
      prev.map((row) => (row.id === plan.id ? data.plan! : row))
    );
  }

  async function handleDelete(plan: PricingPlanRow) {
    if (!window.confirm(`Hapus paket "${plan.name}"?`)) return;
    const res = await fetch(
      `/api/admin/pricing-plans?id=${encodeURIComponent(plan.id)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal menghapus paket.",
      });
      return;
    }
    setPlans((prev) => prev.filter((p) => p.id !== plan.id));
    setBanner({ type: "ok", text: `Paket "${plan.name}" telah dihapus.` });
  }

  return (
    <DashboardShell
      roleLabel={getAdminRoleLabel(profile)}
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={getAdminNav(profile)}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Paket Harga Penyelenggaraan Ujian &amp; Proctoring
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Kelola skema tarif ujian dan AI Proctoring untuk sekolah/kampus;
              otomatis tampil di Portal (<code>/</code>) dan formulir Tagihan.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSeedDefaults}
              className="px-3.5 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-bold"
            >
              Isi 3 Paket Default
            </button>
            <Link
              href="/admin/billing"
              className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold"
            >
              Ke Tagihan &amp; Reporting →
            </Link>
          </div>
        </div>

        {tableMissing && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-xs font-semibold">
            Tabel <code>public.pricing_plans</code> belum dibuat di Supabase.
            Jalankan bagian <code>PRICING PLANS</code> pada{" "}
            <code>app/supabase/schema.sql</code> di SQL Editor Supabase Anda.
          </div>
        )}

        {banner && (
          <div
            className={`p-3.5 rounded-xl text-xs font-semibold ${
              banner.type === "ok"
                ? "bg-tertiary-fixed text-on-tertiary-fixed"
                : "bg-error-container text-on-error-container"
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Create Plan Form */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
          <h2 className="font-headline-sm text-primary font-bold">
            Tambah / Perbarui Paket Harga
          </h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Kode Paket (cth: PRO-PROCTOR)"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm font-mono"
              />
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama Paket (cth: Pro AI Proctoring)"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
              <input
                type="text"
                value={targetLevel}
                onChange={(e) => setTargetLevel(e.target.value)}
                placeholder="Jenjang Target"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
              <select
                value={billingCycle}
                onChange={(e) =>
                  setBillingCycle(e.target.value as BillingCycle)
                }
                className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              >
                <option value="Per Sesi Ujian">Per Sesi Ujian</option>
                <option value="Per Bulan">Per Bulan</option>
                <option value="Per Semester">Per Semester</option>
                <option value="Per Tahun">Per Tahun</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Harga (Rp)
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  step={50000}
                  value={priceIdr}
                  onChange={(e) => setPriceIdr(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Kuota Peserta
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  value={studentQuota}
                  onChange={(e) => setStudentQuota(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Urutan Tampil
                </label>
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
              </div>
              <div className="flex flex-col gap-1.5 pt-4">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proctoringIncluded}
                    onChange={(e) => setProctoringIncluded(e.target.checked)}
                    className="w-4 h-4 accent-secondary"
                  />
                  Termasuk AI Proctoring
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPopular}
                    onChange={(e) => setIsPopular(e.target.checked)}
                    className="w-4 h-4 accent-secondary"
                  />
                  Tandai Paket Unggulan
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                Daftar Fitur Paket (1 fitur per baris)
              </label>
              <textarea
                rows={3}
                value={featuresText}
                onChange={(e) => setFeaturesText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "+ Simpan Paket Harga"}
              </button>
            </div>
          </form>
        </section>

        {/* Pricing Plans Grid */}
        <section className="space-y-4">
          <h2 className="font-headline-sm text-primary font-bold">
            Daftar Paket Harga ({plans.length})
          </h2>

          {loading ? (
            <p className="text-sm text-on-surface-variant">
              Memuat daftar paket harga...
            </p>
          ) : plans.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-xl p-6 text-sm text-on-surface-variant border border-outline-variant/20">
              Belum ada paket harga di database. Klik{" "}
              <strong>Isi 3 Paket Default</strong> atau tambahkan paket baru di
              atas.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className={`bg-surface-container-lowest rounded-xl p-5 shadow-sm border-2 flex flex-col justify-between space-y-4 ${
                    plan.is_popular
                      ? "border-secondary"
                      : "border-outline-variant/20"
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-secondary">
                        {plan.code}
                      </span>
                      <div className="flex items-center gap-1">
                        {plan.is_popular && (
                          <span className="px-2 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed text-[10px] font-bold">
                            UNGGULAN
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleActive(plan)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            plan.is_active
                              ? "bg-tertiary-fixed text-on-tertiary-fixed"
                              : "bg-error-container text-on-error-container"
                          }`}
                        >
                          {plan.is_active ? "Aktif" : "Nonaktif"}
                        </button>
                      </div>
                    </div>

                    <div>
                      <h3 className="font-headline-sm text-primary font-bold">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-on-surface-variant">
                        {plan.target_level}
                      </p>
                    </div>
                    <div>
                      <span className="font-headline-lg text-primary font-bold">
                        {formatRupiah(plan.price_idr)}
                      </span>
                      <span className="text-xs text-on-surface-variant">
                        {" "}
                        / {plan.billing_cycle}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      <span className="px-2 py-0.5 rounded bg-surface-container-low text-primary">
                        Kuota {plan.student_quota} peserta
                      </span>
                      <span className="px-2 py-0.5 rounded bg-surface-container-low text-secondary">
                        {plan.proctoring_included
                          ? "AI Proctoring ✓"
                          : "Tanpa Proctoring"}
                      </span>
                    </div>
                    <ul className="space-y-1 text-xs text-on-surface-variant pt-1">
                      {(plan.features ?? []).map((f, i) => (
                        <li key={i}>• {f}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-outline-variant/20">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(plan.id);
                        setEditDraft({
                          ...plan,
                          featuresText: (plan.features ?? []).join("\n"),
                        });
                      }}
                      className="px-3 py-1.5 rounded bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(plan)}
                      className="px-3 py-1.5 rounded bg-error-container text-on-error-container text-xs font-semibold"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Pop-up Edit Paket Harga */}
      <Dialog
        open={Boolean(editingId)}
        onClose={() => setEditingId(null)}
        className="relative z-50"
      >
        <div
          className="fixed inset-0 bg-primary/60 backdrop-blur-sm"
          aria-hidden="true"
        />
        <div className="fixed inset-0 flex items-center justify-center p-4 overflow-y-auto">
          <DialogPanel className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-2xl border border-outline-variant/20 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="font-headline-sm text-primary font-bold">
                Edit Paket Harga ({editDraft.code})
              </DialogTitle>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="text-xs font-semibold text-on-surface-variant hover:text-primary"
              >
                Tutup ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Nama Paket
                </label>
                <input
                  type="text"
                  value={editDraft.name ?? ""}
                  onChange={(e) =>
                    setEditDraft((d) => ({ ...d, name: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Jenjang Target
                  </label>
                  <input
                    type="text"
                    value={editDraft.target_level ?? ""}
                    onChange={(e) =>
                      setEditDraft((d) => ({
                        ...d,
                        target_level: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Siklus Tagih
                  </label>
                  <select
                    value={editDraft.billing_cycle ?? "Per Bulan"}
                    onChange={(e) =>
                      setEditDraft((d) => ({
                        ...d,
                        billing_cycle: e.target.value as BillingCycle,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
                  >
                    <option value="Per Sesi Ujian">Per Sesi Ujian</option>
                    <option value="Per Bulan">Per Bulan</option>
                    <option value="Per Semester">Per Semester</option>
                    <option value="Per Tahun">Per Tahun</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Harga (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={editDraft.price_idr ?? 0}
                    onChange={(e) =>
                      setEditDraft((d) => ({
                        ...d,
                        price_idr: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Kuota Peserta
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={editDraft.student_quota ?? 0}
                    onChange={(e) =>
                      setEditDraft((d) => ({
                        ...d,
                        student_quota: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Urutan Tampil
                  </label>
                  <input
                    type="number"
                    value={editDraft.sort_order ?? 0}
                    onChange={(e) =>
                      setEditDraft((d) => ({
                        ...d,
                        sort_order: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editDraft.proctoring_included)}
                    onChange={(e) =>
                      setEditDraft((d) => ({
                        ...d,
                        proctoring_included: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-secondary"
                  />
                  Termasuk AI Proctoring
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editDraft.is_popular)}
                    onChange={(e) =>
                      setEditDraft((d) => ({
                        ...d,
                        is_popular: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-secondary"
                  />
                  Tandai Paket Unggulan
                </label>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Daftar Fitur (1 fitur per baris)
                </label>
                <textarea
                  rows={4}
                  value={editDraft.featuresText ?? ""}
                  onChange={(e) =>
                    setEditDraft((d) => ({
                      ...d,
                      featuresText: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant/20">
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="px-4 py-2 rounded-lg bg-surface-container text-primary text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => editingId && handleSaveEdit(editingId)}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold"
              >
                Simpan Perubahan
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>
    </DashboardShell>
  );
}
