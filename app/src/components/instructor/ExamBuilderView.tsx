"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getInstructorNav } from "@/app/instructor/nav";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuthUser } from "@/hooks/useAuthUser";
import { parseQtiImport } from "@/lib/qti";
import {
  fetchExamsFromSupabase,
  syncExamToSupabase,
} from "@/lib/supabase/dbSync";
import {
  type ExamItem,
  type ExamQuestion,
  useExamStore,
} from "@/store/examStore";

export function detectInstitutionLevel(inst?: string | null): string {
  if (!inst) return "SMP";
  const s = inst.toLowerCase();
  if (s.includes("smp") || s.includes("mts") || s.includes("menengah pertama")) return "SMP";
  if (s.includes("smk") || s.includes("mak") || s.includes("kejuruan")) return "SMK";
  if (s.includes("sma") || s.includes("smu") || s.includes("aliyah") || s.includes("ma ")) return "SMA / SMU";
  if (
    s.includes("universitas") ||
    s.includes("institut") ||
    s.includes("politeknik") ||
    s.includes("kampus") ||
    s.includes("fakultas") ||
    s.includes("akademi") ||
    s.includes("perguruan tinggi") ||
    s.includes("stie") ||
    s.includes("stmik")
  ) {
    return "Perguruan Tinggi";
  }
  return "SMP";
}

export function ExamBuilderView({ examId }: { examId?: string }) {
  const { exams, addOrUpdateExam, setExams } = useExamStore();
  const { profile } = useAuthUser(
    "Dr. Ratna Dewi, M.Kom.",
    "NUPTK / NIDN: 0014088702"
  );
  const existing = examId ? exams.find((e) => e.id === examId) : undefined;

  const userEditedLevelRef = useRef(Boolean(existing?.level));
  const detectedLevel = detectInstitutionLevel(profile.institution);

  const [id] = useState(
    () => existing?.id ?? `ex-${Math.floor(400 + Math.random() * 500)}`
  );
  const [title, setTitle] = useState(
    existing?.title ?? "Ujian Baru — Evaluasi Kompetensi"
  );
  const [level, setLevel] = useState(existing?.level ?? detectedLevel);
  const [semester, setSemester] = useState(
    existing?.semester ?? "Semester 1 (Ganjil)"
  );
  const [className, setClassName] = useState(existing?.className ?? "");
  const [subject, setSubject] = useState(existing?.subject ?? "");
  const [duration, setDuration] = useState(existing?.durationMinutes ?? 90);
  const [proctoring, setProctoring] = useState(existing?.proctoring ?? true);
  const [randomize, setRandomize] = useState(existing?.randomize ?? true);
  const [accessCode, setAccessCode] = useState(
    existing?.accessCode ?? "ARCI-NEW"
  );
  const [startsAt, setStartsAt] = useState(
    existing?.startsAt ? existing.startsAt.slice(0, 16) : ""
  );
  const [endsAt, setEndsAt] = useState(
    existing?.endsAt ? existing.endsAt.slice(0, 16) : ""
  );
  const [questions, setQuestions] = useState<ExamQuestion[]>(
    existing?.questions ?? exams[0].questions.slice(0, 3)
  );
  const [newPrompt, setNewPrompt] = useState("");
  const newPromptRef = useRef<HTMLInputElement>(null);
  const [newType, setNewType] = useState<"pilihan-ganda" | "esai" | "numerik">(
    "pilihan-ganda"
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [publishedMsg, setPublishedMsg] = useState<string | null>(null);

  // Auto-adjust level to teacher's institution if this is a new exam and user hasn't explicitly customized it
  useEffect(() => {
    if (!existing && !userEditedLevelRef.current && profile.institution) {
      setLevel(detectInstitutionLevel(profile.institution));
    }
  }, [profile.institution, existing]);

  // A builder opened directly by URL must use the current remote question bank,
  // not only the last Zustand-persisted snapshot in this browser.
  useEffect(() => {
    if (!examId) return;
    let active = true;
    fetchExamsFromSupabase().then((rows) => {
      if (!active || !rows) return;
      setExams(rows);
      const remoteExam = rows.find((item) => item.id === examId);
      if (!remoteExam) return;
      setTitle(remoteExam.title);
      setLevel(remoteExam.level);
      if (remoteExam.semester) setSemester(remoteExam.semester);
      setClassName(remoteExam.className ?? "");
      setSubject(remoteExam.subject ?? "");
      setDuration(remoteExam.durationMinutes);
      setProctoring(remoteExam.proctoring);
      setRandomize(remoteExam.randomize);
      setAccessCode(remoteExam.accessCode);
      setStartsAt(remoteExam.startsAt?.slice(0, 16) ?? "");
      setEndsAt(remoteExam.endsAt?.slice(0, 16) ?? "");
      setQuestions(remoteExam.questions);
    });
    return () => {
      active = false;
    };
  }, [examId, setExams]);

  const moveUp = (idx: number) => {
    if (idx === 0) return;
    const copy = [...questions];
    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
    setQuestions(copy);
  };

  function handleDropQuestion(targetIdx: number) {
    if (dragIdx === null || dragIdx === targetIdx) {
      setDragIdx(null);
      return;
    }
    const copy = [...questions];
    const [moved] = copy.splice(dragIdx, 1);
    copy.splice(targetIdx, 0, moved);
    setQuestions(copy);
    setDragIdx(null);
  }

  function updateQuestion(qId: string, patch: Partial<ExamQuestion>) {
    setQuestions((prev) =>
      prev.map((q) => (q.id === qId ? { ...q, ...patch } : q))
    );
  }

  function updateOption(
    qId: string,
    optId: string,
    field: "title" | "desc",
    value: string
  ) {
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === qId
          ? {
              ...q,
              options: q.options.map((o) =>
                o.id === optId ? { ...o, [field]: value } : o
              ),
            }
          : q
      )
    );
  }

  function deleteQuestion(qId: string) {
    setQuestions((prev) => prev.filter((q) => q.id !== qId));
    if (editingId === qId) setEditingId(null);
  }

  function handleImportQti(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = parseQtiImport(String(reader.result));
        if (imported.length > 0) {
          setQuestions((prev) => [...prev, ...imported]);
          setPublishedMsg(
            `${imported.length} soal berhasil diimpor dari QTI 2.1 (XML/JSON).`
          );
        } else {
          setValidationError("Tidak ada butir soal yang ditemukan di berkas QTI.");
        }
      } catch {
        setValidationError("Format berkas QTI 2.1 XML/JSON tidak valid.");
      }
    };
    reader.readAsText(file);
  }

  function handleAddQuestion() {
    const text = newPrompt.trim();
    if (!text) {
      setValidationError("Tulis pertanyaan terlebih dahulu sebelum menambahkan soal.");
      newPromptRef.current?.focus();
      return;
    }
    setValidationError(null);
    const qId = `Q-${Date.now().toString(36)}`;
    setQuestions((prev) => [
      ...prev,
      {
        id: qId,
        type: newType,
        section: "BAGIAN TAMBAHAN",
        prompt: text,
        points: 20,
        correctOption: newType === "pilihan-ganda" ? "A" : "",
        options:
          newType === "pilihan-ganda"
            ? [
                { id: "A", title: "Opsi A (Benar)", desc: "Jawaban tepat" },
                { id: "B", title: "Opsi B", desc: "Alternatif 2" },
                { id: "C", title: "Opsi C", desc: "Alternatif 3" },
                { id: "D", title: "Opsi D", desc: "Alternatif 4" },
              ]
            : [],
      },
    ]);
    setNewPrompt("");
    setEditingId(qId);
  }

  async function saveExam(status: "Draft" | "Published") {
    setValidationError(null);
    setPublishedMsg(null);

    if (!title.trim()) {
      setValidationError("Judul ujian tidak boleh kosong.");
      return;
    }
    if (duration <= 0) {
      setValidationError("Durasi ujian harus lebih dari 0 menit.");
      return;
    }
    if (questions.length === 0) {
      setValidationError("Minimal harus terdapat 1 butir soal.");
      return;
    }
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      setValidationError(
        "Batas akhir jadwal harus lebih lambat daripada jadwal mulai."
      );
      return;
    }

    const payload: ExamItem = {
      id,
      title,
      level,
      semester,
      className: className.trim(),
      subject: subject.trim(),
      institution: profile.institution || existing?.institution,
      scheduleLabel: `${semester} • ${status === "Published" ? "TERJADWAL • AKTIF" : "DRAFT"}`,
      durationMinutes: duration,
      proctoring,
      randomize,
      accessCode,
      startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
      endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
      status,
      questions,
    };
    addOrUpdateExam(payload);
    const synced = await syncExamToSupabase(
      payload,
      profile.isDemo ? undefined : profile.id
    );
    setPublishedMsg(
      status === "Published"
        ? `Ujian "${title}" diterbitkan${
            synced ? " & tersinkron ke Supabase DB" : ""
          }! Kini muncul di Dasbor Peserta (/student/exam/${id}).`
        : `Draft "${title}" tersimpan.`
    );
  }

  return (
    <DashboardShell
      roleLabel="Exam Builder"
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={getInstructorNav(profile)}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
              Exam Builder ({id})
            </h1>
            <p className="font-body-md text-on-surface-variant">
              Susun butir soal, atur parameter ujian, dan terbitkan langsung ke
              portal peserta.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => saveExam("Draft")}
              className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-label-lg text-xs font-bold"
            >
              Simpan Draft
            </button>
            <button
              type="button"
              onClick={() => saveExam("Published")}
              className="px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-lg text-xs font-bold"
            >
              Terbitkan Ujian
            </button>
          </div>
        </div>

        {validationError && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-sm font-semibold">
            {validationError}
          </div>
        )}

        {publishedMsg && (
          <div className="p-4 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold">{publishedMsg}</span>
            <Link
              href={`/student/exam/${id}`}
              className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold"
            >
              Pratinjau Sesi →
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Question List */}
          <section className="lg:col-span-8 bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline-sm text-primary font-bold">
                Daftar Butir Soal ({questions.length})
              </h2>
              <label className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold cursor-pointer">
                Impor QTI 2.1 (XML/JSON)
                <input
                  type="file"
                  accept=".xml,.json,application/xml,text/xml,application/json"
                  onChange={handleImportQti}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                value={newType}
                onChange={(e) =>
                  setNewType(
                    e.target.value as "pilihan-ganda" | "esai" | "numerik"
                  )
                }
                aria-label="Tipe soal baru"
                className="px-3 py-2 rounded-lg bg-surface-container-low text-xs font-semibold"
              >
                <option value="pilihan-ganda">Pilihan Ganda</option>
                <option value="numerik">Numerik</option>
                <option value="esai">Esai</option>
              </select>
              <input
                ref={newPromptRef}
                type="text"
                value={newPrompt}
                onChange={(e) => {
                  setNewPrompt(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="Ketik pertanyaan baru..."
                className="flex-1 min-w-[200px] px-3.5 py-2 rounded-lg bg-surface-container-low text-sm focus:outline-none focus:ring-2 focus:ring-secondary"
              />
              <button
                type="button"
                onClick={handleAddQuestion}
                className="px-4 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-bold shrink-0"
              >
                + Tambah Soal
              </button>
            </div>

            <div className="space-y-3">
              {questions.map((q, idx) => {
                const isEditing = editingId === q.id;
                return (
                  <div
                    key={q.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropQuestion(idx)}
                    className={`p-4 rounded-xl bg-surface-container-low space-y-3 transition-opacity ${
                      dragIdx === idx ? "opacity-60 ring-2 ring-secondary" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-secondary">
                            #{idx + 1}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-surface-container-lowest text-[11px] font-semibold">
                            {q.section}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed text-[10px] font-bold uppercase">
                            {q.type ?? "pilihan-ganda"}
                          </span>
                        </div>
                        <div className="font-body-md text-primary font-medium mt-1 line-clamp-2">
                          {q.prompt}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2.5 py-1 rounded bg-secondary-fixed text-on-secondary-fixed text-xs font-bold">
                          {q.points} Poin
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingId(isEditing ? null : q.id)
                          }
                          aria-label={`Edit soal ${idx + 1}`}
                          className="px-2.5 py-1.5 rounded bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold"
                        >
                          {isEditing ? "Tutup" : "Edit"}
                        </button>
                        <button
                          type="button"
                          onClick={() => moveUp(idx)}
                          disabled={idx === 0}
                          aria-label={`Naikkan soal ${idx + 1}`}
                          className="p-1.5 rounded bg-surface-container hover:bg-surface-container-high disabled:opacity-40"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            arrow_upward
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteQuestion(q.id)}
                          aria-label={`Hapus soal ${idx + 1}`}
                          className="p-1.5 rounded bg-error-container text-on-error-container hover:opacity-80"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            delete
                          </span>
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="pt-3 border-t border-outline-variant/25 space-y-3 bg-surface-container-lowest p-4 rounded-xl">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                              Bagian / Topik
                            </label>
                            <input
                              type="text"
                              value={q.section}
                              onChange={(e) =>
                                updateQuestion(q.id, { section: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                              Tipe Soal
                            </label>
                            <select
                              value={q.type ?? "pilihan-ganda"}
                              onChange={(e) =>
                                updateQuestion(q.id, {
                                  type: e.target.value as
                                    | "pilihan-ganda"
                                    | "esai"
                                    | "numerik",
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low text-xs"
                            >
                              <option value="pilihan-ganda">Pilihan Ganda</option>
                              <option value="numerik">Numerik</option>
                              <option value="esai">Esai</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                              Bobot Poin
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={q.points}
                              onChange={(e) =>
                                updateQuestion(q.id, {
                                  points: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                            Pertanyaan
                          </label>
                          <textarea
                            rows={2}
                            value={q.prompt}
                            onChange={(e) =>
                              updateQuestion(q.id, { prompt: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs"
                          />
                        </div>

                        {(q.type ?? "pilihan-ganda") === "pilihan-ganda" ? (
                          <div className="space-y-2">
                            <div className="text-[11px] font-bold text-on-surface-variant">
                              Opsi Jawaban &amp; Kunci (Pilih Radio Kunci Jawaban)
                            </div>
                            {q.options.map((opt) => (
                              <div
                                key={opt.id}
                                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                              >
                                <label className="sm:col-span-1 flex items-center gap-1 text-xs font-bold text-primary cursor-pointer">
                                  <input
                                    type="radio"
                                    name={`correct-${q.id}`}
                                    checked={q.correctOption === opt.id}
                                    onChange={() =>
                                      updateQuestion(q.id, {
                                        correctOption: opt.id,
                                      })
                                    }
                                    className="accent-secondary"
                                  />
                                  {opt.id}
                                </label>
                                <input
                                  type="text"
                                  value={opt.title}
                                  onChange={(e) =>
                                    updateOption(q.id, opt.id, "title", e.target.value)
                                  }
                                  placeholder={`Judul Opsi ${opt.id}`}
                                  className="sm:col-span-5 px-2.5 py-1.5 rounded-lg bg-surface-container-low text-xs"
                                />
                                <input
                                  type="text"
                                  value={opt.desc}
                                  onChange={(e) =>
                                    updateOption(q.id, opt.id, "desc", e.target.value)
                                  }
                                  placeholder="Keterangan opsi"
                                  className="sm:col-span-6 px-2.5 py-1.5 rounded-lg bg-surface-container-low text-xs"
                                />
                              </div>
                            ))}
                          </div>
                        ) : q.type === "numerik" ? (
                          <div>
                            <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                              Kunci Jawaban Numerik
                            </label>
                            <input
                              type="text"
                              value={q.correctOption}
                              onChange={(e) =>
                                updateQuestion(q.id, {
                                  correctOption: e.target.value,
                                })
                              }
                              placeholder="Contoh: 42"
                              className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low text-xs font-mono"
                            />
                          </div>
                        ) : (
                          <div className="text-xs text-on-surface-variant italic">
                            Soal esai dinilai secara manual oleh Guru / Dosen.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Exam Settings */}
          <aside className="lg:col-span-4 bg-surface-container-lowest rounded-xl p-6 shadow-sm border border-outline-variant/20 space-y-4">
            <h2 className="font-headline-sm text-primary font-bold">
              Pengaturan Ujian
            </h2>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Judul Ujian
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-sm focus:outline-none focus:ring-2 focus:ring-secondary"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-label-md text-on-surface-variant">
                  Jenjang Pendidikan
                </label>
                {profile.institution && (
                  <span className="text-[10px] text-secondary font-semibold bg-secondary-fixed/50 px-1.5 py-0.5 rounded">
                    Otomatis: {detectInstitutionLevel(profile.institution)}
                  </span>
                )}
              </div>
              <select
                value={level}
                onChange={(e) => {
                  userEditedLevelRef.current = true;
                  setLevel(e.target.value);
                }}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-sm font-semibold"
              >
                <option value="SMP">SMP (Sekolah Menengah Pertama / MTs)</option>
                <option value="SMA / SMU">SMA / SMU (Sekolah Menengah Atas / MA)</option>
                <option value="SMK">SMK (Sekolah Menengah Kejuruan / MAK)</option>
                <option value="Perguruan Tinggi">Perguruan Tinggi (Diploma / S1 / S2)</option>
                <option value="SMP, SMU/SMK & S1">Semua Jenjang (Lintas Institusi)</option>
              </select>
              {profile.institution && (
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Disesuaikan otomatis dengan instansi Anda: <strong>{profile.institution}</strong>
                </p>
              )}
            </div>

            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Pilihan Semester
              </label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-sm font-semibold"
              >
                <option value="Semester 1 (Ganjil)">Semester 1 (Ganjil / Gasal)</option>
                <option value="Semester 2 (Genap)">Semester 2 (Genap)</option>
                <option value="Semester Pendek / Antara">Semester Pendek / Antara</option>
              </select>
            </div>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Kelas
              </label>
              <input
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="Contoh: XII IPA 1 / Semester 2"
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-sm"
              />
            </div>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Mata Pelajaran
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Contoh: Algoritma & Struktur Data"
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-sm"
              />
            </div>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Durasi Total (Menit)
              </label>
              <input
                type="number"
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low"
              />
            </div>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Kode Akses Peserta
              </label>
              <input
                type="text"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low font-mono"
              />
            </div>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Jadwal Mulai (Opsional)
              </label>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-xs"
              />
            </div>
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1">
                Batas Akhir Jadwal (Opsional)
              </label>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-xs"
              />
            </div>
            <label className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low cursor-pointer">
              <span className="text-sm font-semibold">
                Aktifkan AI Proctoring
              </span>
              <input
                type="checkbox"
                checked={proctoring}
                onChange={(e) => setProctoring(e.target.checked)}
                className="w-4 h-4 accent-secondary"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low cursor-pointer">
              <span className="text-sm font-semibold">
                Acak Urutan Soal &amp; Opsi
              </span>
              <input
                type="checkbox"
                checked={randomize}
                onChange={(e) => setRandomize(e.target.checked)}
                className="w-4 h-4 accent-secondary"
              />
            </label>
          </aside>
        </div>
      </div>
    </DashboardShell>
  );
}
