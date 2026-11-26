"use client";

import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getAdminNav, getAdminRoleLabel, isRootOwner } from "@/app/admin/nav";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import {
  matchAttemptToSchool,
  matchExamToSchool,
  matchUserToSchool,
} from "@/lib/schoolFilter";
import {
  type ParsedCsvUser,
  parseUsersCsv,
  SAMPLE_USERS_CSV,
} from "@/lib/csvUsers";
import { formatUnitWithClass, parseUnitAndClass } from "@/lib/userClass";
import {
  fetchAttemptsFromSupabase,
  fetchExamsFromSupabase,
  fetchManagedUsersFromSupabase,
  fetchProctorLogsFromSupabase,
  updateManagedUserInSupabase,
} from "@/lib/supabase/dbSync";
import { type ManagedUser, useExamStore } from "@/store/examStore";

export default function AdminDashboardPage() {
  const {
    users,
    exams,
    attempts,
    proctorLogs,
    updateUserRole,
    toggleUserStatus,
    toggleStudentMgmtPermission,
    setUsers,
    setExams,
    setAttempts,
    setProctorLogs,
  } = useExamStore();

  useEffect(() => {
    fetchManagedUsersFromSupabase().then((rows) => {
      if (rows && rows.length > 0) setUsers(rows);
    });
    fetchExamsFromSupabase().then((rows) => {
      if (rows && rows.length > 0) setExams(rows);
    });
    fetchAttemptsFromSupabase().then((rows) => {
      if (rows) setAttempts(rows);
    });
    fetchProctorLogsFromSupabase().then((logs) => {
      if (logs && logs.length > 0) setProctorLogs(logs);
    });
  }, [setUsers, setExams, setAttempts, setProctorLogs]);
  const { profile } = useAuthUser(
    "Budi Santoso, M.T.",
    "Superadmin • SMP/SMU/SMK & PT"
  );
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("Semua");

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("Password123!");
  const [newRole, setNewRole] =
    useState<ManagedUser["role"]>("Siswa / Mahasiswa");
  const [newUnit, setNewUnit] = useState("SMAN 1 Jakarta");
  const [newClassName, setNewClassName] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);
  const [serviceRoleReady, setServiceRoleReady] = useState<boolean | null>(null);
  const [institutionNames, setInstitutionNames] = useState<string[]>([]);
  const [csvPreview, setCsvPreview] = useState<ParsedCsvUser[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    unit: string;
    className: string;
    role: ManagedUser["role"];
    status: ManagedUser["status"];
    canManageStudents: boolean;
  }>({
    name: "",
    unit: "",
    className: "",
    role: "Siswa / Mahasiswa",
    status: "Aktif",
    canManageStudents: false,
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [actionMsg, setActionMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: { serviceRoleConfigured?: boolean }) =>
        setServiceRoleReady(Boolean(d.serviceRoleConfigured))
      )
      .catch(() => setServiceRoleReady(null));
    fetch("/api/admin/institutions")
      .then((r) => r.json())
      .then((d: { institutions?: Array<{ name: string }> }) => {
        if (Array.isArray(d.institutions)) {
          setInstitutionNames(d.institutions.map((i) => i.name));
        }
      })
      .catch(() => {});
  }, []);

  const filteredUsers = users.filter((u) => {
    const matchSchool = matchUserToSchool(
      u,
      isRootOwner(profile) ? null : profile.institution
    );
    const { unit: schoolUnit, className: userClass } = parseUnitAndClass(
      u.unit,
      u.className
    );
    const q = query.toLowerCase();
    const matchQ =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      schoolUnit.toLowerCase().includes(q) ||
      userClass.toLowerCase().includes(q);
    const matchR = roleFilter === "Semua" || u.role === roleFilter;
    return matchSchool && matchQ && matchR;
  });

  const schoolExams = exams.filter((e) =>
    matchExamToSchool(e, isRootOwner(profile) ? null : profile.institution)
  );

  const schoolAttempts = attempts.filter((a) =>
    matchAttemptToSchool(
      a,
      isRootOwner(profile) ? null : profile.institution,
      filteredUsers
    )
  );

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || creatingUser) return;
    setActionMsg(null);
    setCreatingUser(true);

    const finalUnit = formatUnitWithClass(newUnit, newClassName);

    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          role: newRole,
          unit: finalUnit,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: ManagedUser;
      };
      if (!res.ok || !data.user) {
        setActionMsg({
          type: "err",
          text: data.error ?? "Gagal membuat pengguna di Supabase.",
        });
        setCreatingUser(false);
        return;
      }

      const createdUser: ManagedUser = {
        ...data.user,
        unit: finalUnit,
        className: newClassName.trim() || undefined,
      };

      setUsers([createdUser, ...users]);
      setNewName("");
      setNewEmail("");
      setNewClassName("");
      setActionMsg({
        type: "ok",
        text: `Pengguna ${data.user.name} berhasil dibuat di Supabase Auth & Profiles.`,
      });
    } catch {
      setActionMsg({
        type: "err",
        text: "Gagal menghubungi server untuk membuat pengguna.",
      });
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: ManagedUser["role"]) {
    setActionMsg(null);
    const ok = await updateManagedUserInSupabase(userId, { role: nextRole });
    if (!ok) {
      setActionMsg({
        type: "err",
        text: "Gagal memperbarui peran pengguna di database (periksa izin/koneksi).",
      });
      return;
    }
    updateUserRole(userId, nextRole);
    setActionMsg({ type: "ok", text: "Peran pengguna diperbarui di database." });
  }

  async function handleToggleBackup(u: ManagedUser) {
    setActionMsg(null);
    const ok = await updateManagedUserInSupabase(u.id, {
      canManageStudents: !u.canManageStudents,
    });
    if (!ok) {
      setActionMsg({
        type: "err",
        text: "Gagal memperbarui izin Guru Backup di database.",
      });
      return;
    }
    toggleStudentMgmtPermission(u.id);
  }

  async function handleToggleStatus(u: ManagedUser) {
    setActionMsg(null);
    const nextStatus = u.status === "Aktif" ? "Nonaktif" : "Aktif";
    const ok = await updateManagedUserInSupabase(u.id, { status: nextStatus });
    if (!ok) {
      setActionMsg({
        type: "err",
        text: "Gagal memperbarui status pengguna di database.",
      });
      return;
    }
    toggleUserStatus(u.id);
  }

  async function handleResetPassword(u: ManagedUser) {
    setActionMsg(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset-password", email: u.email }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setActionMsg({
          type: "err",
          text: data.error ?? "Gagal mengirim email reset sandi.",
        });
        return;
      }
      setActionMsg({
        type: "ok",
        text: data.message ?? `Email reset sandi dikirim ke ${u.email}.`,
      });
    } catch {
      setActionMsg({
        type: "err",
        text: "Gagal menghubungi server untuk reset sandi.",
      });
    }
  }

  async function handleDeleteUser(u: ManagedUser) {
    if (!window.confirm(`Hapus permanen akun ${u.name} (${u.email})?`)) return;
    setActionMsg(null);
    try {
      const res = await fetch(
        `/api/admin/users?id=${encodeURIComponent(u.id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionMsg({
          type: "err",
          text: data.error ?? "Gagal menghapus pengguna.",
        });
        return;
      }
      setUsers(users.filter((row) => row.id !== u.id));
      setActionMsg({
        type: "ok",
        text: `Pengguna ${u.name} dihapus dari Supabase Auth & Profiles.`,
      });
    } catch {
      setActionMsg({
        type: "err",
        text: "Gagal menghubungi server saat menghapus pengguna.",
      });
    }
  }

  function downloadCsvTemplate() {
    const blob = new Blob(["\uFEFF" + SAMPLE_USERS_CSV], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "template-impor-pengguna-arci.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseUsersCsv(String(reader.result ?? ""));
      setCsvPreview(parsed);
      setActionMsg(
        parsed.length > 0
          ? {
              type: "ok",
              text: `${parsed.length} baris pengguna terbaca dari CSV. Klik "Impor ke Supabase" untuk memproses.`,
            }
          : {
              type: "err",
              text: "Tidak ada baris pengguna valid di file CSV.",
            }
      );
    };
    reader.readAsText(file);
  }

  async function handleImportCsv() {
    if (csvPreview.length === 0 || importingCsv) return;
    setImportingCsv(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ users: csvPreview }),
      });
      const data = (await res.json()) as {
        error?: string;
        createdUsers?: ManagedUser[];
        createdCount?: number;
        errorCount?: number;
        errors?: Array<{ email: string; error: string }>;
      };
      if (!res.ok) {
        setActionMsg({
          type: "err",
          text: data.error ?? "Gagal mengimpor pengguna dari CSV.",
        });
        return;
      }
      if (Array.isArray(data.createdUsers) && data.createdUsers.length > 0) {
        setUsers([...data.createdUsers, ...users]);
      }
      setCsvPreview([]);
      setActionMsg({
        type: data.errorCount ? "err" : "ok",
        text: `Impor CSV selesai: ${data.createdCount ?? 0} berhasil dibuat${
          data.errorCount
            ? `, ${data.errorCount} gagal (${data.errors?.[0]?.email}: ${data.errors?.[0]?.error})`
            : "."
        }`,
      });
    } catch {
      setActionMsg({
        type: "err",
        text: "Gagal menghubungi server saat impor CSV.",
      });
    } finally {
      setImportingCsv(false);
    }
  }

  async function handleSaveUserEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser || savingEdit) return;
    setSavingEdit(true);
    setActionMsg(null);
    const finalUnit = formatUnitWithClass(editForm.unit, editForm.className);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          id: editingUser.id,
          name: editForm.name,
          unit: finalUnit,
          role: editForm.role,
          status: editForm.status,
          canManageStudents: editForm.canManageStudents,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionMsg({
          type: "err",
          text: data.error ?? "Gagal memperbarui profil pengguna.",
        });
        return;
      }
      setUsers(
        users.map((row) =>
          row.id === editingUser.id
            ? {
                ...row,
                name: editForm.name,
                unit: finalUnit,
                className: editForm.className.trim() || undefined,
                role: editForm.role,
                status: editForm.status,
                canManageStudents: editForm.canManageStudents,
              }
            : row
        )
      );
      setEditingUser(null);
      setActionMsg({
        type: "ok",
        text: `Data ${editForm.name} berhasil diperbarui di Supabase.`,
      });
    } catch {
      setActionMsg({
        type: "err",
        text: "Gagal menghubungi server saat menyimpan perubahan.",
      });
    } finally {
      setSavingEdit(false);
    }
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
              Pusat Kendali Admin — {profile.fullName}
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Kelola pengguna lintas jenjang, ubah peran, dan pantau audit log
              sistem.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/institutions"
              className="px-4 py-2.5 rounded-lg bg-secondary text-on-secondary font-label-lg text-xs font-bold"
            >
              Kelola Sekolah &amp; Admin
            </Link>
            <Link
              href="/admin/settings"
              className="px-4 py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-xs font-bold"
            >
              Pengaturan &amp; Integrasi →
            </Link>
          </div>
        </div>

        {serviceRoleReady === false && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-xs font-semibold">
            Peringatan Environment: <code>SUPABASE_SERVICE_ROLE_KEY</code> belum
            dikonfigurasi di server. Pembuatan, penghapusan, dan reset sandi akun
            Supabase Auth tidak akan berfungsi hingga variabel tersebut diisi.
          </div>
        )}

        {/* System Health */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Service Uptime
            </span>
            <div className="font-headline-lg text-on-tertiary-container font-bold mt-1">
              99.99%
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Total Pengguna
            </span>
            <div className="font-headline-lg text-primary font-bold mt-1">
              {filteredUsers.length}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">Total Ujian</span>
            <div className="font-headline-lg text-secondary font-bold mt-1">
              {schoolExams.length}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Total Pengumpulan
            </span>
            <div className="font-headline-lg text-primary font-bold mt-1">
              {schoolAttempts.length}
            </div>
          </div>
        </div>

        {/* Add User Form */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-headline-sm text-primary font-bold">
              Tambah Pengguna Baru (Supabase Auth &amp; Profiles)
            </h2>
            {actionMsg && (
              <span
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  actionMsg.type === "ok"
                    ? "bg-tertiary-fixed text-on-tertiary-fixed"
                    : "bg-error-container text-on-error-container"
                }`}
              >
                {actionMsg.text}
              </span>
            )}
          </div>
          <form
            className="grid grid-cols-1 sm:grid-cols-7 gap-3"
            onSubmit={handleAddUser}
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
                setNewRole(e.target.value as ManagedUser["role"])
              }
              className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
            >
              <option value="Siswa / Mahasiswa">Siswa / Mahasiswa</option>
              <option value="Guru / Dosen">Guru / Dosen</option>
              <option value="Pengawas">Pengawas (Proctor)</option>
              <option value="Admin Institusi">Operator / Admin Institusi</option>
            </select>
            <input
              type="text"
              list="institutions-list"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              placeholder="Sekolah / Unit"
              className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
            />
            <input
              type="text"
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              placeholder="Kelas (opsional, cth: VII-A)"
              className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
            />
            <datalist id="institutions-list">
              {institutionNames.map((inst) => (
                <option key={inst} value={inst} />
              ))}
            </datalist>
            <button
              type="submit"
              disabled={creatingUser}
              className="px-4 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-bold disabled:opacity-50"
            >
              {creatingUser ? "Menyimpan..." : "+ Tambah"}
            </button>
          </form>

          {/* Bulk CSV Import Bar */}
          <div className="pt-3 border-t border-outline-variant/20 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-on-surface-variant">
              <strong>Impor Massal CSV</strong> (Siswa, Guru, Operator, Pengawas) —
              kolom: <code>nama,email,peran,sekolah,sandi</code>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold"
              >
                Unduh Template CSV
              </button>
              <label className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold cursor-pointer">
                Pilih File CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileChange}
                  className="hidden"
                />
              </label>
              {csvPreview.length > 0 && (
                <button
                  type="button"
                  disabled={importingCsv}
                  onClick={handleImportCsv}
                  className="px-4 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-50"
                >
                  {importingCsv
                    ? "Mengimpor..."
                    : `Impor ${csvPreview.length} Pengguna ke Supabase`}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* User Management + Audit Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-8 bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-headline-sm text-primary font-bold">
                Manajemen Pengguna ({filteredUsers.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Cari nama atau email..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-surface-container-low text-sm focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-surface-container-low text-sm focus:outline-none"
                >
                  <option value="Semua">Semua Peran</option>
                  <option value="Siswa / Mahasiswa">Siswa / Mahasiswa</option>
                  <option value="Guru / Dosen">Guru / Dosen</option>
                  <option value="Pengawas">Pengawas</option>
                  <option value="Admin Institusi">Admin Institusi</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/40 text-xs uppercase text-on-surface-variant">
                    <th className="py-3 pr-3">Nama</th>
                    <th className="py-3 pr-3">Email</th>
                    <th className="py-3 pr-3">Peran</th>
                    <th className="py-3 pr-3">Kelas</th>
                    <th className="py-3 pr-3">Unit</th>
                    <th className="py-3 pr-3">Backup Siswa</th>
                    <th className="py-3 pr-3">Status</th>
                    <th className="py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/20">
                  {filteredUsers.map((u) => {
                    const { unit: schoolUnit, className: userClass } = parseUnitAndClass(u.unit, u.className);
                    return (
                    <tr key={u.id}>
                      <td className="py-3 pr-3 font-semibold text-primary">
                        {u.name}
                      </td>
                      <td className="py-3 pr-3 text-xs text-on-surface-variant">
                        {u.email}
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          value={u.role}
                          onChange={(e) =>
                            handleRoleChange(
                              u.id,
                              e.target.value as ManagedUser["role"]
                            )
                          }
                          className="px-2 py-1 rounded bg-surface-container-low text-xs font-semibold"
                        >
                          <option value="Siswa / Mahasiswa">
                            Siswa / Mahasiswa
                          </option>
                          <option value="Guru / Dosen">Guru / Dosen</option>
                          <option value="Pengawas">Pengawas</option>
                          <option value="Admin Institusi">
                            Admin Institusi
                          </option>
                        </select>
                      </td>
                      <td className="py-3 pr-3">
                        {userClass ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-secondary-fixed text-on-secondary-fixed shadow-xs">
                            {userClass}
                          </span>
                        ) : (
                          <span className="text-xs text-on-surface-variant font-medium">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs font-medium text-primary">{schoolUnit}</td>
                      <td className="py-3 pr-3">
                        {u.role === "Guru / Dosen" ? (
                          <button
                            type="button"
                            onClick={() => handleToggleBackup(u)}
                            className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${
                              u.canManageStudents
                                ? "bg-secondary-fixed text-on-secondary-fixed"
                                : "bg-surface-container text-on-surface-variant"
                            }`}
                          >
                            {u.canManageStudents
                              ? "Guru Backup ✓"
                              : "Tunjuk Backup"}
                          </button>
                        ) : u.role === "Admin Institusi" ? (
                          <span className="text-[11px] font-semibold text-on-tertiary-container">
                            Otomatis (Operator/Admin)
                          </span>
                        ) : (
                          <span className="text-xs text-on-surface-variant">
                            —
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(u)}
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
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const { unit: schoolUnit, className: userClass } = parseUnitAndClass(u.unit, u.className);
                              setEditingUser(u);
                              setEditForm({
                                name: u.name,
                                unit: schoolUnit,
                                className: userClass,
                                role: u.role,
                                status: u.status,
                                canManageStudents: Boolean(u.canManageStudents),
                              });
                            }}
                            className="px-2 py-1 rounded bg-surface-container hover:bg-surface-container-high text-primary text-[11px] font-semibold"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetPassword(u)}
                            className="px-2 py-1 rounded bg-surface-container hover:bg-surface-container-high text-primary text-[11px] font-semibold"
                          >
                            Reset Sandi
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            className="px-2 py-1 rounded bg-error-container text-on-error-container hover:opacity-80 text-[11px] font-semibold"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="lg:col-span-4 bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-3">
            <h2 className="font-headline-sm text-primary font-bold">
              Audit Log Sistem
            </h2>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              <div className="p-2.5 rounded-lg bg-surface-container-low text-xs">
                Supabase Auth endpoint aktif (TLS 1.3).
              </div>
              {proctorLogs.map((log, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-lg bg-surface-container-low text-xs"
                >
                  {log}
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>

      {/* Pop-up Modal Edit Pengguna */}
      <Dialog
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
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
                Edit Pengguna
              </DialogTitle>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-xs font-semibold text-on-surface-variant"
              >
                Tutup ✕
              </button>
            </div>
            <form onSubmit={handleSaveUserEdit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Email
                </label>
                <input
                  readOnly
                  type="email"
                  value={editingUser?.email ?? ""}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container text-xs text-on-surface-variant"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Nama Lengkap
                </label>
                <input
                  required
                  type="text"
                  value={editForm.name}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, name: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Sekolah / Unit
                </label>
                <input
                  type="text"
                  list="institutions-list"
                  value={editForm.unit}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, unit: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Kelas / Rombel (Khusus Siswa / Mahasiswa)
                </label>
                <input
                  type="text"
                  value={editForm.className}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, className: e.target.value }))
                  }
                  placeholder="Contoh: VII-A, IX-B, XII IPA"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Peran
                  </label>
                  <select
                    value={editForm.role}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        role: e.target.value as ManagedUser["role"],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
                  >
                    <option value="Siswa / Mahasiswa">Siswa / Mahasiswa</option>
                    <option value="Guru / Dosen">Guru / Dosen</option>
                    <option value="Pengawas">Pengawas (Proctor)</option>
                    <option value="Admin Institusi">
                      Operator / Admin Institusi
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Status
                  </label>
                  <select
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        status: e.target.value as ManagedUser["status"],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>
              {editForm.role === "Guru / Dosen" && (
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={editForm.canManageStudents}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        canManageStudents: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-secondary"
                  />
                  Izinkan Guru Backup Manajemen Siswa
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant/20">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-50"
                >
                  {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>
    </DashboardShell>
  );
}
