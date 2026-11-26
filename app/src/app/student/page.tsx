"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import { matchExamToStudent } from "@/lib/schoolFilter";
import {
  fetchAttemptsFromSupabase,
  fetchExamsFromSupabase,
} from "@/lib/supabase/dbSync";
import { useExamStore } from "@/store/examStore";

const STUDENT_NAV: NavItem[] = [
  { label: "Dasbor Peserta", href: "/student", icon: "dashboard" },
  { label: "Sesi Ujian Aktif", href: "/student/exam", icon: "edit_document" },
  { label: "Hasil & Sertifikat", href: "/student/results", icon: "workspace_premium" },
];

export default function StudentDashboardPage() {
  const { exams, attempts, setExams, setAttempts } = useExamStore();
  const { profile, supabase } = useAuthUser(
    "M. Rayhan Al-Farisi",
    "NISN: 0084521099 • SMP/SMU/PT"
  );

  const [fullNameDraft, setFullNameDraft] = useState<string | null>(null);
  const fullName = fullNameDraft ?? profile.fullName;
  const setFullName = (val: string) => setFullNameDraft(val);
  const [newPassword, setNewPassword] = useState("");
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile.isDemo || !profile.id || profile.id === "unauthenticated") return;
    fetchExamsFromSupabase().then((rows) => {
      if (rows && rows.length > 0) setExams(rows);
    });
    fetchAttemptsFromSupabase(profile.id).then((rows) => {
      if (rows) setAttempts(rows);
    });
  }, [profile.id, profile.isDemo, setExams, setAttempts]);

  const publishedExams = exams.filter(
    (e) => e.status === "Published" && matchExamToStudent(e, profile.institution)
  );
  const primaryExam = publishedExams[0] ?? null;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    if (!profile.isDemo) {
      const payload: { data: { full_name: string }; password?: string } = {
        data: { full_name: fullName },
      };
      if (newPassword.trim().length >= 6) {
        payload.password = newPassword.trim();
      }
      const { error } = await supabase.auth.updateUser(payload);
      if (error) {
        setProfileMsg(error.message);
        return;
      }
    }
    setNewPassword("");
    setProfileMsg("Profil berhasil diperbarui.");
    setTimeout(() => setProfileMsg(null), 3000);
  }

  return (
    <DashboardShell
      roleLabel="Portal Siswa / Mahasiswa"
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={STUDENT_NAV}
      loginHref="/login"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline-sm text-primary font-bold">
              Selamat datang, {profile.fullName}
            </h2>
            <p className="text-xs text-on-surface-variant">
              {profile.institution}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-xs font-semibold text-secondary">
            {profile.isDemo ? "Mode Demo" : "Terverifikasi Supabase"}
          </span>
        </div>

        {/* Welcome & Check-in Hero */}
        {primaryExam && (
          <div className="rounded-xl bg-primary-container text-on-primary p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-md">
            <div className="space-y-2 max-w-xl">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-tertiary-fixed text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-tertiary-fixed animate-pulse" />
                {primaryExam.scheduleLabel}
              </span>
              <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg font-bold">
                {primaryExam.title}
              </h1>
              <p className="font-body-md text-primary-fixed-dim">
                Durasi {primaryExam.durationMinutes} menit •{" "}
                {primaryExam.questions.length} Butir Soal • Kode:{" "}
                <strong className="text-on-primary">
                  {primaryExam.accessCode}
                </strong>
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <Link
                href={`/student/exam/${primaryExam.id}`}
                className="px-5 py-3 rounded-lg bg-secondary hover:bg-secondary-container text-on-secondary font-label-lg font-bold text-center shadow-sm transition-colors"
              >
                Check-in &amp; Mulai Ujian →
              </Link>
            </div>
          </div>
        )}

        {/* Upcoming & Past Exams */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                Daftar Ujian Tersedia
              </h2>
              <span className="text-xs font-semibold text-secondary">
                {publishedExams.length} Aktif
              </span>
            </div>

            <div className="space-y-3">
              {publishedExams.length === 0 ? (
                <div className="p-6 rounded-xl bg-surface-container-low text-center text-on-surface-variant text-xs sm:text-sm">
                  Belum ada ujian aktif yang dijadwalkan untuk kelas Anda saat ini.
                </div>
              ) : (
                publishedExams.map((exam) => (
                  <div
                    key={exam.id}
                    className="p-4 rounded-xl bg-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed text-[11px] font-bold">
                          {exam.scheduleLabel}
                        </span>
                        {exam.className && (
                          <span className="px-2 py-0.5 rounded bg-primary-container text-on-primary-container text-[11px] font-bold">
                            {exam.className}
                          </span>
                        )}
                      </div>
                      <h3 className="font-label-lg text-primary font-bold mt-1">
                        {exam.title}
                      </h3>
                      <p className="font-body-sm text-on-surface-variant">
                        {exam.questions.length} Soal • {exam.durationMinutes}{" "}
                        Menit • {exam.level}
                      </p>
                    </div>
                    <Link
                      href={`/student/exam/${exam.id}`}
                      className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold text-center shrink-0"
                    >
                      Masuk Ruang
                    </Link>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Past Exams & Certificates */}
          <section className="lg:col-span-5 bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                Riwayat Nilai &amp; Sertifikat
              </h2>
              <Link
                href="/student/results"
                className="text-xs font-semibold text-secondary hover:underline"
              >
                Terbaru
              </Link>
            </div>

            <div className="space-y-3">
              {attempts.map((att) => (
                <div
                  key={att.id}
                  className="p-4 rounded-xl bg-surface-container-low flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <h3 className="font-label-lg text-primary font-bold truncate">
                      {att.examTitle}
                    </h3>
                    <p className="font-body-sm text-on-surface-variant">
                      Skor:{" "}
                      <strong className="text-on-tertiary-container">
                        {att.score} / 100
                      </strong>{" "}
                      • {att.submittedAt}
                    </p>
                  </div>
                  <Link
                    href={`/student/results/${att.id}`}
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold shrink-0"
                  >
                    Detail
                  </Link>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Profile & Password Section */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                Profil Peserta &amp; Keamanan Akun
              </h2>
              <p className="font-body-sm text-on-surface-variant">
                {profile.isDemo
                  ? "Mode Demo — login lewat /login untuk sinkronisasi ke Supabase Auth."
                  : `Terhubung ke Supabase Auth (${profile.email})`}
              </p>
            </div>
            {profileMsg && (
              <span className="px-3 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-xs font-bold">
                {profileMsg}
              </span>
            )}
          </div>

          <form
            className="grid grid-cols-1 sm:grid-cols-3 gap-4"
            onSubmit={handleSaveProfile}
          >
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
              />
            </div>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Email Terdaftar
              </label>
              <input
                readOnly
                type="email"
                value={profile.email}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low/70 text-on-surface-variant"
              />
            </div>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Kata Sandi Baru (Opsional)
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
              />
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-lg text-xs font-bold transition-colors"
              >
                Simpan Profil
              </button>
            </div>
          </form>
        </section>
      </div>
    </DashboardShell>
  );
}
