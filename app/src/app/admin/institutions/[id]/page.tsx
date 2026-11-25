"use client";

import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getAdminNav, getAdminRoleLabel } from "@/app/admin/nav";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import { type ParsedCsvUser, parseUsersCsv } from "@/lib/csvUsers";

interface InstitutionDetail {
  id: string;
  name: string;
  level: string;
  npsn: string;
  city: string;
  address: string;
  contact_email: string;
  status: "Aktif" | "Nonaktif";
  created_at: string;
}

interface SchoolUserRow {
  id: string;
  email: string;
  full_name: string;
  role: "mahasiswa" | "dosen" | "proctor" | "admin";
  institution: string;
  can_manage_students: boolean;
  status: "Aktif" | "Nonaktif";
  initial_password?: string | null;
}

interface SchoolInvoiceRow {
  id: string;
  invoice_number: string;
  plan_name: string;
  period_label: string;
  amount_idr: number;
  status: string;
}

const ROLE_LABEL: Record<string, string> = {
  mahasiswa: "Siswa / Mahasiswa",
  dosen: "Guru / Dosen",
  proctor: "Pengawas",
  admin: "Operator / Admin",
};

function splitSchoolAndClass(raw: string): { school: string; className: string } {
  const match = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    return { school: match[1].trim(), className: match[2].trim() };
  }
  return { school: raw.trim() || "—", className: "—" };
}

export default function InstitutionDetailPage() {
  const params = useParams<{ id: string }>();
  const institutionId = params?.id ?? "";
  const { profile } = useAuthUser(
    "Guntur (Root / Owner)",
    "Superadmin • ARCI EXAM Pusat"
  );

  const [institution, setInstitution] = useState<InstitutionDetail | null>(null);
  const [users, setUsers] = useState<SchoolUserRow[]>([]);
  const [invoices, setInvoices] = useState<SchoolInvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState("Semua");
  const [classFilter, setClassFilter] = useState("Semua");
  const [showPasswords, setShowPasswords] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkClass, setBulkClass] = useState("Lulus");
  const [bulkStatus, setBulkStatus] = useState<"Tetap" | "Aktif" | "Nonaktif">(
    "Nonaktif"
  );
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Quick add member for this school
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("Password123!");
  const [newRole, setNewRole] = useState<
    "Siswa / Mahasiswa" | "Guru / Dosen" | "Pengawas" | "Admin Institusi"
  >("Siswa / Mahasiswa");
  const [adding, setAdding] = useState(false);
  const [csvPreview, setCsvPreview] = useState<ParsedCsvUser[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);
  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!institutionId) return;
    let active = true;
    fetch(`/api/admin/institutions?id=${encodeURIComponent(institutionId)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          error?: string;
          institution?: InstitutionDetail;
          users?: SchoolUserRow[];
          invoices?: SchoolInvoiceRow[];
        };
        if (!active) return;
        if (!res.ok || !data.institution) {
          setErrorMsg(data.error ?? "Sekolah tidak ditemukan.");
          return;
        }
        setInstitution(data.institution);
        setUsers(Array.isArray(data.users) ? data.users : []);
        setInvoices(Array.isArray(data.invoices) ? data.invoices : []);
      })
      .catch(() => {
        if (active) setErrorMsg("Gagal memuat detail sekolah.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [institutionId]);

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!institution || !newName.trim() || !newEmail.trim() || adding) return;
    setBanner(null);
    setAdding(true);

    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          role: newRole,
          unit: institution.name,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: { id: string; name: string; email: string; initial_password?: string };
      };
      if (!res.ok || !data.user) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal menambahkan anggota sekolah.",
        });
        return;
      }

      const dbRoleMap: Record<typeof newRole, SchoolUserRow["role"]> = {
        "Siswa / Mahasiswa": "mahasiswa",
        "Guru / Dosen": "dosen",
        Pengawas: "proctor",
        "Admin Institusi": "admin",
      };

      setUsers((prev) => [
        {
          id: data.user!.id,
          email: data.user!.email,
          full_name: data.user!.name,
          role: dbRoleMap[newRole],
          institution: institution.name,
          can_manage_students: dbRoleMap[newRole] === "admin",
          status: "Aktif",
          initial_password: data.user!.initial_password ?? newPassword,
        },
        ...prev,
      ]);
      setNewName("");
      setNewEmail("");
      setBanner({
        type: "ok",
        text: `${data.user.name} berhasil ditambahkan ke ${institution.name}.`,
      });
    } catch {
      setBanner({ type: "err", text: "Gagal menghubungi server." });
    } finally {
      setAdding(false);
    }
  }

  async function handleToggleUserStatus(u: SchoolUserRow) {
    const nextStatus = u.status === "Aktif" ? "Nonaktif" : "Aktif";
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update",
        id: u.id,
        status: nextStatus,
      }),
    });
    if (!res.ok) {
      setBanner({ type: "err", text: "Gagal memperbarui status pengguna." });
      return;
    }
    setUsers((prev) =>
      prev.map((row) =>
        row.id === u.id ? { ...row, status: nextStatus } : row
      )
    );
  }

  async function handleDeleteUser(u: SchoolUserRow) {
    if (!window.confirm(`Hapus permanen akun ${u.full_name} (${u.email})?`)) {
      return;
    }
    const res = await fetch(
      `/api/admin/users?id=${encodeURIComponent(u.id)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBanner({
        type: "err",
        text: data.error ?? "Gagal menghapus pengguna.",
      });
      return;
    }
    setUsers((prev) => prev.filter((row) => row.id !== u.id));
    setBanner({ type: "ok", text: `Akun ${u.full_name} telah dihapus.` });
  }

  function downloadSchoolCsvTemplate() {
    if (!institution) return;
    const csv =
      "nama,email,peran,sekolah,kelas,sandi\n" +
      `Andi Siswa,andi.siswa@sch.id,Siswa,"${institution.name}",VII-A,Password123!\n` +
      `Budi Guru,budi.guru@sch.id,Guru,"${institution.name}",-,Password123!\n` +
      `Siti Operator,siti.op@sch.id,Operator,"${institution.name}",-,Password123!\n`;
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `template-anggota-${institution.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    if (!institution) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseUsersCsv(String(reader.result ?? "")).map((row) => ({
        ...row,
        unit: row.className
          ? `${institution.name} (${row.className})`
          : institution.name,
      }));
      setCsvPreview(parsed);
      setBanner(
        parsed.length > 0
          ? {
              type: "ok",
              text: `${parsed.length} baris terbaca untuk ${institution.name}. Klik "Impor ke Sekolah Ini" untuk memproses.`,
            }
          : {
              type: "err",
              text: "Tidak ada baris pengguna valid di file CSV.",
            }
      );
    };
    reader.readAsText(file);
  }

  async function handleImportSchoolCsv() {
    if (!institution || csvPreview.length === 0 || importingCsv) return;
    setImportingCsv(true);
    setBanner(null);

    try {
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ users: csvPreview }),
      });
      const data = (await res.json()) as {
        error?: string;
        createdUsers?: Array<{
          id: string;
          name: string;
          email: string;
          role: string;
          unit: string;
          canManageStudents?: boolean;
          initial_password?: string;
        }>;
        createdCount?: number;
        errorCount?: number;
        errors?: Array<{ email: string; error: string }>;
      };
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal mengimpor CSV anggota sekolah.",
        });
        return;
      }

      const roleToDb: Record<string, SchoolUserRow["role"]> = {
        "Siswa / Mahasiswa": "mahasiswa",
        "Guru / Dosen": "dosen",
        Pengawas: "proctor",
        "Admin Institusi": "admin",
      };

      if (Array.isArray(data.createdUsers) && data.createdUsers.length > 0) {
        const mapped: SchoolUserRow[] = data.createdUsers.map((u) => ({
          id: u.id,
          email: u.email,
          full_name: u.name,
          role: roleToDb[u.role] ?? "mahasiswa",
          institution: u.unit || institution.name,
          can_manage_students: Boolean(u.canManageStudents),
          status: "Aktif",
          initial_password: u.initial_password ?? null,
        }));
        setUsers((prev) => [...mapped, ...prev]);
      }

      setCsvPreview([]);
      setBanner({
        type: data.errorCount ? "err" : "ok",
        text: `Impor CSV selesai: ${data.createdCount ?? 0} berhasil ditambahkan ke ${institution.name}${
          data.errorCount
            ? `, ${data.errorCount} gagal (${data.errors?.[0]?.email}: ${data.errors?.[0]?.error})`
            : "."
        }`,
      });
    } catch {
      setBanner({
        type: "err",
        text: "Gagal menghubungi server saat impor CSV.",
      });
    } finally {
      setImportingCsv(false);
    }
  }

  const availableClasses = Array.from(
    new Set(
      users
        .map((u) => splitSchoolAndClass(u.institution).className)
        .filter((c) => c !== "—")
    )
  ).sort();

  const filteredUsers = users.filter((u) => {
    const matchRole = roleFilter === "Semua" || u.role === roleFilter;
    const { className } = splitSchoolAndClass(u.institution);
    const matchClass = classFilter === "Semua" || className === classFilter;
    return matchRole && matchClass;
  });

  const allVisibleSelected =
    filteredUsers.length > 0 &&
    filteredUsers.every((u) => selectedIds.includes(u.id));

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredUsers.map((u) => u.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([
        ...selectedIds,
        ...filteredUsers.map((u) => u.id),
      ]);
      setSelectedIds(Array.from(merged));
    }
  }

  async function handleBulkDelete() {
    if (selectedIds.length === 0 || bulkProcessing) return;
    if (
      !window.confirm(
        `Hapus permanen ${selectedIds.length} akun terpilih dari ${institution?.name ?? "sekolah ini"}?`
      )
    ) {
      return;
    }
    setBulkProcessing(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const data = (await res.json()) as {
        error?: string;
        deletedCount?: number;
        failedIds?: string[];
      };
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal menghapus akun terpilih.",
        });
        return;
      }
      const failedSet = new Set(data.failedIds ?? []);
      const removedSet = new Set(
        selectedIds.filter((id) => !failedSet.has(id))
      );
      setUsers((prev) => prev.filter((u) => !removedSet.has(u.id)));
      setSelectedIds([]);
      setBanner({
        type: "ok",
        text: `${data.deletedCount ?? removedSet.size} akun berhasil dihapus secara massal.`,
      });
    } catch {
      setBanner({
        type: "err",
        text: "Gagal menghubungi server saat hapus massal.",
      });
    } finally {
      setBulkProcessing(false);
    }
  }

  async function handleBulkEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!institution || selectedIds.length === 0 || bulkProcessing) return;
    setBulkProcessing(true);
    setBanner(null);
    try {
      const payload: Record<string, unknown> = {
        action: "bulk-update",
        ids: selectedIds,
      };
      if (bulkClass.trim()) {
        payload.className = bulkClass.trim();
        payload.schoolName = institution.name;
      }
      if (bulkStatus !== "Tetap") {
        payload.status = bulkStatus;
      }

      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        updatedCount?: number;
        patch?: { institution?: string; status?: "Aktif" | "Nonaktif" };
      };
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error ?? "Gagal memperbarui data secara massal.",
        });
        return;
      }

      const selectedSet = new Set(selectedIds);
      setUsers((prev) =>
        prev.map((u) =>
          selectedSet.has(u.id)
            ? {
                ...u,
                ...(data.patch?.institution
                  ? { institution: data.patch.institution }
                  : {}),
                ...(data.patch?.status ? { status: data.patch.status } : {}),
              }
            : u
        )
      );
      setBulkModalOpen(false);
      setSelectedIds([]);
      setBanner({
        type: "ok",
        text: `${data.updatedCount ?? selectedSet.size} anggota berhasil diperbarui secara massal.`,
      });
    } catch {
      setBanner({
        type: "err",
        text: "Gagal menghubungi server saat edit massal.",
      });
    } finally {
      setBulkProcessing(false);
    }
  }

  const studentCount = users.filter((u) => u.role === "mahasiswa").length;
  const teacherCount = users.filter((u) => u.role === "dosen").length;
  const operatorCount = users.filter((u) => u.role === "admin").length;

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
            <Link
              href="/admin/institutions"
              className="text-xs font-semibold text-secondary hover:underline"
            >
              ← Kembali ke Daftar Sekolah &amp; Institusi
            </Link>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold mt-1">
              {institution ? institution.name : "Detail Sekolah"}
            </h1>
            {institution && (
              <p className="font-body-sm text-on-surface-variant">
                {institution.level}
                {institution.npsn ? ` • NPSN/Kode: ${institution.npsn}` : ""}
                {institution.city ? ` • ${institution.city}` : ""}
                {institution.contact_email
                  ? ` • ${institution.contact_email}`
                  : ""}
              </p>
            )}
          </div>
          {institution && (
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold ${
                institution.status === "Aktif"
                  ? "bg-tertiary-fixed text-on-tertiary-fixed"
                  : "bg-error-container text-on-error-container"
              }`}
            >
              Status: {institution.status}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-sm text-on-surface-variant">
            Memuat detail sekolah...
          </div>
        ) : errorMsg || !institution ? (
          <div className="p-6 rounded-xl bg-error-container text-on-error-container text-sm font-semibold">
            {errorMsg ?? "Sekolah tidak ditemukan."}
          </div>
        ) : (
          <>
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

            {/* KPI */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
                <span className="text-xs text-on-surface-variant">
                  Siswa / Mahasiswa
                </span>
                <div className="font-headline-lg text-primary font-bold mt-1">
                  {studentCount}
                </div>
              </div>
              <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
                <span className="text-xs text-on-surface-variant">
                  Guru / Dosen
                </span>
                <div className="font-headline-lg text-secondary font-bold mt-1">
                  {teacherCount}
                </div>
              </div>
              <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
                <span className="text-xs text-on-surface-variant">
                  Operator / Admin
                </span>
                <div className="font-headline-lg text-on-tertiary-container font-bold mt-1">
                  {operatorCount}
                </div>
              </div>
              <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
                <span className="text-xs text-on-surface-variant">
                  Total Tagihan
                </span>
                <div className="font-headline-lg text-primary font-bold mt-1">
                  {invoices.length}
                </div>
              </div>
            </div>

            {institution.address && (
              <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm border border-outline-variant/20 text-xs text-on-surface-variant">
                <strong className="text-primary">Alamat:</strong>{" "}
                {institution.address}
              </div>
            )}

            {/* Riwayat Tagihan Sekolah */}
            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline-sm text-primary font-bold">
                  Riwayat Tagihan
                </h2>
                <Link
                  href="/admin/billing"
                  className="text-xs font-semibold text-secondary hover:underline"
                >
                  Kelola →
                </Link>
              </div>
              {invoices.length === 0 ? (
                <p className="text-xs text-on-surface-variant">
                  Belum ada invoice untuk sekolah ini.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3 rounded-lg bg-surface-container-low text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-bold text-primary">
                        <span className="font-mono">{inv.invoice_number}</span>
                        <span>{inv.status}</span>
                      </div>
                      <div className="text-on-surface-variant">
                        {inv.plan_name} • {inv.period_label}
                      </div>
                      <div className="font-mono font-bold text-secondary">
                        {new Intl.NumberFormat("id-ID", {
                          style: "currency",
                          currency: "IDR",
                          maximumFractionDigits: 0,
                        }).format(inv.amount_idr)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Add Member to This School */}
            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-3">
              <h2 className="font-headline-sm text-primary font-bold">
                Tambah Siswa / Guru / Operator untuk {institution.name}
              </h2>
              <form
                onSubmit={handleAddMember}
                className="grid grid-cols-1 sm:grid-cols-5 gap-3"
              >
                <input
                  required
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nama Lengkap"
                  className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
                <input
                  required
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email"
                  className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
                <input
                  required
                  minLength={6}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Sandi Awal (min 6)"
                  className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
                <select
                  value={newRole}
                  onChange={(e) =>
                    setNewRole(e.target.value as typeof newRole)
                  }
                  className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                >
                  <option value="Siswa / Mahasiswa">Siswa / Mahasiswa</option>
                  <option value="Guru / Dosen">Guru / Dosen</option>
                  <option value="Pengawas">Pengawas (Proctor)</option>
                  <option value="Admin Institusi">Operator / Admin</option>
                </select>
                <button
                  type="submit"
                  disabled={adding}
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-50"
                >
                  {adding ? "Menyimpan..." : "+ Tambah ke Sekolah"}
                </button>
              </form>

              <div className="pt-3 border-t border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-on-surface-variant">
                  <strong>Impor Massal CSV untuk {institution.name}</strong> — kolom:{" "}
                  <code>nama,email,peran,sekolah,sandi</code>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={downloadSchoolCsvTemplate}
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold"
                  >
                    Unduh Template CSV
                  </button>
                  <label className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold cursor-pointer">
                    Pilih File CSV
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleCsvFile}
                      className="hidden"
                    />
                  </label>
                  {csvPreview.length > 0 && (
                    <button
                      type="button"
                      disabled={importingCsv}
                      onClick={handleImportSchoolCsv}
                      className="px-4 py-1.5 rounded-lg bg-secondary text-on-secondary text-xs font-bold disabled:opacity-50"
                    >
                      {importingCsv
                        ? "Mengimpor..."
                        : `Impor ${csvPreview.length} ke Sekolah Ini`}
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Users */}
            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-headline-sm text-primary font-bold">
                    Daftar Anggota Sekolah ({filteredUsers.length})
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPasswords((prev) => !prev)}
                      className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container text-primary text-xs font-semibold flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-sm">
                        {showPasswords ? "visibility_off" : "visibility"}
                      </span>
                      {showPasswords ? "Sembunyikan Sandi" : "Tampilkan Sandi"}
                    </button>
                    <select
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-lg bg-surface-container-low text-xs font-semibold"
                    >
                      <option value="Semua">Semua Kelas</option>
                      {availableClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          Kelas {cls}
                        </option>
                      ))}
                    </select>
                    <select
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-lg bg-surface-container-low text-xs font-semibold"
                    >
                      <option value="Semua">Semua Peran</option>
                      <option value="mahasiswa">Siswa / Mahasiswa</option>
                      <option value="dosen">Guru / Dosen</option>
                      <option value="proctor">Pengawas</option>
                      <option value="admin">Operator / Admin</option>
                    </select>
                  </div>
                </div>

                {selectedIds.length > 0 && (
                  <div className="p-3 rounded-xl bg-surface-container-low border border-secondary/30 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-primary">
                      {selectedIds.length} anggota terpilih
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setBulkClass("Lulus");
                          setBulkStatus("Nonaktif");
                          setBulkModalOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-secondary text-on-secondary text-xs font-bold"
                      >
                        Edit Massal / Tandai Lulus
                      </button>
                      <button
                        type="button"
                        disabled={bulkProcessing}
                        onClick={handleBulkDelete}
                        className="px-3 py-1.5 rounded-lg bg-error-container text-on-error-container text-xs font-bold disabled:opacity-50"
                      >
                        Hapus Massal ({selectedIds.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-container text-xs font-semibold"
                      >
                        Batal Pilih
                      </button>
                    </div>
                  </div>
                )}

                {filteredUsers.length === 0 ? (
                  <p className="text-sm text-on-surface-variant py-4">
                    Belum ada pengguna terdaftar pada sekolah ini.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-outline-variant/40 text-xs uppercase text-on-surface-variant">
                          <th className="py-3 pr-2 w-8">
                            <input
                              type="checkbox"
                              aria-label="Pilih semua anggota tampil"
                              checked={allVisibleSelected}
                              onChange={toggleSelectAllVisible}
                              className="w-4 h-4 accent-secondary"
                            />
                          </th>
                          <th className="py-3 pr-3">Nama</th>
                          <th className="py-3 pr-3">Email</th>
                          <th className="py-3 pr-3">Kata Sandi</th>
                          <th className="py-3 pr-3">Peran</th>
                          <th className="py-3 pr-3">Sekolah</th>
                          <th className="py-3 pr-3">Kelas</th>
                          <th className="py-3 pr-3">Status</th>
                          <th className="py-3">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant/20">
                        {filteredUsers.map((u) => {
                          const { school, className } = splitSchoolAndClass(
                            u.institution
                          );
                          return (
                            <tr key={u.id}>
                              <td className="py-3 pr-2">
                                <input
                                  type="checkbox"
                                  aria-label={`Pilih ${u.full_name}`}
                                  checked={selectedIds.includes(u.id)}
                                  onChange={() => toggleSelect(u.id)}
                                  className="w-4 h-4 accent-secondary"
                                />
                              </td>
                              <td className="py-3 pr-3 font-semibold text-primary">
                                {u.full_name}
                              </td>
                              <td className="py-3 pr-3 text-xs text-on-surface-variant">
                                {u.email}
                              </td>
                              <td className="py-3 pr-3 text-xs font-mono">
                                {u.initial_password ? (
                                  <span className="px-2 py-0.5 rounded bg-surface-container-low text-primary font-semibold">
                                    {showPasswords
                                      ? u.initial_password
                                      : "••••••••"}
                                  </span>
                                ) : (
                                  <span className="text-on-surface-variant italic">
                                    Terenkripsi
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-3 text-xs">
                                {ROLE_LABEL[u.role] ?? u.role}
                              </td>
                              <td className="py-3 pr-3 text-xs text-on-surface-variant">
                                {school}
                              </td>
                              <td className="py-3 pr-3 text-xs">
                                {className !== "—" ? (
                                  <span className="px-2 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed font-semibold">
                                    {className}
                                  </span>
                                ) : (
                                  <span className="text-on-surface-variant">—</span>
                                )}
                              </td>
                            <td className="py-3 pr-3">
                              <button
                                type="button"
                                onClick={() => handleToggleUserStatus(u)}
                                className={`px-2.5 py-0.5 rounded text-xs font-bold ${
                                  u.status === "Aktif"
                                    ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                    : "bg-error-container text-on-error-container"
                                }`}
                              >
                                {u.status}
                              </button>
                            </td>
                            <td className="py-3">
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                className="px-2 py-1 rounded bg-error-container text-on-error-container text-[11px] font-semibold"
                              >
                                Hapus
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
          </>
        )}
      </div>

      {/* Pop-up Modal Edit Massal (Kenaikan Kelas / Kelulusan) */}
      <Dialog
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        className="relative z-50"
      >
        <div
          className="fixed inset-0 bg-primary/60 backdrop-blur-sm"
          aria-hidden="true"
        />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-2xl border border-outline-variant/20 space-y-4">
            <div className="flex items-center justify-between">
              <DialogTitle className="font-headline-sm text-primary font-bold">
                Edit Massal ({selectedIds.length} Anggota)
              </DialogTitle>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="text-xs font-semibold text-on-surface-variant"
              >
                Tutup ✕
              </button>
            </div>
            <form onSubmit={handleBulkEditSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Ubah Kelas / Keterangan (kosongkan jika tidak diubah)
                </label>
                <input
                  type="text"
                  value={bulkClass}
                  onChange={(e) => setBulkClass(e.target.value)}
                  placeholder="cth: Lulus 2026, VIII-A, IX-B"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {["Lulus 2026", "VIII-A", "IX-A"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBulkClass(preset)}
                      className="px-2 py-0.5 rounded bg-surface-container text-[11px] font-semibold text-primary"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Ubah Status Akun
                </label>
                <select
                  value={bulkStatus}
                  onChange={(e) =>
                    setBulkStatus(
                      e.target.value as "Tetap" | "Aktif" | "Nonaktif"
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                >
                  <option value="Tetap">Tidak Diubah</option>
                  <option value="Nonaktif">Nonaktif (Lulus / Alumni)</option>
                  <option value="Aktif">Aktif</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant/20">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={bulkProcessing}
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-50"
                >
                  {bulkProcessing ? "Menyimpan..." : "Terapkan ke Terpilih"}
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>
    </DashboardShell>
  );
}
