"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { getInstructorNav } from "@/app/instructor/nav";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import { matchExamToSchool } from "@/lib/schoolFilter";
import {
  deleteExamFromSupabase,
  fetchAttemptsFromSupabase,
  fetchExamsFromSupabase,
} from "@/lib/supabase/dbSync";
import { type ExamItem, useExamStore } from "@/store/examStore";

type ExamStatus = "Semua" | "Published" | "Draft" | "Completed";

export default function InstructorDashboardPage() {
  const { exams, attempts, addOrUpdateExam, deleteExam, setExams, setAttempts } =
    useExamStore();
  const { profile } = useAuthUser(
    "Drs. Hendra Gunawan, M.Pd.",
    "NUPTK: 0014088702 • SMPN 1 Cilegon"
  );
  const [filter, setFilter] = useState<ExamStatus>("Semua");
  const [qtiExported, setQtiExported] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [deleteModalExam, setDeleteModalExam] = useState<ExamItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingData(true);
    Promise.all([fetchExamsFromSupabase(), fetchAttemptsFromSupabase()]).then(
      ([remoteExams, remoteAttempts]) => {
        if (!active) return;
        if (remoteExams) {
          setExams(remoteExams);
        }
        if (remoteAttempts) {
          setAttempts(remoteAttempts);
        }
        setLoadingData(false);
      }
    );
    return () => {
      active = false;
    };
  }, [setExams, setAttempts]);

  // Filter exams that belong to this school / instructor
  const schoolExams = exams.filter((e) =>
    matchExamToSchool(e, profile.institution)
  );

  const filtered =
    filter === "Semua"
      ? schoolExams
      : schoolExams.filter((e) => e.status === filter);

  // Calculate real metrics from the school's exams and attempts
  const schoolExamIds = new Set(schoolExams.map((e) => e.id));
  const schoolAttempts = attempts.filter((a) => schoolExamIds.has(a.examId));

  const avgScore =
    schoolAttempts.length > 0
      ? (
          schoolAttempts.reduce((sum, a) => sum + a.score, 0) /
          schoolAttempts.length
        ).toFixed(1)
      : "—";

  const totalQuestions = schoolExams.reduce(
    (sum, e) => sum + e.questions.length,
    0
  );

  async function handleDeleteConfirm() {
    if (!deleteModalExam) return;
    setIsDeleting(true);
    const ok = await deleteExamFromSupabase(deleteModalExam.id);
    deleteExam(deleteModalExam.id);
    setIsDeleting(false);
    setActionMsg(
      ok
        ? `Ujian "${deleteModalExam.title}" berhasil dihapus dari database.`
        : `Ujian "${deleteModalExam.title}" dihapus dari sesi lokal.`
    );
    setDeleteModalExam(null);
    setTimeout(() => setActionMsg(null), 4000);
  }

  function exportQtiJson() {
    const payload = JSON.stringify(
      schoolExams.map((e) => ({
        examId: e.id,
        title: e.title,
        level: e.level,
        semester: e.semester,
        questions: e.questions,
      })),
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bank-soal-${profile.institution?.toLowerCase().replace(/\s+/g, "-") || "arci"}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setQtiExported(true);
    setTimeout(() => setQtiExported(false), 2500);
  }

  return (
    <DashboardShell
      roleLabel="Pusat Guru / Dosen"
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={getInstructorNav(profile)}
    >
      <div className="space-y-6">
        {/* Header Section */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant/20 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
                Dasbor Ujian — {profile.fullName}
              </h1>
              {profile.institution && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed">
                  {profile.institution}
                </span>
              )}
            </div>
            <p className="font-body-md text-on-surface-variant text-xs sm:text-sm">
              Kelola daftar ujian real-time, pantau pengumpulan peserta, dan susun butir soal kurikulum.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportQtiJson}
              disabled={schoolExams.length === 0}
              className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-label-lg text-xs font-bold transition-colors disabled:opacity-50"
            >
              {qtiExported ? "Bank Soal Diekspor ✓" : "Ekspor Bank Soal (JSON)"}
            </button>
            <Link
              href="/instructor/builder"
              className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <span>+ Buat Ujian Baru</span>
            </Link>
          </div>
        </div>

        {actionMsg && (
          <div className="p-4 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 shadow-sm">
            <span>✅ {actionMsg}</span>
            <button
              type="button"
              onClick={() => setActionMsg(null)}
              className="text-xs underline"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Quick Stats Cards (Real Data from Database) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant font-medium">
              Total Ujian Aktif
            </span>
            <div className="font-display-lg text-primary font-bold mt-1 text-2xl sm:text-3xl">
              {loadingData ? "..." : schoolExams.length}
            </div>
            <div className="text-[11px] text-on-surface-variant mt-1">
              {schoolExams.filter((e) => e.status === "Published").length} Diterbitkan
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant font-medium">
              Bank Soal Aktif
            </span>
            <div className="font-display-lg text-secondary font-bold mt-1 text-2xl sm:text-3xl">
              {loadingData ? "..." : totalQuestions}
            </div>
            <div className="text-[11px] text-on-surface-variant mt-1">
              Butir soal siap diuji
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant font-medium">
              Rata-Rata Nilai
            </span>
            <div className="font-display-lg text-on-tertiary-container font-bold mt-1 text-2xl sm:text-3xl">
              {loadingData ? "..." : avgScore}
            </div>
            <div className="text-[11px] text-on-surface-variant mt-1">
              {schoolAttempts.length > 0
                ? `Dari ${schoolAttempts.length} jawaban siswa`
                : "Belum ada submission"}
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant font-medium">
              Total Pengumpulan
            </span>
            <div className="font-display-lg text-primary font-bold mt-1 text-2xl sm:text-3xl">
              {loadingData ? "..." : schoolAttempts.length}
            </div>
            <div className="text-[11px] text-on-surface-variant mt-1">
              Jawaban terkirim ke server
            </div>
          </div>
        </div>

        {/* Exams List Section */}
        <section className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-sm border border-outline-variant/20 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-4">
            <div>
              <h2 className="font-headline-sm text-primary font-bold text-lg">
                Daftar Ujian ({loadingData ? "..." : filtered.length})
              </h2>
              <p className="text-xs text-on-surface-variant">
                Daftar ujian riil tersinkron langsung dari database Supabase.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["Semua", "Published", "Draft", "Completed"] as ExamStatus[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      filter === st
                        ? "bg-primary text-on-primary shadow-sm"
                        : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>
          </div>

          {loadingData ? (
            <div className="py-12 text-center text-on-surface-variant space-y-2">
              <div className="inline-block animate-spin text-2xl">⏳</div>
              <p className="text-xs font-semibold">Memuat daftar ujian dari database Supabase...</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 px-6 text-center rounded-2xl bg-surface-container-low border border-dashed border-outline-variant/40 space-y-3">
              <div className="text-4xl">📚</div>
              <h3 className="font-headline-sm text-primary font-bold text-base sm:text-lg">
                Belum Ada Ujian Real Terdaftar
              </h3>
              <p className="text-xs sm:text-sm text-on-surface-variant max-w-md mx-auto">
                Tidak ada data ujian untuk institusi <strong>{profile.institution || "sekolah Anda"}</strong>. Silakan buat ujian baru untuk memulai asesmen bagi siswa.
              </p>
              <div className="pt-2">
                <Link
                  href="/instructor/builder"
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  + Buat Ujian Baru Sekarang
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((exam) => {
                const examAttempts = attempts.filter((a) => a.examId === exam.id);
                return (
                  <div
                    key={exam.id}
                    className="p-4 sm:p-5 rounded-2xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/20 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-secondary bg-secondary-fixed/30 px-2 py-0.5 rounded">
                          {exam.id}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-surface-container-lowest text-[11px] font-semibold text-primary border border-outline-variant/20">
                          {exam.level}
                        </span>
                        {exam.semester && (
                          <span className="px-2 py-0.5 rounded bg-secondary-fixed text-[11px] font-bold text-on-secondary-fixed">
                            {exam.semester}
                          </span>
                        )}
                        {exam.className && (
                          <span className="px-2 py-0.5 rounded bg-tertiary-fixed text-[11px] font-bold text-on-tertiary-fixed">
                            {exam.className}
                          </span>
                        )}
                        {exam.subject && (
                          <span className="px-2 py-0.5 rounded bg-surface-container-high text-[11px] font-semibold text-primary">
                            {exam.subject}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            exam.status === "Published"
                              ? "bg-tertiary text-on-tertiary"
                              : exam.status === "Draft"
                              ? "bg-surface-container text-on-surface-variant"
                              : "bg-surface-container-high text-on-surface-variant"
                          }`}
                        >
                          {exam.status === "Published" ? "Aktif / Diterbitkan" : exam.status}
                        </span>
                      </div>

                      <h3 className="font-label-lg text-primary font-bold text-sm sm:text-base">
                        {exam.title}
                      </h3>

                      <p className="text-xs text-on-surface-variant flex items-center gap-3 flex-wrap">
                        <span>📝 {exam.questions.length} Butir Soal</span>
                        <span>⏱️ {exam.durationMinutes} Menit</span>
                        <span>
                          👥 {examAttempts.length > 0 ? (
                            <strong className="text-secondary">{examAttempts.length} Siswa Submit</strong>
                          ) : (
                            "Belum ada submit"
                          )}
                        </span>
                        <span>
                          🔑 Kode Akses: <code className="font-mono font-bold bg-surface-container-highest px-1.5 py-0.5 rounded text-primary">{exam.accessCode}</code>
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-outline-variant/20">
                      {exam.status === "Draft" && (
                        <button
                          type="button"
                          onClick={() =>
                            addOrUpdateExam({
                              ...exam,
                              status: "Published",
                              scheduleLabel: "TERJADWAL • AKTIF",
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-tertiary hover:bg-tertiary/90 text-on-tertiary text-xs font-bold shadow-sm transition-colors"
                        >
                          Terbitkan
                        </button>
                      )}
                      <Link
                        href={`/instructor/builder/${exam.id}`}
                        className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold border border-outline-variant/30 transition-colors"
                      >
                        Edit Soal
                      </Link>
                      <Link
                        href={`/instructor/analytics/${exam.id}`}
                        className="px-3 py-1.5 rounded-lg bg-secondary hover:bg-secondary/90 text-on-secondary text-xs font-semibold shadow-sm transition-colors"
                      >
                        Analitik
                      </Link>
                      <Link
                        href={`/student/exam/${exam.id}`}
                        className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold border border-outline-variant/30 transition-colors"
                        title="Lihat tampilan layar pengerjaan ujian siswa"
                      >
                        Pratinjau Siswa
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDeleteModalExam(exam)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-error hover:bg-error-container transition-colors"
                        title="Hapus ujian dari sistem"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={Boolean(deleteModalExam)}
        onClose={() => !isDeleting && setDeleteModalExam(null)}
        className="relative z-50"
      >
        <div className="fixed inset-0 bg-scrim/40 backdrop-blur-sm" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-2xl border border-outline-variant/20 space-y-4">
            <DialogTitle className="font-headline-sm text-primary font-bold text-base sm:text-lg">
              Konfirmasi Hapus Ujian
            </DialogTitle>
            <p className="text-xs sm:text-sm text-on-surface-variant">
              Apakah Anda yakin ingin menghapus ujian <strong>&ldquo;{deleteModalExam?.title}&rdquo;</strong> (Kode: {deleteModalExam?.accessCode})?
              Tindakan ini akan menghapus data ujian secara permanen dari server.
            </p>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-outline-variant/20">
              <button
                type="button"
                onClick={() => setDeleteModalExam(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-primary transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-error hover:bg-error/90 text-on-error text-xs font-bold shadow-sm transition-colors"
              >
                {isDeleting ? "Menghapus..." : "Ya, Hapus Ujian"}
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>
    </DashboardShell>
  );
}
