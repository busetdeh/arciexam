"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ADMIN_NAV } from "@/app/admin/nav";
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
        user?: { id: string; name: string; email: string };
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

  const filteredUsers =
    roleFilter === "Semua"
      ? users
      : users.filter((u) => u.role === roleFilter);

  const studentCount = users.filter((u) => u.role === "mahasiswa").length;
  const teacherCount = users.filter((u) => u.role === "dosen").length;
  const operatorCount = users.filter((u) => u.role === "admin").length;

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

            {/* Users & Invoices */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-8 bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-headline-sm text-primary font-bold">
                    Daftar Anggota Sekolah ({filteredUsers.length})
                  </h2>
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

                {filteredUsers.length === 0 ? (
                  <p className="text-sm text-on-surface-variant py-4">
                    Belum ada pengguna terdaftar pada sekolah ini.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-outline-variant/40 text-xs uppercase text-on-surface-variant">
                          <th className="py-3 pr-3">Nama</th>
                          <th className="py-3 pr-3">Email</th>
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
                              <td className="py-3 pr-3 font-semibold text-primary">
                                {u.full_name}
                              </td>
                              <td className="py-3 pr-3 text-xs text-on-surface-variant">
                                {u.email}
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

              <aside className="lg:col-span-4 bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-3">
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
                  <div className="space-y-2">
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
              </aside>
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
