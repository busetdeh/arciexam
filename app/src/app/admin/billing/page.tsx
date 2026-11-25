"use client";

import { jsPDF } from "jspdf";
import Link from "next/link";
import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";

const ADMIN_NAV: NavItem[] = [
  { label: "Dasbor Admin", href: "/admin", icon: "dashboard" },
  { label: "Sekolah & Institusi", href: "/admin/institutions", icon: "apartment" },
  { label: "Paket Harga", href: "/admin/pricing", icon: "sell" },
  { label: "Tagihan & Reporting", href: "/admin/billing", icon: "receipt_long" },
  { label: "Konten Portal", href: "/admin/portal-content", icon: "web" },
  { label: "Pengaturan & Integrasi", href: "/admin/settings", icon: "settings" },
];

type InvoiceStatus = "Belum Lunas" | "Lunas" | "Jatuh Tempo" | "Dibatalkan";

interface InvoiceRow {
  id: string;
  invoice_number: string;
  institution_id: string | null;
  institution_name: string;
  plan_name: string;
  period_label: string;
  student_quota: number;
  amount_idr: number;
  due_date: string | null;
  status: InvoiceStatus;
  paid_at: string | null;
  notes: string;
  created_at: string;
}

interface InstitutionOption {
  id: string;
  name: string;
}

interface PricingOption {
  id: string;
  name: string;
  price_idr: number;
  student_quota: number;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function AdminBillingPage() {
  const { profile } = useAuthUser(
    "Guntur (Root / Owner)",
    "Superadmin • ARCI EXAM Pusat"
  );

  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([]);
  const [pricingPlans, setPricingPlans] = useState<PricingOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("Semua");

  // Create form state
  const [institutionName, setInstitutionName] = useState("");
  const [institutionId, setInstitutionId] = useState<string>("");
  const [planName, setPlanName] = useState("Pro Sekolah");
  const [periodLabel, setPeriodLabel] = useState("November 2026");
  const [studentQuota, setStudentQuota] = useState(250);
  const [amountIdr, setAmountIdr] = useState(1500000);
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<InvoiceRow>>({});

  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/admin/billing").then((r) => r.json()),
      fetch("/api/admin/institutions")
        .then((r) => r.json())
        .catch(() => ({ institutions: [] })),
      fetch("/api/pricing-plans")
        .then((r) => r.json())
        .catch(() => ({ plans: [] })),
    ])
      .then(
        ([billData, instData, planData]: [
          { invoices?: InvoiceRow[]; tableMissing?: boolean },
          { institutions?: InstitutionOption[] },
          { plans?: PricingOption[] },
        ]) => {
          if (!active) return;
          setTableMissing(Boolean(billData.tableMissing));
          if (Array.isArray(billData.invoices)) setInvoices(billData.invoices);
          if (Array.isArray(instData.institutions)) {
            setInstitutions(instData.institutions);
          }
          if (Array.isArray(planData.plans)) {
            setPricingPlans(planData.plans);
          }
        }
      )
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
    if (!institutionName.trim() || saving) return;
    setBanner(null);
    setSaving(true);

    try {
      const res = await fetch("/api/admin/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionId: institutionId || null,
          institutionName: institutionName.trim(),
          planName: planName.trim(),
          periodLabel: periodLabel.trim(),
          studentQuota,
          amountIdr,
          dueDate: dueDate || undefined,
          notes: notes.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        invoice?: InvoiceRow;
      };
      if (!res.ok || !data.invoice) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal membuat tagihan baru.",
        });
        setSaving(false);
        return;
      }

      setInvoices((prev) => [data.invoice!, ...prev]);
      setInstitutionName("");
      setInstitutionId("");
      setNotes("");
      setBanner({
        type: "ok",
        text: `Invoice ${data.invoice.invoice_number} untuk ${data.invoice.institution_name} berhasil dibuat.`,
      });
    } catch {
      setBanner({ type: "err", text: "Gagal menghubungi server." });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdit(id: string) {
    setBanner(null);
    try {
      const res = await fetch("/api/admin/billing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          planName: editDraft.plan_name,
          periodLabel: editDraft.period_label,
          studentQuota: editDraft.student_quota,
          amountIdr: editDraft.amount_idr,
          dueDate: editDraft.due_date,
          status: editDraft.status,
          notes: editDraft.notes,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        invoice?: InvoiceRow;
      };
      if (!res.ok || !data.invoice) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal memperbarui tagihan.",
        });
        return;
      }
      setInvoices((prev) =>
        prev.map((row) => (row.id === id ? data.invoice! : row))
      );
      setEditingId(null);
      setBanner({ type: "ok", text: "Tagihan berhasil diperbarui." });
    } catch {
      setBanner({ type: "err", text: "Gagal menghubungi server." });
    }
  }

  async function handleMarkPaid(inv: InvoiceRow) {
    const res = await fetch("/api/admin/billing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: inv.id, status: "Lunas" }),
    });
    const data = (await res.json()) as {
      error?: string;
      invoice?: InvoiceRow;
    };
    if (!res.ok || !data.invoice) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal menandai lunas.",
      });
      return;
    }
    setInvoices((prev) =>
      prev.map((row) => (row.id === inv.id ? data.invoice! : row))
    );
  }

  async function handleDelete(inv: InvoiceRow) {
    if (
      !window.confirm(
        `Hapus tagihan ${inv.invoice_number} (${inv.institution_name})?`
      )
    ) {
      return;
    }
    const res = await fetch(
      `/api/admin/billing?id=${encodeURIComponent(inv.id)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal menghapus tagihan.",
      });
      return;
    }
    setInvoices((prev) => prev.filter((r) => r.id !== inv.id));
    setBanner({
      type: "ok",
      text: `Invoice ${inv.invoice_number} telah dihapus.`,
    });
  }

  const filtered = invoices.filter((inv) => {
    const q = query.toLowerCase();
    const matchQ =
      inv.invoice_number.toLowerCase().includes(q) ||
      inv.institution_name.toLowerCase().includes(q) ||
      inv.period_label.toLowerCase().includes(q);
    const matchS = statusFilter === "Semua" || inv.status === statusFilter;
    return matchQ && matchS;
  });

  const paidRevenue = invoices
    .filter((i) => i.status === "Lunas")
    .reduce((sum, i) => sum + Number(i.amount_idr || 0), 0);

  const unpaidTotal = invoices
    .filter((i) => i.status === "Belum Lunas" || i.status === "Jatuh Tempo")
    .reduce((sum, i) => sum + Number(i.amount_idr || 0), 0);

  const totalQuota = invoices
    .filter((i) => i.status !== "Dibatalkan")
    .reduce((sum, i) => sum + Number(i.student_quota || 0), 0);

  function exportXlsx() {
    const rows = filtered.map((inv) => ({
      NoInvoice: inv.invoice_number,
      Sekolah: inv.institution_name,
      Paket: inv.plan_name,
      Periode: inv.period_label,
      KuotaPeserta: inv.student_quota,
      NominalIDR: inv.amount_idr,
      JatuhTempo: inv.due_date ?? "",
      Status: inv.status,
      Catatan: inv.notes,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Tagihan");
    XLSX.writeFile(wb, "laporan-tagihan-arci-exam.xlsx");
  }

  function exportPdf() {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text("Laporan Tagihan & Pendapatan ARCI EXAM", 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Pendapatan Lunas: ${formatRupiah(paidRevenue)} | Piutang: ${formatRupiah(unpaidTotal)}`,
      14,
      26
    );
    let y = 36;
    filtered.slice(0, 30).forEach((inv, idx) => {
      doc.text(
        `${idx + 1}. ${inv.invoice_number} | ${inv.institution_name} | ${formatRupiah(
          inv.amount_idr
        )} | ${inv.status}`,
        14,
        y
      );
      y += 7;
      if (y > 275) {
        doc.addPage();
        y = 20;
      }
    });
    doc.save("laporan-tagihan-arci-exam.pdf");
  }

  return (
    <DashboardShell
      roleLabel="Superadmin / Owner"
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={ADMIN_NAV}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Tagihan Institusi &amp; Reporting Finansial
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Kelola invoice langganan sekolah/kampus, status pembayaran, dan
              ekspor laporan Excel/PDF.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportXlsx}
              className="px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
            >
              Unduh Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={exportPdf}
              className="px-3.5 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-bold"
            >
              Unduh PDF
            </button>
            <Link
              href="/admin"
              className="px-3.5 py-2 rounded-lg bg-surface-container text-primary text-xs font-bold"
            >
              ← Dasbor Admin
            </Link>
          </div>
        </div>

        {tableMissing && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-xs font-semibold">
            Tabel <code>public.invoices</code> belum dibuat di Supabase.
            Jalankan bagian <code>INVOICES</code> pada{" "}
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

        {/* KPI Reporting Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Pendapatan Lunas
            </span>
            <div className="font-headline-md text-on-tertiary-container font-bold mt-1">
              {formatRupiah(paidRevenue)}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Tagihan Belum Lunas
            </span>
            <div className="font-headline-md text-error font-bold mt-1">
              {formatRupiah(unpaidTotal)}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Total Invoice
            </span>
            <div className="font-headline-md text-primary font-bold mt-1">
              {invoices.length}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Kuota Peserta Aktif
            </span>
            <div className="font-headline-md text-secondary font-bold mt-1">
              {totalQuota.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        {/* Create Invoice Form */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
          <h2 className="font-headline-sm text-primary font-bold">
            Buat Tagihan / Invoice Baru
          </h2>
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                Sekolah / Institusi
              </label>
              <input
                required
                type="text"
                list="billing-institutions"
                value={institutionName}
                onChange={(e) => {
                  const val = e.target.value;
                  setInstitutionName(val);
                  const found = institutions.find((i) => i.name === val);
                  setInstitutionId(found?.id ?? "");
                }}
                placeholder="Pilih atau ketik nama sekolah"
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
              <datalist id="billing-institutions">
                {institutions.map((i) => (
                  <option key={i.id} value={i.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                Paket Layanan
              </label>
              <select
                value={planName}
                onChange={(e) => {
                  const chosen = e.target.value;
                  setPlanName(chosen);
                  const matched = pricingPlans.find((p) => p.name === chosen);
                  if (matched) {
                    setAmountIdr(matched.price_idr);
                    setStudentQuota(matched.student_quota);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              >
                {pricingPlans.length > 0 ? (
                  pricingPlans.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="Starter Sekolah">Starter Sekolah</option>
                    <option value="Pro Sekolah">Pro Sekolah</option>
                    <option value="Enterprise Kampus">Enterprise Kampus</option>
                    <option value="Add-on AI Proctoring">Add-on AI Proctoring</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                Periode Tagihan
              </label>
              <input
                type="text"
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                placeholder="cth: November 2026"
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                Kuota Peserta
              </label>
              <input
                type="number"
                min={1}
                value={studentQuota}
                onChange={(e) => setStudentQuota(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                Nominal (Rp)
              </label>
              <input
                required
                type="number"
                min={0}
                step={50000}
                value={amountIdr}
                onChange={(e) => setAmountIdr(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                Jatuh Tempo
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                Catatan (Opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="No. PO / Keterangan"
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full px-4 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "+ Buat Tagihan"}
              </button>
            </div>
          </form>
        </section>

        {/* Invoices Table */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline-sm text-primary font-bold">
              Daftar Tagihan ({filtered.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari no. invoice atau sekolah..."
                className="px-3 py-1.5 rounded-lg bg-surface-container-low text-sm"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-surface-container-low text-sm"
              >
                <option value="Semua">Semua Status</option>
                <option value="Belum Lunas">Belum Lunas</option>
                <option value="Lunas">Lunas</option>
                <option value="Jatuh Tempo">Jatuh Tempo</option>
                <option value="Dibatalkan">Dibatalkan</option>
              </select>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-on-surface-variant py-4">
              Memuat data tagihan...
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-on-surface-variant py-4">
              Belum ada tagihan ditemukan.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/40 text-xs uppercase text-on-surface-variant">
                    <th className="py-3 pr-3">No. Invoice</th>
                    <th className="py-3 pr-3">Sekolah &amp; Paket</th>
                    <th className="py-3 pr-3">Periode &amp; Kuota</th>
                    <th className="py-3 pr-3">Nominal</th>
                    <th className="py-3 pr-3">Status</th>
                    <th className="py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/20">
                  {filtered.map((inv) => {
                    const isEditing = editingId === inv.id;
                    return (
                      <tr key={inv.id}>
                        <td className="py-3 pr-3 font-mono text-xs font-bold text-secondary">
                          {inv.invoice_number}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-primary">
                            {inv.institution_name}
                          </div>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editDraft.plan_name ?? ""}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  plan_name: e.target.value,
                                }))
                              }
                              className="mt-1 px-2 py-1 rounded bg-surface-container-low text-xs"
                            />
                          ) : (
                            <div className="text-xs text-on-surface-variant">
                              {inv.plan_name}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-xs">
                          {isEditing ? (
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={editDraft.period_label ?? ""}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    period_label: e.target.value,
                                  }))
                                }
                                className="px-2 py-1 rounded bg-surface-container-low text-xs w-28"
                              />
                              <input
                                type="number"
                                value={editDraft.student_quota ?? 0}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    student_quota: Number(e.target.value) || 0,
                                  }))
                                }
                                className="px-2 py-1 rounded bg-surface-container-low text-xs w-20"
                              />
                            </div>
                          ) : (
                            <>
                              <div>{inv.period_label || "—"}</div>
                              <div className="text-[11px] text-on-surface-variant">
                                {inv.student_quota} peserta
                                {inv.due_date ? ` • JT ${inv.due_date}` : ""}
                              </div>
                            </>
                          )}
                        </td>
                        <td className="py-3 pr-3 font-mono text-xs font-bold text-primary">
                          {isEditing ? (
                            <input
                              type="number"
                              value={editDraft.amount_idr ?? 0}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  amount_idr: Number(e.target.value) || 0,
                                }))
                              }
                              className="px-2 py-1 rounded bg-surface-container-low text-xs w-28"
                            />
                          ) : (
                            formatRupiah(inv.amount_idr)
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          {isEditing ? (
                            <select
                              value={editDraft.status ?? inv.status}
                              onChange={(e) =>
                                setEditDraft((d) => ({
                                  ...d,
                                  status: e.target.value as InvoiceStatus,
                                }))
                              }
                              className="px-2 py-1 rounded bg-surface-container-low text-xs"
                            >
                              <option value="Belum Lunas">Belum Lunas</option>
                              <option value="Lunas">Lunas</option>
                              <option value="Jatuh Tempo">Jatuh Tempo</option>
                              <option value="Dibatalkan">Dibatalkan</option>
                            </select>
                          ) : (
                            <span
                              className={`px-2.5 py-0.5 rounded text-xs font-bold ${
                                inv.status === "Lunas"
                                  ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                  : inv.status === "Jatuh Tempo" ||
                                    inv.status === "Dibatalkan"
                                  ? "bg-error-container text-on-error-container"
                                  : "bg-secondary-fixed text-on-secondary-fixed"
                              }`}
                            >
                              {inv.status}
                            </span>
                          )}
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEdit(inv.id)}
                                  className="px-2 py-1 rounded bg-primary text-on-primary text-[11px] font-bold"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="px-2 py-1 rounded bg-surface-container text-[11px] font-semibold"
                                >
                                  Batal
                                </button>
                              </>
                            ) : (
                              <>
                                {inv.status !== "Lunas" && (
                                  <button
                                    type="button"
                                    onClick={() => handleMarkPaid(inv)}
                                    className="px-2 py-1 rounded bg-tertiary-fixed text-on-tertiary-fixed text-[11px] font-bold"
                                  >
                                    Tandai Lunas
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(inv.id);
                                    setEditDraft(inv);
                                  }}
                                  className="px-2 py-1 rounded bg-surface-container hover:bg-surface-container-high text-primary text-[11px] font-semibold"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(inv)}
                                  className="px-2 py-1 rounded bg-error-container text-on-error-container hover:opacity-80 text-[11px] font-semibold"
                                >
                                  Hapus
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
