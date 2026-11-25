"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import {
  fetchAttemptsFromSupabase,
  fetchExamsFromSupabase,
  fetchManagedUsersFromSupabase,
  fetchProctorLogsFromSupabase,
  updateManagedUserInSupabase,
} from "@/lib/supabase/dbSync";
import { type ManagedUser, useExamStore } from "@/store/examStore";

const ADMIN_NAV: NavItem[] = [
  { label: "Dasbor Admin", href: "/admin", icon: "dashboard" },
  { label: "Pengaturan & Integrasi", href: "/admin/settings", icon: "settings" },
  { label: "Konsol Pengawas", href: "/proctor", icon: "videocam" },
];

export default function AdminDashboardPage() {
  const {
    users,
    exams,
    attempts,
    proctorLogs,
    addUser,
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
  const [newRole, setNewRole] =
    useState<ManagedUser["role"]>("Siswa / Mahasiswa");
  const [newUnit, setNewUnit] = useState("SMAN 1 Jakarta");

  const filteredUsers = users.filter((u) => {
    const matchQ =
      u.name.toLowerCase().includes(query.toLowerCase()) ||
      u.email.toLowerCase().includes(query.toLowerCase());
    const matchR = roleFilter === "Semua" || u.role === roleFilter;
    return matchQ && matchR;
  });

  function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    addUser({
      name: newName.trim(),
      email: newEmail.trim(),
      role: newRole,
      unit: newUnit.trim() || "Institusi",
      status: "Aktif",
    });
    setNewName("");
    setNewEmail("");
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
              Pusat Kendali Admin — {profile.fullName}
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Kelola pengguna lintas jenjang, ubah peran, dan pantau audit log
              sistem.
            </p>
          </div>
          <Link
            href="/admin/settings"
            className="px-4 py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-xs font-bold"
          >
            Pengaturan &amp; Integrasi →
          </Link>
        </div>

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
              {users.length}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">Total Ujian</span>
            <div className="font-headline-lg text-secondary font-bold mt-1">
              {exams.length}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Total Pengumpulan
            </span>
            <div className="font-headline-lg text-primary font-bold mt-1">
              {attempts.length}
            </div>
          </div>
        </div>

        {/* Add User Form */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-3">
          <h2 className="font-headline-sm text-primary font-bold">
            Tambah Pengguna Baru
          </h2>
          <form
            className="grid grid-cols-1 sm:grid-cols-5 gap-3"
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
            <select
              value={newRole}
              onChange={(e) =>
                setNewRole(e.target.value as ManagedUser["role"])
              }
              className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
            >
              <option value="Siswa / Mahasiswa">Siswa / Mahasiswa</option>
              <option value="Guru / Dosen">Guru / Dosen</option>
              <option value="Pengawas">Pengawas</option>
              <option value="Admin Institusi">Admin Institusi</option>
            </select>
            <input
              type="text"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              placeholder="Sekolah / Unit"
              className="px-3 py-2 rounded-lg bg-surface-container-low text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-bold"
            >
              + Tambah
            </button>
          </form>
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
                    <th className="py-3 pr-3">Unit</th>
                    <th className="py-3 pr-3">Backup Siswa</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/20">
                  {filteredUsers.map((u) => (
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
                          onChange={(e) => {
                            const nextRole = e.target.value as ManagedUser["role"];
                            updateUserRole(u.id, nextRole);
                            updateManagedUserInSupabase(u.id, { role: nextRole });
                          }}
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
                      <td className="py-3 pr-3 text-xs">{u.unit}</td>
                      <td className="py-3 pr-3">
                        {u.role === "Guru / Dosen" ? (
                          <button
                            type="button"
                            onClick={() => {
                              toggleStudentMgmtPermission(u.id);
                              updateManagedUserInSupabase(u.id, {
                                canManageStudents: !u.canManageStudents,
                              });
                            }}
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
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() => {
                            toggleUserStatus(u.id);
                            updateManagedUserInSupabase(u.id, {
                              status: u.status === "Aktif" ? "Nonaktif" : "Aktif",
                            });
                          }}
                          className={`px-2.5 py-0.5 rounded text-xs font-bold ${
                            u.status === "Aktif"
                              ? "bg-tertiary-fixed text-on-tertiary-fixed"
                              : "bg-error-container text-on-error-container"
                          }`}
                        >
                          {u.status}
                        </button>
                      </td>
                    </tr>
                  ))}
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
    </DashboardShell>
  );
}
