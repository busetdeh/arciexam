"use client";

import { useEffect, useState } from "react";
import { DashboardShell, type NavItem } from "@/components/DashboardShell";
import {
  fetchAttemptsFromSupabase,
  fetchExamsFromSupabase,
} from "@/lib/supabase/dbSync";
import { useExamStore } from "@/store/examStore";

const INSTRUCTOR_NAV: NavItem[] = [
  { label: "Dasbor Guru / Dosen", href: "/instructor", icon: "dashboard" },
  { label: "Manajemen Siswa", href: "/instructor/students", icon: "group" },
  { label: "Exam Builder", href: "/instructor/builder", icon: "build" },
  { label: "Analitik & Hasil", href: "/instructor/analytics", icon: "analytics" },
  { label: "Konsol Pengawas", href: "/proctor", icon: "videocam" },
];

type WidgetId = "kpi" | "item_analysis" | "submissions";

const DEFAULT_WIDGETS: { id: WidgetId; label: string; visible: boolean }[] = [
  { id: "kpi", label: "Ringkasan KPI", visible: true },
  { id: "item_analysis", label: "Item Analysis (Butir Soal)", visible: true },
  { id: "submissions", label: "Daftar Pengumpulan Peserta", visible: true },
];

const LAYOUT_KEY = "arci-analytics-widget-layout";

export function AnalyticsView({ examId }: { examId?: string }) {
  const { exams, attempts, setExams, setAttempts } = useExamStore();
  const [selectedId, setSelectedId] = useState(examId ?? exams[0]?.id ?? "");
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [customizeMode, setCustomizeMode] = useState(false);
  const [widgets, setWidgets] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_WIDGETS;
    try {
      const saved = localStorage.getItem(LAYOUT_KEY);
      if (saved) return JSON.parse(saved) as typeof DEFAULT_WIDGETS;
    } catch {
      // ignore
    }
    return DEFAULT_WIDGETS;
  });

  useEffect(() => {
    fetchExamsFromSupabase().then((rows) => {
      if (rows && rows.length > 0) setExams(rows);
    });
    fetchAttemptsFromSupabase().then((rows) => {
      if (rows) setAttempts(rows);
    });
  }, [setExams, setAttempts]);

  function saveLayout(next = widgets) {
    setWidgets(next);
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
  }

  function moveWidget(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= widgets.length) return;
    const copy = [...widgets];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    saveLayout(copy);
  }

  function toggleWidget(id: WidgetId) {
    const next = widgets.map((w) =>
      w.id === id ? { ...w, visible: !w.visible } : w
    );
    saveLayout(next);
  }

  const exam = exams.find((e) => e.id === selectedId) ?? exams[0];
  const examAttempts = attempts.filter((a) => a.examId === exam?.id);
  const avgScore =
    examAttempts.length > 0
      ? (
          examAttempts.reduce((sum, a) => sum + a.score, 0) /
          examAttempts.length
        ).toFixed(1)
      : "—";

  function downloadCsv() {
    const header = "AttemptID,Student,Score,Correct,Total,SubmittedAt,SHA256\n";
    const rows = examAttempts
      .map(
        (a) =>
          `${a.id},"${a.studentName}",${a.score},${a.correctCount},${a.totalQuestions},"${a.submittedAt}","${a.sha256}"`
      )
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + rows], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `laporan-${exam?.id ?? "ujian"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setExportMsg("File CSV berhasil diunduh.");
    setTimeout(() => setExportMsg(null), 2500);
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
              Analitik Psikometrik &amp; Laporan Hasil
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Data dinamis dengan tata letak widget yang dapat disesuaikan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exam?.id ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-xs font-semibold"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setCustomizeMode((v) => !v)}
              className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold"
            >
              {customizeMode ? "Selesai Atur Layout" : "Atur Widget"}
            </button>
            <button
              type="button"
              onClick={downloadCsv}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
            >
              Unduh CSV / Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-bold"
            >
              Cetak / PDF
            </button>
          </div>
        </div>

        {customizeMode && (
          <div className="p-4 rounded-xl bg-surface-container-low border border-secondary/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-primary">
                Kustomisasi Tata Letak Widget (Tersimpan Otomatis)
              </span>
              <button
                type="button"
                onClick={() => saveLayout(DEFAULT_WIDGETS)}
                className="text-xs font-semibold text-secondary hover:underline"
              >
                Reset Default
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {widgets.map((w, idx) => (
                <div
                  key={w.id}
                  className="p-2.5 rounded-lg bg-surface-container-lowest flex items-center justify-between gap-2 text-xs"
                >
                  <label className="flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={w.visible}
                      onChange={() => toggleWidget(w.id)}
                      className="accent-secondary"
                    />
                    <span>{w.label}</span>
                  </label>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveWidget(idx, -1)}
                      className="px-1.5 py-0.5 rounded bg-surface-container disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === widgets.length - 1}
                      onClick={() => moveWidget(idx, 1)}
                      className="px-1.5 py-0.5 rounded bg-surface-container disabled:opacity-30"
                    >
                      ↓
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {exportMsg && (
          <div className="p-3 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed text-sm font-semibold">
            {exportMsg}
          </div>
        )}

        {widgets
          .filter((w) => w.visible)
          .map((w) => {
            if (w.id === "kpi") {
              return (
                <div
                  key="kpi"
                  className="grid grid-cols-1 sm:grid-cols-3 gap-4"
                >
                  <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
                    <span className="text-xs text-on-surface-variant">
                      Total Pengumpulan
                    </span>
                    <div className="font-display-lg text-primary font-bold mt-1">
                      {examAttempts.length}
                    </div>
                  </div>
                  <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
                    <span className="text-xs text-on-surface-variant">
                      Rata-Rata Skor
                    </span>
                    <div className="font-display-lg text-secondary font-bold mt-1">
                      {avgScore}
                    </div>
                  </div>
                  <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm border border-outline-variant/20">
                    <span className="text-xs text-on-surface-variant">
                      Jumlah Butir Soal
                    </span>
                    <div className="font-display-lg text-on-tertiary-container font-bold mt-1">
                      {exam?.questions.length ?? 0}
                    </div>
                  </div>
                </div>
              );
            }

            if (w.id === "item_analysis") {
              return (
                <section
                  key="item_analysis"
                  className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 overflow-x-auto"
                >
                  <h2 className="font-headline-sm text-primary font-bold mb-4">
                    Item Analysis ({exam?.title})
                  </h2>
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant/40 text-on-surface-variant text-xs uppercase">
                        <th className="py-3 pr-4">Kode</th>
                        <th className="py-3 pr-4">Bagian</th>
                        <th className="py-3 pr-4">Bobot</th>
                        <th className="py-3 pr-4">Akurasi Peserta</th>
                        <th className="py-3">Discrimination (D)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/20">
                      {(exam?.questions ?? []).map((q) => {
                        const correctCount = examAttempts.filter(
                          (a) => a.answers[q.id] === q.correctOption
                        ).length;
                        const pct =
                          examAttempts.length > 0
                            ? Math.round(
                                (correctCount / examAttempts.length) * 100
                              )
                            : 0;
                        let discLabel = "—";
                        if (examAttempts.length >= 2) {
                          const sorted = [...examAttempts].sort(
                            (a, b) => b.score - a.score
                          );
                          const k = Math.max(1, Math.round(sorted.length * 0.27));
                          const upper = sorted.slice(0, k);
                          const lower = sorted.slice(-k);
                          const uRate =
                            upper.filter((a) => a.answers[q.id] === q.correctOption)
                              .length / upper.length;
                          const lRate =
                            lower.filter((a) => a.answers[q.id] === q.correctOption)
                              .length / lower.length;
                          discLabel = (uRate - lRate).toFixed(2);
                        }
                        return (
                          <tr key={q.id}>
                            <td className="py-3 pr-4 font-mono font-bold text-secondary">
                              {q.id}
                            </td>
                            <td className="py-3 pr-4 font-semibold text-primary">
                              {q.section}
                            </td>
                            <td className="py-3 pr-4">{q.points} Poin</td>
                            <td className="py-3 pr-4 font-bold text-on-tertiary-container">
                              {examAttempts.length > 0
                                ? `${pct}%`
                                : "Belum ada data"}
                            </td>
                            <td className="py-3 font-mono text-xs font-bold text-primary">
                              {discLabel}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </section>
              );
            }

            return (
              <section
                key="submissions"
                className="bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-3"
              >
                <h2 className="font-headline-sm text-primary font-bold">
                  Daftar Pengumpulan Peserta ({examAttempts.length})
                </h2>
                {examAttempts.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    Belum ada peserta yang mengumpulkan ujian ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {examAttempts.map((att) => (
                      <div
                        key={att.id}
                        className="p-3 rounded-lg bg-surface-container-low flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <strong className="text-primary">
                            {att.studentName}
                          </strong>{" "}
                          • {att.submittedAt}
                        </div>
                        <span className="font-bold text-secondary">
                          Skor {att.score}/100 ({att.correctCount}/
                          {att.totalQuestions})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
      </div>
    </DashboardShell>
  );
}
