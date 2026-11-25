"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import { fetchManagedUsersFromSupabase } from "@/lib/supabase/dbSync";
import { type ManagedUser, useExamStore } from "@/store/examStore";

const INSTRUCTOR_NAV: NavItem[] = [
  { label: "Dasbor Guru / Dosen", href: "/instructor", icon: "dashboard" },
  { label: "Manajemen Siswa", href: "/instructor/students", icon: "group" },
  { label: "Exam Builder", href: "/instructor/builder", icon: "build" },
  { label: "Analitik & Hasil", href: "/instructor/analytics", icon: "analytics" },
  { label: "Konsol Pengawas", href: "/proctor", icon: "videocam" },
];

export default function InstructorStudentsPage() {
  const { users, setUsers, toggleUserStatus } = useExamStore();
  const { profile } = useAuthUser(
    "Agus Salim, S.Pd.",
    "NUPTK: 4532761662 • SMAN 1 Jakarta"
  );

  useEffect(() => {
    fetchManagedUsersFromSupabase().then((rows) => {
      if (rows && rows.length > 0) setUsers(rows);
    });
  }, [setUsers]);

  const [query, setQuery] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("Password123!");
  const [newUnit, setNewUnit] = useState("SMAN 1 Jakarta (XII IPA)");
  const [submitting, setSubmitting] = useState(false);
  const [actionMsg, setActionMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const currentRecord = users.find(
    (u) =>
      u.email.toLowerCase() === profile.email.toLowerCase() ||
      u.name.toLowerCase() === profile.fullName.toLowerCase()
  );

  const hasPermission =
    profile.role === "admin" ||
    profile.canManageStudents ||
    Boolean(currentRecord?.canManageStudents);

  const students = users.filter((u) => {
    if (u.role !== "Siswa / Mahasiswa") return false;
    return (
      u.name.toLowerCase().includes(query.toLowerCase()) ||
      u.email.toLowerCase().includes(query.toLowerCase()) ||
      u.unit.toLowerCase().includes(query.toLowerCase())
    );
  });

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || submitting) return;
    setActionMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/instructor/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          unit: newUnit.trim() || "Sekolah / Kampus",
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        student?: ManagedUser;
      };
      if (!res.ok || !data.student) {
        setActionMsg({
          type: "err",
          text: data.error ?? "Gagal menambahkan siswa ke Supabase.",
        });
        setSubmitting(false);
        return;
      }
      setUsers([data.student, ...users]);
      setNewName("");
      setNewEmail("");
      setActionMsg({
        type: "ok",
        text: `Siswa ${data.student.name} berhasil ditambahkan ke Supabase Auth & Profiles.`,
      });
    } catch {
      setActionMsg({
        type: "err",
        text: "Gagal menghubungi server saat menambah siswa.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleStudentStatus(s: ManagedUser) {
    setActionMsg(null);
    const nextStatus = s.status === "Aktif" ? "Nonaktif" : "Aktif";
    try {
      const res = await fetch("/api/instructor/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: s.id, status: nextStatus }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setActionMsg({
          type: "err",
          text: data.error ?? "Gagal memperbarui status siswa di database.",
        });
        return;
      }
      toggleUserStatus(s.id);
    } catch {
      setActionMsg({
        type: "err",
        text: "Gagal menghubungi server untuk mengubah status.",
      });
    }
  }

  return (
    <DashboardShell
      roleLabel="Pusat Guru / Dosen"
      userName="Agus Salim, S.Pd."
      userMeta="NUPTK: 4532761662 • SMAN 1 Jakarta"
      navItems={INSTRUCTOR_NAV}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Manajemen Siswa (Akses Backup Guru)
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Fitur cadangan apabila Operator Sekolah / Admin mengalami kendala.
              Hak akses ditentukan oleh Operator di{" "}
              <Link href="/admin" className="text-secondary underline">
                Dasbor Admin
              </Link>
              .
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${
              hasPermission
                ? "bg-tertiary-fixed text-on-tertiary-fixed"
                : "bg-error-container text-on-error-container"
            }`}
          >
            {hasPermission
              ? "Guru Backup Terotorisasi ✓"
              : "Akses Backup Belum Diberikan"}
          </span>
        </div>

        {!hasPermission ? (
          <div className="bg-surface-container-lowest rounded-xl p-8 shadow-sm border border-error/30 text-center space-y-3">
            <span className="material-symbols-outlined text-[42px] text-error">
              lock
            </span>
            <h2 className="font-headline-sm text-primary font-bold">
              Akses Manajemen Siswa Belum Diaktifkan
            </h2>
            <p className="font-body-md text-on-surface-variant max-w-lg mx-auto">
              Akun <strong>{profile.fullName}</strong> belum ditunjuk oleh
              Operator Sekolah / Admin sebagai Guru Backup. Hubungi Operator
              untuk mengaktifkan tombol <strong>Tunjuk Backup</strong> pada
              halaman Admin.
            </p>
            <Link
              href="/instructor"
              className="inline-block px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
            >
              Kembali ke Dasbor Guru
            </Link>
          </div>
        ) : (
          <>
            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline-sm text-primary font-bold">
                  Tambah Data Siswa / Mahasiswa (Supabase DB)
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
                onSubmit={handleAddStudent}
                className="grid grid-cols-1 sm:grid-cols-5 gap-3"
              >
                <input
                  required
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nama Lengkap Siswa"
                  className="px-3.5 py-2 rounded-lg bg-surface-container-low text-sm"
                />
                <input
                  required
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email (nama@siswa.sch.id)"
                  className="px-3.5 py-2 rounded-lg bg-surface-container-low text-sm"
                />
                <input
                  required
                  minLength={6}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Sandi Awal (min 6)"
                  className="px-3.5 py-2 rounded-lg bg-surface-container-low text-sm"
                />
                <input
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  placeholder="Kelas / Sekolah"
                  className="px-3.5 py-2 rounded-lg bg-surface-container-low text-sm"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "+ Tambah Siswa"}
                </button>
              </form>
            </section>

            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-headline-sm text-primary font-bold">
                  Daftar Siswa / Mahasiswa ({students.length})
                </h2>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari siswa, email, atau kelas..."
                  className="px-3.5 py-1.5 rounded-lg bg-surface-container-low text-sm focus:outline-none focus:ring-2 focus:ring-secondary"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-outline-variant/40 text-xs uppercase text-on-surface-variant">
                      <th className="py-3 pr-4">Nama</th>
                      <th className="py-3 pr-4">Email</th>
                      <th className="py-3 pr-4">Sekolah / Kelas</th>
                      <th className="py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/20">
                    {students.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 pr-4 font-semibold text-primary">
                          {s.name}
                        </td>
                        <td className="py-3 pr-4 text-xs text-on-surface-variant">
                          {s.email}
                        </td>
                        <td className="py-3 pr-4 text-xs">{s.unit}</td>
                        <td className="py-3">
                          <button
                            type="button"
                            onClick={() => handleToggleStudentStatus(s)}
                            className={`px-2.5 py-0.5 rounded text-xs font-bold ${
                              s.status === "Aktif"
                                ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                : "bg-error-container text-on-error-container"
                            }`}
                          >
                            {s.status}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
