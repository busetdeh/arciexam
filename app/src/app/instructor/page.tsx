"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getInstructorNav } from "@/app/instructor/nav";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import { matchExamToSchool } from "@/lib/schoolFilter";
import {
  fetchAttemptsFromSupabase,
  fetchExamsFromSupabase,
} from "@/lib/supabase/dbSync";
import { useExamStore } from "@/store/examStore";

type ExamStatus = "Semua" | "Published" | "Draft" | "Completed";

export default function InstructorDashboardPage() {
  const { exams, attempts, addOrUpdateExam, setExams, setAttempts } =
    useExamStore();
  const { profile } = useAuthUser(
    "Agus Salim, S.Pd.",
    "NUPTK: 4532761662 • SMAN 1 Jakarta"
  );
  const [filter, setFilter] = useState<ExamStatus>("Semua");
  const [qtiExported, setQtiExported] = useState(false);

  useEffect(() => {
    fetchExamsFromSupabase().then((rows) => {
      if (rows && rows.length > 0) setExams(rows);
    });
    fetchAttemptsFromSupabase().then((rows) => {
      if (rows) setAttempts(rows);
    });
  }, [setExams, setAttempts]);

  const schoolExams = exams.filter((e) =>
    matchExamToSchool(e, profile.institution)
  );
  const filtered =
    filter === "Semua"
      ? schoolExams
      : schoolExams.filter((e) => e.status === filter);

  const avgScore =
    attempts.length > 0
      ? (
          attempts.reduce((sum, a) => sum + a.score, 0) / attempts.length
        ).toFixed(1)
      : "—";

  const totalQuestions = exams.reduce((sum, e) => sum + e.questions.length, 0);

  function exportQtiJson() {
    const payload = JSON.stringify(
      exams.map((e) => ({
        examId: e.id,
        title: e.title,
        level: e.level,
        questions: e.questions,
      })),
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "arci-question-bank-qti.json";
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
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Dasbor Guru / Dosen — {profile.fullName}
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Kelola ujian, bank soal QTI 2.1, dan pantau performa peserta SMP,
              SMU/SMK, maupun Perguruan Tinggi.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportQtiJson}
              className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-label-lg text-xs font-bold"
            >
              {qtiExported ? "Bank Soal Diekspor ✓" : "Ekspor Bank Soal (JSON)"}
            </button>
            <Link
              href="/instructor/builder"
              className="px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>Buat Ujian Baru</span>
            </Link>
          </div>
        </div>

        {/* Quick Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Total Ujian
            </span>
            <div className="font-display-lg text-primary font-bold mt-1">
              {exams.length}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Bank Soal Aktif
            </span>
            <div className="font-display-lg text-secondary font-bold mt-1">
              {totalQuestions}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Rata-Rata Nilai
            </span>
            <div className="font-display-lg text-on-tertiary-container font-bold mt-1">
              {avgScore}
            </div>
          </div>
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
            <span className="text-xs text-on-surface-variant">
              Total Pengumpulan
            </span>
            <div className="font-display-lg text-primary font-bold mt-1">
              {attempts.length}
            </div>
          </div>
        </div>

        {/* My Exams */}
        <section className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline-sm text-primary font-bold">
              Daftar Ujian &amp; Status Publikasi
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {(["Semua", "Published", "Draft", "Completed"] as ExamStatus[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilter(st)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      filter === st
                        ? "bg-primary text-on-primary"
                        : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="space-y-3">
            {filtered.map((exam) => {
              const examAttempts = attempts.filter((a) => a.examId === exam.id);
              return (
                <div
                  key={exam.id}
                  className="p-4 rounded-xl bg-surface-container-low flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold text-secondary">
                        {exam.id}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-surface-container-lowest text-[11px] font-semibold text-primary">
                        {exam.level}
                      </span>
                      {exam.semester && (
                        <span className="px-2 py-0.5 rounded bg-secondary-fixed text-[11px] font-bold text-on-secondary-fixed">
                          {exam.semester}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          exam.status === "Published"
                            ? "bg-tertiary-fixed text-on-tertiary-fixed"
                            : exam.status === "Draft"
                            ? "bg-secondary-fixed text-on-secondary-fixed"
                            : "bg-surface-container-high text-on-surface-variant"
                        }`}
                      >
                        {exam.status}
                      </span>
                    </div>
                    <h3 className="font-label-lg text-primary font-bold mt-1">
                      {exam.title}
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {exam.questions.length} Soal • {exam.durationMinutes}{" "}
                      Menit • {examAttempts.length} Submit • Kode:{" "}
                      {exam.accessCode}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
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
                        className="px-3 py-1.5 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed text-xs font-bold"
                      >
                        Terbitkan
                      </button>
                    )}
                    <Link
                      href={`/instructor/builder/${exam.id}`}
                      className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold"
                    >
                      Edit Soal
                    </Link>
                    <Link
                      href={`/instructor/analytics/${exam.id}`}
                      className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                    >
                      Analitik
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
