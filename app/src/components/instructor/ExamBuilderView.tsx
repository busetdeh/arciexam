"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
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
  type SubjectItem,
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

export function getClassOptionsForLevel(level: string): { label: string; value: string }[] {
  if (level === "SMP") {
    return [
      { label: "Kelas VII (7)", value: "Kelas VII (7)" },
      { label: "Kelas VIII (8)", value: "Kelas VIII (8)" },
      { label: "Kelas IX (9)", value: "Kelas IX (9)" },
      { label: "Semua Tingkat SMP (VII - IX)", value: "Semua Tingkat SMP (VII - IX)" },
    ];
  }
  if (level === "SMA / SMU") {
    return [
      { label: "Kelas X (10)", value: "Kelas X (10)" },
      { label: "Kelas XI (11)", value: "Kelas XI (11)" },
      { label: "Kelas XII (12)", value: "Kelas XII (12)" },
      { label: "Semua Tingkat SMA (X - XII)", value: "Semua Tingkat SMA (X - XII)" },
    ];
  }
  if (level === "SMK") {
    return [
      { label: "Kelas X (10)", value: "Kelas X (10)" },
      { label: "Kelas XI (11)", value: "Kelas XI (11)" },
      { label: "Kelas XII (12)", value: "Kelas XII (12)" },
      { label: "Kelas XIII (13)", value: "Kelas XIII (13)" },
      { label: "Semua Tingkat SMK (X - XIII)", value: "Semua Tingkat SMK (X - XIII)" },
    ];
  }
  if (level === "Perguruan Tinggi") {
    return [
      { label: "Tingkat I / Tahun 1", value: "Tingkat I / Tahun 1" },
      { label: "Tingkat II / Tahun 2", value: "Tingkat II / Tahun 2" },
      { label: "Tingkat III / Tahun 3", value: "Tingkat III / Tahun 3" },
      { label: "Tingkat IV / Akhir", value: "Tingkat IV / Akhir" },
      { label: "Pascasarjana (S2 / S3)", value: "Pascasarjana (S2 / S3)" },
    ];
  }
  return [
    { label: "Semua Tingkatan", value: "Semua Tingkatan" },
    { label: "Tingkat Awal (Tingkat 1)", value: "Tingkat Awal" },
    { label: "Tingkat Menengah (Tingkat 2)", value: "Tingkat Menengah" },
    { label: "Tingkat Akhir (Tingkat 3)", value: "Tingkat Akhir" },
  ];
}

export function ExamBuilderView({ examId }: { examId?: string }) {
  const { exams, addOrUpdateExam, setExams, subjects, addSubject } = useExamStore();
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
  const [isCustomClass, setIsCustomClass] = useState(() => {
    if (!existing?.className) return false;
    const initialOpts = getClassOptionsForLevel(existing?.level ?? detectedLevel);
    return !initialOpts.some((opt) => opt.value === existing.className);
  });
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

  // Modal State for New Subject Creation
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [newSubName, setNewSubName] = useState("");
  const [newSubCode, setNewSubCode] = useState("");
  const [newSubLevel, setNewSubLevel] = useState(level);
  const [subModalError, setSubModalError] = useState<string | null>(null);

  function handleOpenNewSubjectModal() {
    setNewSubName("");
    setNewSubCode("");
    setNewSubLevel(level === "SMP, SMU/SMK & S1" ? "Semua" : level);
    setSubModalError(null);
    setIsSubjectModalOpen(true);
  }

  function handleSaveNewSubject(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = newSubName.trim();
    if (!trimmedName) {
      setSubModalError("Nama mata pelajaran wajib diisi.");
      return;
    }
    const created = addSubject({
      name: trimmedName,
      code: newSubCode.trim() || undefined,
      level: newSubLevel,
    });
    setSubject(created.name);
    setIsSubjectModalOpen(false);
    setNewSubName("");
    setNewSubCode("");
    setSubModalError(null);
  }

  // Current class options based on active level
  const classOptions = getClassOptionsForLevel(level);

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

            {/* Semester Selection via Radio Buttons */}
            <div>
              <label className="block font-label-md text-on-surface-variant mb-1.5 font-semibold">
                Pilihan Semester
              </label>
              <div className="space-y-1.5">
                {[
                  {
                    val: "Semester 1 (Ganjil)",
                    title: "Semester 1 (Ganjil / Gasal)",
                    desc: "Periode Juli — Desember",
                  },
                  {
                    val: "Semester 2 (Genap)",
                    title: "Semester 2 (Genap)",
                    desc: "Periode Januari — Juni",
                  },
                  {
                    val: "Semester Pendek / Antara",
                    title: "Semester Pendek / Antara",
                    desc: "Periode Remedial / Pengayaan",
                  },
                ].map((item) => {
                  const isSelected = semester === item.val;
                  return (
                    <label
                      key={item.val}
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-all ${
                        isSelected
                          ? "border-secondary bg-secondary-fixed/20 text-on-surface ring-1 ring-secondary"
                          : "border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
                      }`}
                    >
                      <input
                        type="radio"
                        name="semester-radio-group"
                        value={item.val}
                        checked={isSelected}
                        onChange={(e) => setSemester(e.target.value)}
                        className="mt-0.5 w-4 h-4 accent-secondary text-secondary"
                      />
                      <div className="flex-1 min-w-0">
                        <div className={`font-semibold ${isSelected ? "text-primary" : "text-on-surface"}`}>
                          {item.title}
                        </div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5">
                          {item.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Kelas / Tingkat Selection via Dynamic Radio Buttons */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block font-label-md text-on-surface-variant font-semibold">
                  Tingkat / Kelas
                </label>
                <span className="text-[10px] text-secondary font-semibold bg-secondary-fixed/40 px-1.5 py-0.5 rounded">
                  Jenjang: {level}
                </span>
              </div>
              <div className="space-y-1.5">
                {classOptions.map((opt) => {
                  const isSelected = !isCustomClass && className === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-all ${
                        isSelected
                          ? "border-secondary bg-secondary-fixed/20 text-on-surface font-semibold ring-1 ring-secondary"
                          : "border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
                      }`}
                    >
                      <input
                        type="radio"
                        name="class-radio-group"
                        value={opt.value}
                        checked={isSelected}
                        onChange={() => {
                          setIsCustomClass(false);
                          setClassName(opt.value);
                        }}
                        className="w-4 h-4 accent-secondary text-secondary"
                      />
                      <span className={isSelected ? "text-primary font-bold" : "text-on-surface"}>
                        {opt.label}
                      </span>
                    </label>
                  );
                })}

                {/* Custom Class Option */}
                <label
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-all ${
                    isCustomClass
                      ? "border-secondary bg-secondary-fixed/20 text-on-surface font-semibold ring-1 ring-secondary"
                      : "border-outline-variant/30 bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
                  }`}
                >
                  <input
                    type="radio"
                    name="class-radio-group"
                    checked={isCustomClass}
                    onChange={() => setIsCustomClass(true)}
                    className="w-4 h-4 accent-secondary text-secondary"
                  />
                  <span className={isCustomClass ? "text-primary font-bold" : "text-on-surface"}>
                    Kustom Rombel Spesifik...
                  </span>
                </label>

                {isCustomClass && (
                  <div className="pt-1">
                    <input
                      type="text"
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      placeholder="Contoh: VII-A, XII MIPA 1, TI-2024-B"
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs border border-secondary focus:outline-none focus:ring-2 focus:ring-secondary text-on-surface font-semibold"
                      autoFocus
                    />
                    <p className="text-[10px] text-on-surface-variant mt-1">
                      Tuliskan nama kelas atau rombel spesifik untuk ujian ini.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Mata Pelajaran Selection + Add New Subject Modal */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block font-label-md text-on-surface-variant font-semibold">
                  Mata Pelajaran
                </label>
                <button
                  type="button"
                  onClick={handleOpenNewSubjectModal}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-secondary hover:text-primary transition-colors underline"
                >
                  + Tambah Mapel Baru
                </button>
              </div>

              {/* Subject dropdown selector */}
              <div className="space-y-2">
                <select
                  value={subjects.some((s) => s.name === subject) ? subject : subject ? "__custom__" : ""}
                  onChange={(e) => {
                    if (e.target.value === "__add_new__") {
                      handleOpenNewSubjectModal();
                    } else if (e.target.value !== "__custom__") {
                      setSubject(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-secondary border border-outline-variant/30"
                >
                  <option value="">— Pilih dari Bank Mata Pelajaran —</option>
                  {/* Relevant subjects for active level */}
                  <optgroup label={`Relevan untuk ${level}`}>
                    {subjects
                      .filter((s) => s.level === level || s.level === "Semua" || !s.level)
                      .map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name} {s.code ? `(${s.code})` : ""}
                        </option>
                      ))}
                  </optgroup>
                  {/* Other subjects */}
                  <optgroup label="Jenjang Lainnya">
                    {subjects
                      .filter((s) => s.level !== level && s.level !== "Semua" && Boolean(s.level))
                      .map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name} {s.code ? `(${s.code})` : ""} [{s.level}]
                        </option>
                      ))}
                  </optgroup>
                  <option value="__add_new__">+ Buat Mata Pelajaran Baru...</option>
                </select>

                <div className="relative">
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Atau ketik nama mata pelajaran..."
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs focus:outline-none focus:ring-2 focus:ring-secondary"
                  />
                  {subject && (
                    <button
                      type="button"
                      onClick={() => setSubject("")}
                      className="absolute right-2 top-2 text-[10px] text-on-surface-variant hover:text-error"
                      title="Hapus"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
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

      {/* Dialog Modal: Form Penambahan Mata Pelajaran Baru */}
      <Dialog
        open={isSubjectModalOpen}
        onClose={() => setIsSubjectModalOpen(false)}
        className="relative z-50"
      >
        <div className="fixed inset-0 bg-scrim/40 backdrop-blur-sm" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-2xl border border-outline-variant/20 space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
              <div>
                <DialogTitle className="font-headline-sm text-primary font-bold">
                  Tambah Mata Pelajaran Baru
                </DialogTitle>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Mata pelajaran baru akan disimpan ke bank kurikulum &amp; langsung dipilih.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSubjectModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            {subModalError && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                {subModalError}
              </div>
            )}

            <form onSubmit={handleSaveNewSubject} className="space-y-4">
              <div>
                <label className="block font-label-md text-on-surface-variant mb-1 font-semibold text-xs">
                  Nama Mata Pelajaran <span className="text-error">*</span>
                </label>
                <input
                  type="text"
                  value={newSubName}
                  onChange={(e) => {
                    setNewSubName(e.target.value);
                    if (subModalError) setSubModalError(null);
                  }}
                  placeholder="Contoh: Kecerdasan Buatan / Fisika Terapan"
                  className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-sm border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary text-on-surface"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className="block font-label-md text-on-surface-variant mb-1 font-semibold text-xs">
                  Kode Mata Pelajaran (Opsional)
                </label>
                <input
                  type="text"
                  value={newSubCode}
                  onChange={(e) => setNewSubCode(e.target.value.toUpperCase())}
                  placeholder="Contoh: AI-101 / FIS-01"
                  className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-sm font-mono border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary text-on-surface"
                />
              </div>

              <div>
                <label className="block font-label-md text-on-surface-variant mb-1 font-semibold text-xs">
                  Jenjang Relevan
                </label>
                <select
                  value={newSubLevel}
                  onChange={(e) => setNewSubLevel(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg bg-surface-container-low text-xs font-semibold border border-outline-variant/30 text-on-surface"
                >
                  <option value="Semua">Semua Jenjang</option>
                  <option value="SMP">SMP (Sekolah Menengah Pertama)</option>
                  <option value="SMA / SMU">SMA / SMU</option>
                  <option value="SMK">SMK (Kejuruan)</option>
                  <option value="Perguruan Tinggi">Perguruan Tinggi (Diploma/S1/S2)</option>
                </select>
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Mata pelajaran ini akan diprioritaskan saat menyusun ujian pada jenjang tersebut.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-variant/20">
                <button
                  type="button"
                  onClick={() => setIsSubjectModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-primary"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-secondary hover:bg-secondary/90 text-on-secondary text-xs font-bold shadow-sm"
                >
                  Simpan &amp; Terapkan
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>
    </DashboardShell>
  );
}
