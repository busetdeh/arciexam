"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import {
  fetchAttemptByIdFromSupabase,
  requestRegradeInSupabase,
} from "@/lib/supabase/dbSync";
import { useExamStore } from "@/store/examStore";

const STUDENT_NAV: NavItem[] = [
  { label: "Dasbor Peserta", href: "/student", icon: "dashboard" },
  { label: "Sesi Ujian Aktif", href: "/student/exam", icon: "edit_document" },
  { label: "Hasil & Sertifikat", href: "/student/results", icon: "workspace_premium" },
];

export function ResultsViewer({ attemptId }: { attemptId?: string }) {
  const { attempts, requestRegrade, recordServerAttempt } = useExamStore();
  const [regradeError, setRegradeError] = useState<string | null>(null);
  const [regrading, setRegrading] = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  useEffect(() => {
    if (!attemptId) return;
    let active = true;
    fetchAttemptByIdFromSupabase(attemptId).then((remote) => {
      if (!active) return;
      if (remote) recordServerAttempt(remote);
      setLoadedId(attemptId);
    });
    return () => {
      active = false;
    };
  }, [attemptId, recordServerAttempt]);

  const attempt = attemptId
    ? attempts.find((a) => a.id === attemptId)
    : attempts[0];
  const isLoadingRemote = Boolean(attemptId && !attempt && loadedId !== attemptId);

  if (isLoadingRemote) {
    return (
      <DashboardShell
        roleLabel="Portal Siswa / Mahasiswa"
        userName="Memuat..."
        userMeta="Peserta Ujian"
        navItems={STUDENT_NAV}
        loginHref="/login"
      >
        <div className="p-8 text-center space-y-3">
          <p className="font-body-md text-on-surface-variant animate-pulse">
            Memuat hasil ujian dari server...
          </p>
        </div>
      </DashboardShell>
    );
  }

  if (!attempt) {
    return (
      <DashboardShell
        roleLabel="Portal Siswa / Mahasiswa"
        userName="Peserta Ujian"
        userMeta="Peserta Ujian"
        navItems={STUDENT_NAV}
        loginHref="/login"
      >
        <div className="p-8 text-center space-y-3">
          <h1 className="font-headline-md text-primary font-bold">
            {attemptId ? "Hasil ujian tidak ditemukan" : "Belum ada hasil ujian"}
          </h1>
          <Link
            href="/student"
            className="inline-block px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-bold"
          >
            Kembali ke Dasbor
          </Link>
        </div>
      </DashboardShell>
    );
  }

  const passed = attempt.score >= 70;

  return (
    <DashboardShell
      roleLabel="Portal Siswa / Mahasiswa"
      userName={attempt.studentName}
      userMeta="Peserta Ujian"
      navItems={STUDENT_NAV}
      loginHref="/login"
    >
      <div className="space-y-6">
        <div className="rounded-xl bg-surface-container-lowest p-6 sm:p-8 shadow-sm border border-outline-variant/20 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <span className="px-2.5 py-1 rounded bg-tertiary-fixed text-on-tertiary-fixed text-xs font-bold">
              UJIAN SELESAI • TERVERIFIKASI
            </span>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Hasil: {attempt.examTitle}
            </h1>
            <p className="font-body-sm text-on-surface-variant">
              Dikumpulkan: {attempt.submittedAt} •{" "}
              <code className="font-mono text-xs bg-surface-container-low px-2 py-0.5 rounded">
                {attempt.sha256}
              </code>
            </p>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-low text-center shrink-0">
            <span className="font-label-md text-on-surface-variant uppercase block">
              Nilai Akhir
            </span>
            <span className="font-display-lg text-primary font-bold">
              {attempt.score}
              <span className="text-lg text-on-surface-variant">/100</span>
            </span>
            <span
              className={`block text-xs font-bold mt-1 ${
                passed ? "text-on-tertiary-container" : "text-error"
              }`}
            >
              {passed ? "Lulus" : "Perlu Remedial"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Jawaban Benar
            </span>
            <div className="font-headline-md font-bold text-primary mt-1">
              {attempt.correctCount} / {attempt.totalQuestions} Soal
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Peserta
            </span>
            <div className="font-headline-md font-bold text-primary mt-1 truncate">
              {attempt.studentName}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Skor Integritas AI Proctoring
            </span>
            <div className="font-headline-md font-bold text-on-tertiary-container mt-1">
              {attempt.integrityScore} / 100 (Bersih)
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-headline-sm text-primary font-bold">
              Tindakan Pasca-Ujian
            </h2>
            <p className="font-body-sm text-on-surface-variant">
              Ajukan peninjauan ulang (re-grade) jika ada ketidaksesuaian soal.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={attempt.regradeRequested || regrading}
                onClick={async () => {
                  setRegradeError(null);
                  setRegrading(true);
                  const ok = await requestRegradeInSupabase(attempt.id);
                  setRegrading(false);
                  if (!ok) {
                    setRegradeError(
                      "Gagal mengirim pengajuan re-grade ke database."
                    );
                    return;
                  }
                  requestRegrade(attempt.id);
                }}
                className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high disabled:opacity-60 text-primary font-label-lg text-xs font-bold transition-colors"
              >
                {attempt.regradeRequested
                  ? "Pengajuan Re-grade Terkirim ✓"
                  : regrading
                  ? "Mengirim..."
                  : "Ajukan Re-grade"}
              </button>
              <Link
                href="/student"
                className="px-4 py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-xs font-bold"
              >
                Kembali ke Dasbor
              </Link>
            </div>
            {regradeError && (
              <span className="text-xs font-semibold text-error">
                {regradeError}
              </span>
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
