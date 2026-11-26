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

export function ExamBuilderListView() {
  const { exams, attempts, addOrUpdateExam, deleteExam, setExams, setAttempts } =
    useExamStore();
  const { profile } = useAuthUser(
    "Drs. Hendra Gunawan, M.Pd.",
    "NUPTK: 0014088702 • SMPN 1 Cilegon"
  );
  const [filter, setFilter] = useState<ExamStatus>("Semua");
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

  async function handleDeleteConfirm() {
    if (!deleteModalExam) return;
    setIsDeleting(true);
    try {
      const ok = await deleteExamFromSupabase(deleteModalExam.id);
      deleteExam(deleteModalExam.id);
      setActionMsg(
        ok
          ? `Ujian "${deleteModalExam.title}" berhasil dihapus dari sistem dan database.`
          : `Ujian "${deleteModalExam.title}" dihapus dari sesi lokal.`
      );
    } catch {
      deleteExam(deleteModalExam.id);
      setActionMsg(`Ujian "${deleteModalExam.title}" dihapus.`);
    } finally {
      setIsDeleting(false);
      setDeleteModalExam(null);
    }
  }

  return (
    <DashboardShell
      roleLabel="Exam Builder"
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={getInstructorNav(profile)}
    >
      <div className="space-y-6">
        {/* Action / Notification Banner */}
        {actionMsg && (
          <div className="p-4 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 shadow-sm">
            <span>✅ {actionMsg}</span>
            <button
              type="button"
              onClick={() => setActionMsg(null)}
              className="text-xs underline hover:opacity-80"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Exams List Section (Daftar Ujian) */}
        <section className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-sm border border-outline-variant/20 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant/20 pb-4">
            <div>
              <h2 className="font-headline-sm text-primary font-bold text-lg sm:text-xl">
                Daftar Ujian ({loadingData ? "..." : filtered.length})
              </h2>
              <p className="text-xs text-on-surface-variant">
                Daftar ujian riil tersinkron langsung dari database Supabase.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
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

              <Link
                href="/instructor/builder/new"
                className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors ml-1"
              >
                <span>+ Buat Ujian Baru</span>
              </Link>
            </div>
          </div>

          {loadingData ? (
            <div className="py-12 text-center text-on-surface-variant space-y-2">
              <div className="inline-block animate-spin text-2xl">⏳</div>
              <p className="text-xs font-semibold">
                Memuat daftar ujian dari database Supabase...
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 px-6 text-center rounded-2xl bg-surface-container-low border border-dashed border-outline-variant/40 space-y-3">
              <div className="text-4xl">📚</div>
              <h3 className="font-headline-sm text-primary font-bold text-base sm:text-lg">
                Belum Ada Ujian Real Terdaftar
              </h3>
              <p className="text-xs sm:text-sm text-on-surface-variant max-w-md mx-auto">
                Tidak ada data ujian untuk institusi{" "}
                <strong>{profile.institution || "sekolah Anda"}</strong>. Silakan
                buat ujian baru untuk memulai asesmen bagi siswa.
              </p>
              <div className="pt-2">
                <Link
                  href="/instructor/builder/new"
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
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-secondary bg-secondary-fixed/30 px-2 py-0.5 rounded">
                          {exam.id}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-surface-container-lowest text-[11px] font-semibold text-primary border border-outline-variant/20">
                          {exam.className || exam.level}
                        </span>
                        {exam.semester && (
                          <span className="px-2 py-0.5 rounded bg-secondary-fixed text-[11px] font-bold text-on-secondary-fixed">
                            {exam.semester}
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
                              ? "bg-black text-white"
                              : exam.status === "Draft"
                              ? "bg-surface-container text-on-surface-variant border border-outline-variant/30"
                              : "bg-surface-container-high text-on-surface-variant"
                          }`}
                        >
                          {exam.status === "Published"
                            ? "Aktif / Diterbitkan"
                            : exam.status}
                        </span>
                      </div>

                      <h3 className="font-label-lg text-primary font-bold text-sm sm:text-base">
                        {exam.title}
                      </h3>

                      <p className="text-xs text-on-surface-variant flex items-center gap-3 flex-wrap">
                        <span>📝 {exam.questions.length} Butir Soal</span>
                        <span>⏱️ {exam.durationMinutes} Menit</span>
                        <span>
                          👥{" "}
                          {examAttempts.length > 0 ? (
                            <strong className="text-secondary font-bold">
                              {examAttempts.length} Siswa Submit
                            </strong>
                          ) : (
                            "Belum ada submit"
                          )}
                        </span>
                        <span>
                          🔑 Kode Akses:{" "}
                          <code className="font-mono font-bold bg-surface-container-highest px-1.5 py-0.5 rounded text-primary">
                            {exam.accessCode}
                          </code>
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-outline-variant/20 shrink-0">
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

      {/* Modal Dialog Konfirmasi Hapus Ujian */}
      <Dialog
        open={Boolean(deleteModalExam)}
        onClose={() => setDeleteModalExam(null)}
        className="relative z-50"
      >
        <div className="fixed inset-0 bg-scrim/40 backdrop-blur-sm" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-2xl border border-outline-variant/20 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-error-container text-on-error-container flex items-center justify-center text-lg">
                🗑️
              </div>
              <div>
                <DialogTitle className="font-headline-sm text-primary font-bold">
                  Hapus Ujian Ini?
                </DialogTitle>
                <p className="text-xs text-on-surface-variant">
                  Tindakan ini permanen dan akan menghapus soal dari database.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/20 space-y-1 text-xs">
              <div className="font-bold text-primary">{deleteModalExam?.title}</div>
              <div className="text-on-surface-variant">
                ID: <span className="font-mono">{deleteModalExam?.id}</span> • Mapel:{" "}
                {deleteModalExam?.subject || "-"}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-variant/20">
              <button
                type="button"
                onClick={() => setDeleteModalExam(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-primary disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="px-4 py-2 rounded-lg bg-error hover:bg-error/90 text-on-error text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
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
