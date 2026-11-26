"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { calculateEndsAt, toLocalDatetimeInputString } from "@/lib/schedule";
import {
  parseQuestionsFromCsv,
  parseQuestionsFromWorkbook,
  downloadQuestionTemplateCsv,
  downloadQuestionTemplateExcel,
} from "@/lib/csvQuestions";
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
  const router = useRouter();
  const { exams, addOrUpdateExam, setExams, subjects, addSubject } = useExamStore();
  const { profile } = useAuthUser(
    "Dr. Ratna Dewi, M.Kom.",
    "NUPTK / NIDN: 0014088702"
  );
  const existing = examId ? exams.find((e) => e.id === examId) : undefined;

  const userEditedLevelRef = useRef(Boolean(existing?.level));
  const detectedLevel = detectInstitutionLevel(profile.institution);

  // Stepper state: 1: Identitas & Kelas, 2: Sesi & Keamanan, 3: Butir Soal, 4: Verifikasi & Terbitkan
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

  const [id, setId] = useState(() => existing?.id ?? "ex-new");

  useEffect(() => {
    if (!existing?.id && id === "ex-new") {
      setId(`ex-${Math.floor(400 + Math.random() * 500)}`);
    }
  }, [existing?.id, id]);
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
  const initialStartsAt = toLocalDatetimeInputString(existing?.startsAt);
  const initialDuration = existing?.durationMinutes ?? 90;
  const initialEndsAt = existing?.endsAt
    ? toLocalDatetimeInputString(existing.endsAt)
    : initialStartsAt && initialDuration > 0
    ? calculateEndsAt(initialStartsAt, initialDuration)
    : "";

  const [startsAt, setStartsAt] = useState(initialStartsAt);
  const [endsAt, setEndsAt] = useState(initialEndsAt);
  const [autoEndsAt, setAutoEndsAt] = useState(
    !existing?.endsAt ||
      (initialStartsAt &&
        calculateEndsAt(initialStartsAt, initialDuration) ===
          toLocalDatetimeInputString(existing?.endsAt))
  );
  const [questions, setQuestions] = useState<ExamQuestion[]>(
    existing?.questions ?? []
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [publishedMsg, setPublishedMsg] = useState<string | null>(null);

  // Modal State for New Question Creation (Dialog Pop-up)
  const [isAddQuestionModalOpen, setIsAddQuestionModalOpen] = useState(false);
  const [modalPrompt, setModalPrompt] = useState("");
  const [modalType, setModalType] = useState<"pilihan-ganda" | "esai" | "numerik">(
    "pilihan-ganda"
  );
  const [modalPoints, setModalPoints] = useState(20);
  const [modalCorrect, setModalCorrect] = useState("A");
  const [modalOptions, setModalOptions] = useState([
    { id: "A", title: "", desc: "" },
    { id: "B", title: "", desc: "" },
    { id: "C", title: "", desc: "" },
    { id: "D", title: "", desc: "" },
  ]);
  const [modalError, setModalError] = useState<string | null>(null);

  function handleOpenAddQuestionModal() {
    setModalPrompt("");
    setModalType("pilihan-ganda");
    setModalPoints(20);
    setModalCorrect("A");
    setModalOptions([
      { id: "A", title: "", desc: "" },
      { id: "B", title: "", desc: "" },
      { id: "C", title: "", desc: "" },
      { id: "D", title: "", desc: "" },
    ]);
    setModalError(null);
    setIsAddQuestionModalOpen(true);
  }

  function handleSaveNewQuestion(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = modalPrompt.trim();
    if (!trimmed) {
      setModalError("Teks pertanyaan tidak boleh kosong.");
      return;
    }
    const qId = `Q-${Date.now().toString(36)}`;
    const newQ: ExamQuestion = {
      id: qId,
      section: "BAGIAN UTAMA",
      prompt: trimmed,
      type: modalType,
      points: Number(modalPoints) || 10,
      correctOption:
        modalType === "pilihan-ganda"
          ? modalCorrect
          : modalType === "numerik"
          ? modalCorrect.trim()
          : "",
      options:
        modalType === "pilihan-ganda"
          ? modalOptions.map((opt) => ({
              ...opt,
              title: opt.title.trim() || `Opsi ${opt.id}`,
            }))
          : [],
    };
    const updated = [...questions, newQ];
    setQuestions(updated);
    setIsAddQuestionModalOpen(false);
    setModalError(null);
    setPublishedMsg("Butir soal baru berhasil ditambahkan.");

    // Sync to store and database immediately if editing an existing exam
    const targetId = examId || id;
    const baseExam = exams.find((e) => e.id === targetId) || existing;
    if (baseExam) {
      const updatedExam: ExamItem = {
        ...baseExam,
        questions: updated,
      };
      addOrUpdateExam(updatedExam);
      syncExamToSupabase(updatedExam, profile.isDemo ? undefined : profile.id);
    }
  }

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

  function generateRandomToken() {
    const prefixes = ["ARCI", "EXAM", "EVAL", "CBT", "TEST"];
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    const code = Math.floor(1000 + Math.random() * 9000);
    setAccessCode(`${prefix}-${code}`);
  }

  // Automatic calculation of endsAt based on startsAt + duration
  function handleDurationChange(newDuration: number) {
    setDuration(newDuration);
    if (startsAt && newDuration > 0) {
      const autoEnd = calculateEndsAt(startsAt, newDuration);
      if (autoEnd) {
        setEndsAt(autoEnd);
        setAutoEndsAt(true);
      }
    }
  }

  function handleStartsAtChange(newStartsAt: string) {
    setStartsAt(newStartsAt);
    if (newStartsAt && duration > 0) {
      const autoEnd = calculateEndsAt(newStartsAt, duration);
      if (autoEnd) {
        setEndsAt(autoEnd);
        setAutoEndsAt(true);
      }
    }
  }

  // Reactive effect to keep endsAt synchronized automatically whenever startsAt or duration changes
  useEffect(() => {
    if (autoEndsAt && startsAt && duration > 0) {
      const autoEnd = calculateEndsAt(startsAt, duration);
      if (autoEnd && autoEnd !== endsAt) {
        setEndsAt(autoEnd);
      }
    }
  }, [startsAt, duration, autoEndsAt, endsAt]);

  // Current class options based on active level
  const classOptions = getClassOptionsForLevel(level);

  // Auto-adjust level to teacher's institution if this is a new exam and user hasn't explicitly customized it
  useEffect(() => {
    if (!existing && !userEditedLevelRef.current && profile.institution) {
      setLevel(detectInstitutionLevel(profile.institution));
    }
  }, [profile.institution, existing]);

  // A builder opened directly by URL must use the current remote question bank
  useEffect(() => {
    let active = true;
    fetchExamsFromSupabase().then((rows) => {
      if (!active || !rows) return;
      setExams(rows);
      if (!examId) return;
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
      const localStartsAt = toLocalDatetimeInputString(remoteExam.startsAt);
      const localEndsAt = remoteExam.endsAt
        ? toLocalDatetimeInputString(remoteExam.endsAt)
        : localStartsAt && remoteExam.durationMinutes > 0
        ? calculateEndsAt(localStartsAt, remoteExam.durationMinutes)
        : "";

      setStartsAt(localStartsAt);
      setEndsAt(localEndsAt);
      setAutoEndsAt(
        !remoteExam.endsAt ||
          (localStartsAt &&
            calculateEndsAt(localStartsAt, remoteExam.durationMinutes) === localEndsAt)
      );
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

  const moveDown = (idx: number) => {
    if (idx === questions.length - 1) return;
    const copy = [...questions];
    [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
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
    const updated = questions.filter((q) => q.id !== qId);
    setQuestions(updated);
    if (editingId === qId) setEditingId(null);
    setPublishedMsg("Butir soal berhasil dihapus.");

    // Sync to store and database immediately if editing an existing exam
    const targetId = examId || id;
    const baseExam = exams.find((e) => e.id === targetId) || existing;
    if (baseExam) {
      const updatedExam: ExamItem = {
        ...baseExam,
        questions: updated,
      };
      addOrUpdateExam(updatedExam);
      syncExamToSupabase(updatedExam, profile.isDemo ? undefined : profile.id);
    }
  }

  function duplicateQuestion(q: ExamQuestion) {
    const newQ: ExamQuestion = {
      ...q,
      id: `Q-${Date.now().toString(36)}`,
      prompt: `${q.prompt} (Salinan)`,
      options: q.options.map((opt) => ({ ...opt })),
    };
    const updated = [...questions, newQ];
    setQuestions(updated);
    setEditingId(newQ.id);

    const targetId = examId || id;
    const baseExam = exams.find((e) => e.id === targetId) || existing;
    if (baseExam) {
      const updatedExam: ExamItem = {
        ...baseExam,
        questions: updated,
      };
      addOrUpdateExam(updatedExam);
      syncExamToSupabase(updatedExam, profile.isDemo ? undefined : profile.id);
    }
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const fname = file.name.toLowerCase();

    if (fname.endsWith(".xlsx") || fname.endsWith(".xls")) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const buffer = reader.result as ArrayBuffer;
          const imported = parseQuestionsFromWorkbook(buffer);
          if (imported.length > 0) {
            setQuestions((prev) => {
              const next = [...prev, ...imported];
              const targetId = examId || id;
              const baseExam = exams.find((e) => e.id === targetId) || existing;
              if (baseExam) {
                const updatedExam: ExamItem = { ...baseExam, questions: next };
                addOrUpdateExam(updatedExam);
                syncExamToSupabase(updatedExam, profile.isDemo ? undefined : profile.id);
              }
              return next;
            });
            setPublishedMsg(
              `${imported.length} butir soal berhasil diimpor dari file Excel (${file.name})!`
            );
            setValidationError(null);
          } else {
            setValidationError("Tidak ada butir soal yang valid ditemukan di file Excel.");
          }
        } catch {
          setValidationError("Gagal membaca file Excel. Pastikan format kolom sesuai template.");
        }
      };
      reader.readAsArrayBuffer(file);
      e.target.value = "";
      return;
    }

    // Read as text for CSV, TXT, XML, JSON
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result);
        let imported: ExamQuestion[] = [];

        if (fname.endsWith(".csv") || fname.endsWith(".txt")) {
          imported = parseQuestionsFromCsv(text);
        } else if (fname.endsWith(".xml") || fname.endsWith(".json")) {
          imported = parseQtiImport(text);
        } else {
          // Auto detect format
          if (text.includes("<assessmentItem") || text.includes("<qti-")) {
            imported = parseQtiImport(text);
          } else {
            imported = parseQuestionsFromCsv(text);
          }
        }

        if (imported.length > 0) {
          setQuestions((prev) => {
            const next = [...prev, ...imported];
            const targetId = examId || id;
            const baseExam = exams.find((e) => e.id === targetId) || existing;
            if (baseExam) {
              const updatedExam: ExamItem = { ...baseExam, questions: next };
              addOrUpdateExam(updatedExam);
              syncExamToSupabase(updatedExam, profile.isDemo ? undefined : profile.id);
            }
            return next;
          });
          setPublishedMsg(
            `${imported.length} butir soal berhasil diimpor dari ${file.name}!`
          );
          setValidationError(null);
        } else {
          setValidationError(
            `Tidak ada butir soal yang berhasil diproses dari ${file.name}. Silakan gunakan template CSV/Excel yang disediakan.`
          );
        }
      } catch {
        setValidationError("Format berkas tidak valid atau rusak.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  async function saveExam(status: "Draft" | "Published") {
    setValidationError(null);
    setPublishedMsg(null);

    if (!title.trim()) {
      setValidationError("Judul ujian tidak boleh kosong (Langkah 1).");
      setCurrentStep(1);
      return;
    }
    if (duration <= 0) {
      setValidationError("Durasi ujian harus lebih dari 0 menit (Langkah 2).");
      setCurrentStep(2);
      return;
    }
    if (questions.length === 0) {
      setValidationError("Minimal harus terdapat 1 butir soal sebelum diterbitkan (Langkah 3).");
      setCurrentStep(3);
      return;
    }
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      setValidationError(
        "Batas akhir jadwal harus lebih lambat daripada jadwal mulai (Langkah 2)."
      );
      setCurrentStep(2);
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
        ? `Ujian "${title}" berhasil diterbitkan${
            synced ? " & tersinkron ke Supabase DB" : ""
          }! Kode Akses: ${accessCode}`
        : `Draft ujian "${title}" berhasil disimpan.`
    );
  }

  const totalPoints = questions.reduce((acc, q) => acc + (q.points || 0), 0);

  // Pre-flight validation checklist for Step 4
  const preflightChecks = [
    {
      title: "Judul Ujian",
      ready: Boolean(title.trim()),
      detail: title.trim() || "Belum diisi",
      step: 1 as const,
    },
    {
      title: "Jenjang & Semester",
      ready: Boolean(level && semester),
      detail: `${level} • ${semester}`,
      step: 1 as const,
    },
    {
      title: "Kelas & Mata Pelajaran",
      ready: Boolean(className && subject),
      detail: `${className || "Belum dipilih"} • ${subject || "Belum dipilih"}`,
      step: 1 as const,
    },
    {
      title: "Durasi Pengerjaan",
      ready: duration > 0,
      detail: `${duration} Menit`,
      step: 2 as const,
    },
    {
      title: "Kode Akses Peserta (Token)",
      ready: Boolean(accessCode.trim()),
      detail: accessCode.trim() || "Belum diatur",
      step: 2 as const,
    },
    {
      title: "Butir Soal & Kunci Jawaban",
      ready: questions.length > 0,
      detail: `${questions.length} Butir Soal (${totalPoints} Poin)`,
      step: 3 as const,
    },
  ];

  const allChecksReady = preflightChecks.every((c) => c.ready);

  return (
    <DashboardShell
      roleLabel="Exam Builder"
      userName={profile.fullName}
      userMeta={profile.institution}
      navItems={getInstructorNav(profile)}
    >
      <div className="space-y-6">
        {/* Top Header & Fast Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant/20 pb-4">
          <div className="space-y-1">
            <Link
              href="/instructor/builder"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary hover:text-primary transition-colors pb-1"
            >
              ← Kembali ke Daftar Ujian
            </Link>
            <div className="flex items-center gap-2">
              <h1 className="font-headline-lg text-headline-lg-mobile sm:text-headline-lg text-primary font-bold">
                Alur Pembuatan Ujian
              </h1>
              <span className="text-xs font-mono font-bold bg-secondary-fixed text-on-secondary-fixed px-2 py-0.5 rounded">
                {id}
              </span>
            </div>
            <p className="font-body-md text-on-surface-variant text-xs sm:text-sm">
              Panduan 4 langkah mudah untuk guru menyusun soal, mengatur sesi, dan mempublikasikan ujian.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {exams.length > 0 && (
              <div className="flex items-center gap-1.5 mr-2">
                <span className="text-xs font-semibold text-on-surface-variant hidden sm:inline">
                  Pilih Ujian:
                </span>
                <select
                  value={examId ?? "new"}
                  onChange={(e) => {
                    if (e.target.value === "new") {
                      router.push("/instructor/builder");
                    } else {
                      router.push(`/instructor/builder/${e.target.value}`);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-surface-container text-xs font-semibold text-primary border border-outline-variant/30"
                >
                  <option value="new">+ Buat Ujian Baru</option>
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title} ({ex.questions.length} Soal)
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => saveExam("Draft")}
              className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-label-lg text-xs font-bold transition-colors"
            >
              Simpan Draft
            </button>
            <button
              type="button"
              onClick={() => saveExam("Published")}
              className="px-5 py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-lg text-xs font-bold shadow-sm transition-colors"
            >
              Terbitkan Ujian Sekarang 🚀
            </button>
          </div>
        </div>

        {validationError && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 shadow-sm">
            <span>⚠️ {validationError}</span>
            <button
              type="button"
              onClick={() => setValidationError(null)}
              className="text-xs underline hover:opacity-80"
            >
              Tutup
            </button>
          </div>
        )}

        {publishedMsg && (
          <div className="p-4 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <span className="text-xs sm:text-sm font-semibold">✅ {publishedMsg}</span>
            <div className="flex items-center gap-2">
              <Link
                href={`/student/exam/${id}`}
                className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors"
              >
                Pratinjau Sesi Peserta →
              </Link>
            </div>
          </div>
        )}

        {/* 4-Step Interactive Stepper Bar */}
        <nav aria-label="Alur pembuatan ujian" className="bg-surface-container-lowest rounded-2xl p-2.5 sm:p-3 border border-outline-variant/20 shadow-sm">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {[
              {
                step: 1 as const,
                title: "1. Identitas & Kelas",
                desc: "Judul, Mapel, Semester",
                icon: "📝",
              },
              {
                step: 2 as const,
                title: "2. Sesi & Keamanan",
                desc: "Durasi, Token, Proctoring",
                icon: "⏱️",
              },
              {
                step: 3 as const,
                title: `3. Butir Soal (${questions.length})`,
                desc: `${totalPoints} Poin Total`,
                icon: "📚",
              },
              {
                step: 4 as const,
                title: "4. Verifikasi & Terbitkan",
                desc: allChecksReady ? "Siap Terbit ✨" : "Periksa Kelengkapan",
                icon: "🚀",
              },
            ].map((item) => {
              const isActive = currentStep === item.step;
              const isPassed = currentStep > item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setCurrentStep(item.step)}
                  className={`text-left p-3 rounded-xl transition-all border ${
                    isActive
                      ? "bg-secondary-fixed/20 border-secondary ring-2 ring-secondary/30 shadow-sm"
                      : isPassed
                      ? "bg-surface-container-low border-secondary/30 hover:bg-surface-container"
                      : "bg-surface-container-lowest border-outline-variant/20 hover:bg-surface-container-low"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-base">{item.icon}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        isActive
                          ? "bg-secondary text-on-secondary"
                          : isPassed
                          ? "bg-tertiary-fixed text-on-tertiary-fixed"
                          : "bg-surface-container text-on-surface-variant"
                      }`}
                    >
                      {isPassed ? "✓ Selesai" : `Langkah ${item.step}`}
                    </span>
                  </div>
                  <div
                    className={`font-semibold text-xs mt-1.5 ${
                      isActive ? "text-primary font-bold" : "text-on-surface"
                    }`}
                  >
                    {item.title}
                  </div>
                  <div className="text-[11px] text-on-surface-variant truncate">
                    {item.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </nav>

        {/* STEP 1: IDENTITAS UJIAN & SASARAN KELAS */}
        {currentStep === 1 && (
          <section className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-sm border border-outline-variant/20 space-y-6">
            <div className="border-b border-outline-variant/20 pb-4">
              <span className="text-xs font-bold text-secondary uppercase tracking-wider">
                Langkah 1 dari 4
              </span>
              <h2 className="font-headline-sm text-primary font-bold text-lg sm:text-xl">
                Identitas Ujian &amp; Sasaran Siswa
              </h2>
              <p className="text-xs sm:text-sm text-on-surface-variant">
                Tentukan informasi dasar ujian, jenjang, semester, dan rombongan belajar yang berhak mengikuti asesmen.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Judul Ujian */}
              <div className="md:col-span-2">
                <label className="block font-label-md text-on-surface-variant mb-1 font-semibold text-xs sm:text-sm">
                  Judul Ujian <span className="text-error">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Asesmen Sumatif Matematika & Logika Digital"
                  className="w-full px-4 py-2.5 rounded-xl bg-surface-container-low text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-secondary border border-outline-variant/30"
                />
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Judul ini akan menjadi nama utama pada kartu ujian di dasbor siswa.
                </p>
              </div>

              {/* Jenjang Pendidikan */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-label-md text-on-surface-variant font-semibold text-xs sm:text-sm">
                    Jenjang Pendidikan
                  </label>
                  {profile.institution && (
                    <span className="text-[10px] text-secondary font-semibold bg-secondary-fixed/50 px-2 py-0.5 rounded-full">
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
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs sm:text-sm font-semibold border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary"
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

              {/* Mata Pelajaran Selection + Add New Subject Modal */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-label-md text-on-surface-variant font-semibold text-xs sm:text-sm">
                    Mata Pelajaran <span className="text-error">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleOpenNewSubjectModal}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-secondary hover:text-primary transition-colors underline"
                  >
                    + Tambah Mapel Baru
                  </button>
                </div>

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
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-secondary border border-outline-variant/30"
                  >
                    <option value="">— Pilih dari Bank Mata Pelajaran —</option>
                    <optgroup label={`Relevan untuk ${level}`}>
                      {subjects
                        .filter((s) => s.level === level || s.level === "Semua" || !s.level)
                        .map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name} {s.code ? `(${s.code})` : ""}
                          </option>
                        ))}
                    </optgroup>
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
                      className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low text-xs focus:outline-none focus:ring-2 focus:ring-secondary border border-outline-variant/20"
                    />
                    {subject && (
                      <button
                        type="button"
                        onClick={() => setSubject("")}
                        className="absolute right-3 top-2 text-[10px] text-on-surface-variant hover:text-error"
                        title="Hapus"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Semester Selection via Radio Buttons */}
              <div>
                <label className="block font-label-md text-on-surface-variant mb-1.5 font-semibold text-xs sm:text-sm">
                  Pilihan Semester <span className="text-error">*</span>
                </label>
                <div className="space-y-2">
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
                        className={`flex items-start gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                          isSelected
                            ? "border-secondary bg-secondary-fixed/20 text-on-surface ring-2 ring-secondary/30 shadow-sm"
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
                  <label className="block font-label-md text-on-surface-variant font-semibold text-xs sm:text-sm">
                    Tingkat / Kelas <span className="text-error">*</span>
                  </label>
                  <span className="text-[10px] text-secondary font-semibold bg-secondary-fixed/40 px-2 py-0.5 rounded">
                    Jenjang: {level}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {classOptions.map((opt) => {
                    const isSelected = !isCustomClass && className === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                          isSelected
                            ? "border-secondary bg-secondary-fixed/20 text-on-surface font-semibold ring-2 ring-secondary/30 shadow-sm"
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
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                      isCustomClass
                        ? "border-secondary bg-secondary-fixed/20 text-on-surface font-semibold ring-2 ring-secondary/30 shadow-sm"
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
                        className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low text-xs border border-secondary focus:outline-none focus:ring-2 focus:ring-secondary text-on-surface font-semibold"
                        autoFocus
                      />
                      <p className="text-[10px] text-on-surface-variant mt-1">
                        Tuliskan nama kelas atau rombel spesifik untuk membedakan target ujian.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Stepper Footer Action */}
            <div className="flex items-center justify-end pt-4 border-t border-outline-variant/20">
              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-colors"
              >
                Lanjut ke Langkah 2: Sesi &amp; Keamanan →
              </button>
            </div>
          </section>
        )}

        {/* STEP 2: PENGATURAN SESI & KEAMANAN */}
        {currentStep === 2 && (
          <section className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-sm border border-outline-variant/20 space-y-6">
            <div className="border-b border-outline-variant/20 pb-4">
              <span className="text-xs font-bold text-secondary uppercase tracking-wider">
                Langkah 2 dari 4
              </span>
              <h2 className="font-headline-sm text-primary font-bold text-lg sm:text-xl">
                Pengaturan Sesi, Waktu &amp; Keamanan Ujian
              </h2>
              <p className="text-xs sm:text-sm text-on-surface-variant">
                Atur durasi pengerjaan, kode akses (token ujian), rentang jadwal, dan fitur anti-curang berbasis AI.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Durasi Pengerjaan */}
              <div className="space-y-3">
                <label className="block font-label-md text-on-surface-variant font-semibold text-xs sm:text-sm">
                  Durasi Pengerjaan (Menit) <span className="text-error">*</span>
                </label>
                <div className="flex items-center gap-2">
                  {[45, 60, 90, 120].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleDurationChange(preset)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                        duration === preset
                          ? "bg-secondary text-on-secondary border-secondary shadow-sm"
                          : "bg-surface-container-low border-outline-variant/30 text-on-surface-variant hover:bg-surface-container"
                      }`}
                    >
                      {preset} m
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={5}
                  max={360}
                  value={duration}
                  onChange={(e) => handleDurationChange(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-xl bg-surface-container-low text-sm font-semibold border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <p className="text-[11px] text-on-surface-variant">
                  Timer hitung mundur otomatis akan aktif saat siswa mulai mengerjakan soal.
                </p>
              </div>

              {/* Kode Akses Peserta (Token) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block font-label-md text-on-surface-variant font-semibold text-xs sm:text-sm">
                    Kode Akses Peserta (Token Ujian) <span className="text-error">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={generateRandomToken}
                    className="text-[11px] font-bold text-secondary hover:text-primary transition-colors underline"
                  >
                    🎲 Acak Token Baru
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                    placeholder="Contoh: SMPN1-2026"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-surface-container-low text-sm font-mono font-bold tracking-wider border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary text-primary"
                  />
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  Bagikan token ini ke siswa di ruang ujian saat sesi akan dimulai untuk membuka soal.
                </p>
              </div>

              {/* Jadwal Mulai & Selesai */}
              <div>
                <label className="block font-label-md text-on-surface-variant mb-1 font-semibold text-xs sm:text-sm">
                  Jadwal Mulai Ujian (Opsional)
                </label>
                <input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => handleStartsAtChange(e.target.value)}
                  onInput={(e) => handleStartsAtChange((e.target as HTMLInputElement).value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs sm:text-sm border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Siswa tidak dapat mengakses soal sebelum waktu ini tiba.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-label-md text-on-surface-variant font-semibold text-xs sm:text-sm">
                    Batas Akhir Jadwal (Opsional)
                  </label>
                  {startsAt && duration > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAutoEndsAt(true);
                        const autoEnd = calculateEndsAt(startsAt, duration);
                        if (autoEnd) setEndsAt(autoEnd);
                      }}
                      className={`text-[10px] font-semibold flex items-center gap-1 px-2 py-0.5 rounded transition-all cursor-pointer ${
                        autoEndsAt
                          ? "bg-secondary text-on-secondary shadow-xs"
                          : "bg-surface-container text-secondary hover:bg-secondary-fixed/50 hover:underline"
                      }`}
                      title="Hitung otomatis berdasarkan jadwal mulai + durasi pengerjaan"
                    >
                      ⚡ {autoEndsAt ? `Otomatis (+${duration}m)` : `Sinkronkan Otomatis (+${duration}m)`}
                    </button>
                  )}
                </div>
                <input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => {
                    setAutoEndsAt(false);
                    setEndsAt(e.target.value);
                  }}
                  onInput={(e) => {
                    setAutoEndsAt(false);
                    setEndsAt((e.target as HTMLInputElement).value);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs sm:text-sm border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary"
                />
                <p className="text-[11px] text-on-surface-variant mt-1">
                  {startsAt && duration > 0 && endsAt ? (
                    <span className="text-secondary font-medium">
                      ✓ Batas akhir: Mulai + {duration} menit ({autoEndsAt ? "otomatis tersinkron" : "kustom pengawas"}). Pintu ruang ujian ditutup setelah waktu ini.
                    </span>
                  ) : (
                    "Pintu masuk ruang ujian ditutup setelah waktu ini berlalu."
                  )}
                </p>
              </div>

              {/* Keamanan & AI Proctoring */}
              <div className="md:col-span-2 space-y-3 pt-2">
                <h3 className="font-semibold text-xs sm:text-sm text-primary">
                  Pengawasan Integritas &amp; Pencegahan Kecurangan
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 cursor-pointer hover:bg-surface-container transition-colors">
                    <input
                      type="checkbox"
                      checked={proctoring}
                      onChange={(e) => setProctoring(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-secondary text-secondary"
                    />
                    <div>
                      <div className="text-xs sm:text-sm font-semibold text-primary">
                        Aktifkan AI Proctoring
                      </div>
                      <div className="text-[11px] text-on-surface-variant mt-0.5">
                        Mendeteksi tatapan ke luar layar, pergantian tab browser, dan suara sekunder saat ujian berlangsung.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 cursor-pointer hover:bg-surface-container transition-colors">
                    <input
                      type="checkbox"
                      checked={randomize}
                      onChange={(e) => setRandomize(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-secondary text-secondary"
                    />
                    <div>
                      <div className="text-xs sm:text-sm font-semibold text-primary">
                        Acak Urutan Soal &amp; Opsi Jawaban
                      </div>
                      <div className="text-[11px] text-on-surface-variant mt-0.5">
                        Mencegah siswa saling mencocokkan nomor soal atau nomor opsi jawaban pada bangku berdekatan.
                      </div>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            {/* Stepper Footer Action */}
            <div className="flex items-center justify-between pt-4 border-t border-outline-variant/20">
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-semibold text-xs sm:text-sm text-primary transition-colors"
              >
                ← Kembali ke Langkah 1
              </button>
              <button
                type="button"
                onClick={() => setCurrentStep(3)}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-colors"
              >
                Lanjut ke Langkah 3: Susun Butir Soal →
              </button>
            </div>
          </section>
        )}

        {/* STEP 3: PENYUSUNAN BUTIR SOAL */}
        {currentStep === 3 && (
          <section className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-sm border border-outline-variant/20 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-4">
              <div>
                <span className="text-xs font-bold text-secondary uppercase tracking-wider">
                  Langkah 3 dari 4
                </span>
                <h2 className="font-headline-sm text-primary font-bold text-lg sm:text-xl">
                  Daftar Butir Soal ({questions.length} Butir)
                </h2>
                <p className="text-xs sm:text-sm text-on-surface-variant">
                  Total Nilai: <strong className="text-primary">{totalPoints} Poin</strong> • Tinjau seluruh soal yang telah dimasukkan, ubah urutan, atau tambahkan butir soal baru.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenAddQuestionModal}
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <span>+ Tambah Butir Soal Baru</span>
                </button>
                <label className="px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary/90 text-on-secondary text-xs font-bold cursor-pointer transition-colors shadow-sm flex items-center gap-1.5">
                  📥 Impor Berkas (Excel / CSV)
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls,.json,.xml,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/xml,text/xml,application/json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => downloadQuestionTemplateExcel()}
                  className="px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold border border-outline-variant/30 flex items-center gap-1.5 transition-colors shadow-sm"
                  title="Unduh berkas template Excel (.xlsx) untuk diisi di Microsoft Excel"
                >
                  📊 Template Excel
                </button>
                <button
                  type="button"
                  onClick={() => downloadQuestionTemplateCsv()}
                  className="px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary text-xs font-semibold border border-outline-variant/30 flex items-center gap-1.5 transition-colors shadow-sm"
                  title="Unduh berkas template CSV untuk diisi di Excel / Google Sheets"
                >
                  📄 Template CSV
                </button>
              </div>
            </div>

            {/* Question List Cards (Daftar semua soal yang sudah dimasukkan ditampilkan langsung) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-on-surface-variant">
                  {questions.length > 0
                    ? `Daftar Soal Tersimpan (${questions.length} Butir)`
                    : "Belum Ada Soal"}
                </span>
                {questions.length > 0 && (
                  <button
                    type="button"
                    onClick={handleOpenAddQuestionModal}
                    className="text-xs font-bold text-secondary hover:underline cursor-pointer flex items-center gap-1"
                  >
                    + Tambah Soal Lainnya
                  </button>
                )}
              </div>

              {questions.length === 0 ? (
                <div className="py-12 px-6 text-center rounded-2xl bg-surface-container-low border border-dashed border-outline-variant/40 space-y-3">
                  <div className="text-4xl">📝</div>
                  <h3 className="font-headline-sm text-primary font-bold text-base sm:text-lg">
                    Belum Ada Butir Soal yang Dimasukkan
                  </h3>
                  <p className="text-xs sm:text-sm text-on-surface-variant max-w-md mx-auto">
                    Daftar soal untuk ujian ini masih kosong. Silakan gunakan tombol di bawah untuk menambahkan soal secara manual atau impor dari berkas Excel/CSV.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenAddQuestionModal}
                      className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-lg text-xs font-bold transition-colors shadow-sm cursor-pointer"
                    >
                      + Tambah Soal Pertama
                    </button>
                    <label className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-label-lg text-xs font-semibold cursor-pointer border border-outline-variant/30 transition-colors">
                      📥 Impor dari Excel / CSV
                      <input
                        type="file"
                        accept=".csv,.xlsx,.xls,.json,.xml,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/xml,text/xml,application/json"
                        onChange={handleImportFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                questions.map((q, idx) => {
                  const isEditing = editingId === q.id;
                  return (
                    <div
                      key={q.id}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropQuestion(idx)}
                      className={`p-4 rounded-xl border transition-all ${
                        isEditing
                          ? "border-secondary bg-surface-container-lowest ring-2 ring-secondary/20 shadow-sm"
                          : "border-outline-variant/20 bg-surface-container-low hover:bg-surface-container"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-secondary-fixed text-on-secondary-fixed text-xs font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-bold text-primary uppercase">
                            {q.type === "pilihan-ganda"
                              ? "Pilihan Ganda"
                              : q.type === "numerik"
                              ? "Numerik"
                              : "Esai"}
                          </span>
                          <span className="text-[11px] text-on-surface-variant bg-surface-container-lowest px-2 py-0.5 rounded border border-outline-variant/20 font-mono">
                            {q.points} Poin
                          </span>
                          {q.correctOption && (
                            <span className="text-[11px] font-bold text-tertiary bg-tertiary-fixed/40 px-2 py-0.5 rounded">
                              Kunci: {q.correctOption}
                            </span>
                          )}
                        </div>

                        {/* Question Action Controls */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveUp(idx)}
                            disabled={idx === 0}
                            className="p-1 rounded text-xs text-on-surface-variant hover:bg-surface-container-high disabled:opacity-30"
                            title="Pindah ke Atas"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => moveDown(idx)}
                            disabled={idx === questions.length - 1}
                            className="p-1 rounded text-xs text-on-surface-variant hover:bg-surface-container-high disabled:opacity-30"
                            title="Pindah ke Bawah"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateQuestion(q)}
                            className="px-2 py-1 rounded text-[11px] font-semibold text-primary hover:bg-surface-container-high"
                            title="Duplikat Soal"
                          >
                            Salin
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(isEditing ? null : q.id)}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-surface-container hover:bg-surface-container-high text-primary"
                          >
                            {isEditing ? "Tutup Editor" : "Edit Soal"}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteQuestion(q.id)}
                            className="px-2 py-1 rounded text-[11px] font-semibold text-error hover:bg-error-container"
                            title="Hapus Soal"
                          >
                            ✕
                          </button>
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm font-medium text-primary mt-2">
                        {q.prompt}
                      </p>

                      {/* Preview Opsi Jawaban saat tidak dalam mode edit */}
                      {!isEditing && q.type === "pilihan-ganda" && q.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2.5 pt-2.5 border-t border-outline-variant/10 text-xs">
                          {q.options.map((opt) => {
                            const isCorrect = q.correctOption === opt.id;
                            return (
                              <div
                                key={opt.id}
                                className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-2 ${
                                  isCorrect
                                    ? "bg-secondary-fixed/30 border-secondary/40 font-semibold text-primary"
                                    : "bg-surface-container-lowest border-outline-variant/20 text-on-surface-variant"
                                }`}
                              >
                                <span
                                  className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold ${
                                    isCorrect
                                      ? "bg-secondary text-on-secondary"
                                      : "bg-surface-container text-on-surface-variant"
                                  }`}
                                >
                                  {opt.id}
                                </span>
                                <span className="flex-1 truncate">{opt.title || "—"}</span>
                                {isCorrect && (
                                  <span className="text-[10px] text-secondary font-bold">
                                    ✓ Kunci Benar
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {!isEditing && q.type === "numerik" && (
                        <div className="mt-2 text-xs text-on-surface-variant font-mono bg-surface-container-lowest px-2.5 py-1.5 rounded-lg border border-outline-variant/20 inline-block">
                          Kunci Jawaban: <strong className="text-primary">{q.correctOption || "—"}</strong>
                        </div>
                      )}

                      {/* Detail Editor saat mode edit aktif */}
                      {isEditing && (
                        <div className="mt-4 pt-4 border-t border-outline-variant/20 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                                Teks Pertanyaan
                              </label>
                              <input
                                type="text"
                                value={q.prompt}
                                onChange={(e) =>
                                  updateQuestion(q.id, { prompt: e.target.value })
                                }
                                className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low text-xs border border-outline-variant/30"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                                Bobot Poin
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={q.points}
                                onChange={(e) =>
                                  updateQuestion(q.id, {
                                    points: Number(e.target.value),
                                  })
                                }
                                className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low text-xs border border-outline-variant/30"
                              />
                            </div>
                          </div>

                          {q.type === "pilihan-ganda" ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <label className="block text-[11px] font-bold text-on-surface-variant">
                                  Pilihan Jawaban &amp; Kunci Benar (Klik radio untuk menandai kunci)
                                </label>
                              </div>
                              {q.options.map((opt) => (
                                <div
                                  key={opt.id}
                                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                                >
                                  <label className="sm:col-span-2 flex items-center gap-1.5 text-xs font-bold text-primary cursor-pointer">
                                    <input
                                      type="radio"
                                      name={`correct-${q.id}`}
                                      checked={q.correctOption === opt.id}
                                      onChange={() =>
                                        updateQuestion(q.id, { correctOption: opt.id })
                                      }
                                      className="accent-secondary"
                                    />
                                    Opsi {opt.id} {q.correctOption === opt.id ? "(Kunci)" : ""}
                                  </label>
                                  <input
                                    type="text"
                                    value={opt.title}
                                    onChange={(e) =>
                                      updateOption(q.id, opt.id, "title", e.target.value)
                                    }
                                    placeholder={`Jawaban Opsi ${opt.id}`}
                                    className="sm:col-span-5 px-3 py-1.5 rounded-lg bg-surface-container-low text-xs border border-outline-variant/30"
                                  />
                                  <input
                                    type="text"
                                    value={opt.desc}
                                    onChange={(e) =>
                                      updateOption(q.id, opt.id, "desc", e.target.value)
                                    }
                                    placeholder="Penjelasan / Keterangan opsi (opsional)"
                                    className="sm:col-span-5 px-3 py-1.5 rounded-lg bg-surface-container-low text-xs border border-outline-variant/30"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : q.type === "numerik" ? (
                            <div>
                              <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                                Kunci Jawaban Numerik (Hanya Angka)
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
                                className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low text-xs font-mono border border-outline-variant/30"
                              />
                            </div>
                          ) : (
                            <div className="text-xs text-on-surface-variant italic p-2 rounded-lg bg-surface-container-lowest">
                              ℹ️ Soal esai tidak memerlukan kunci otomatis, guru dapat menilai dan memberikan umpan balik pada halaman evaluasi jawaban siswa.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Tombol Tambah Soal Tambahan di Bawah Daftar Soal */}
            {questions.length > 0 && (
              <div className="pt-2 flex items-center justify-center">
                <button
                  type="button"
                  onClick={handleOpenAddQuestionModal}
                  className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-semibold text-xs sm:text-sm border border-outline-variant/30 transition-all flex items-center gap-2 shadow-xs cursor-pointer"
                >
                  <span className="text-secondary font-bold text-sm">+</span>
                  Tambah Butir Soal Baru ke Daftar
                </button>
              </div>
            )}

            {/* Panduan Format Kolom CSV / Excel untuk Guru */}
            <details className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface-variant">
              <summary className="font-semibold text-primary cursor-pointer hover:underline flex items-center justify-between">
                <span>💡 Panduan Format Kolom Excel &amp; CSV untuk Guru</span>
                <span className="text-[10px] text-secondary font-bold bg-secondary-fixed/50 px-2 py-0.5 rounded">
                  Format Standar
                </span>
              </summary>
              <div className="mt-2.5 space-y-2 text-[11px] leading-relaxed border-t border-outline-variant/20 pt-2">
                <p>
                  Bapak/Ibu Guru dapat menyusun puluhan soal secara cepat di Microsoft Excel atau Google Sheets lalu mengunggahnya ke sini. Kolom-kolom yang didukung:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-surface-container-lowest border border-outline-variant/20">
                    <strong className="text-primary font-mono">No, Pertanyaan, Tipe</strong>
                    <div className="text-[10px] text-on-surface-variant mt-0.5">
                      Teks soal lengkap. Tipe dapat berupa: <em>Pilihan Ganda</em>, <em>Numerik</em>, atau <em>Esai</em>.
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-surface-container-lowest border border-outline-variant/20">
                    <strong className="text-primary font-mono">Opsi_A, Opsi_B, Opsi_C, Opsi_D, Opsi_E</strong>
                    <div className="text-[10px] text-on-surface-variant mt-0.5">
                      Pilihan jawaban untuk soal pilihan ganda (Opsi E opsional). Kosongkan untuk esai/numerik.
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-surface-container-lowest border border-outline-variant/20">
                    <strong className="text-primary font-mono">Kunci</strong>
                    <div className="text-[10px] text-on-surface-variant mt-0.5">
                      Huruf kunci jawaban (<code className="font-bold">A</code>, <code className="font-bold">B</code>, <code className="font-bold">C</code>, <code className="font-bold">D</code>, <code className="font-bold">E</code>) atau angka pasti untuk soal numerik.
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-surface-container-lowest border border-outline-variant/20">
                    <strong className="text-primary font-mono">Poin, Pembahasan</strong>
                    <div className="text-[10px] text-on-surface-variant mt-0.5">
                      Bobot skor per butir soal (misal: 20) dan catatan pembahasan untuk evaluasi (opsional).
                    </div>
                  </div>
                </div>
              </div>
            </details>

            {/* Stepper Footer Action */}
            <div className="flex items-center justify-between pt-4 border-t border-outline-variant/20">
              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-semibold text-xs sm:text-sm text-primary transition-colors"
              >
                ← Kembali ke Langkah 2
              </button>
              <button
                type="button"
                onClick={() => setCurrentStep(4)}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-colors"
              >
                Lanjut ke Langkah 4: Verifikasi &amp; Terbitkan →
              </button>
            </div>
          </section>
        )}

        {/* STEP 4: VERIFIKASI & PUBLIKASI */}
        {currentStep === 4 && (
          <section className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-sm border border-outline-variant/20 space-y-6">
            <div className="border-b border-outline-variant/20 pb-4">
              <span className="text-xs font-bold text-secondary uppercase tracking-wider">
                Langkah 4 dari 4
              </span>
              <h2 className="font-headline-sm text-primary font-bold text-lg sm:text-xl">
                Verifikasi Kelayakan &amp; Publikasi Ujian
              </h2>
              <p className="text-xs sm:text-sm text-on-surface-variant">
                Tinjau parameter dan tampilan kartu ujian sebelum diterbitkan ke seluruh peserta.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Checklist Kelayakan */}
              <div className="lg:col-span-7 space-y-4">
                <h3 className="font-semibold text-sm text-primary">
                  Pemeriksaan Pra-Publikasi (Pre-flight Checklist)
                </h3>
                <div className="space-y-2">
                  {preflightChecks.map((check) => (
                    <div
                      key={check.title}
                      className={`flex items-center justify-between p-3.5 rounded-xl border transition-all ${
                        check.ready
                          ? "bg-surface-container-low border-secondary/20"
                          : "bg-error-container/20 border-error/30"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                            check.ready
                              ? "bg-secondary text-on-secondary"
                              : "bg-error text-on-error"
                          }`}
                        >
                          {check.ready ? "✓" : "!"}
                        </span>
                        <div>
                          <div className="text-xs sm:text-sm font-semibold text-primary">
                            {check.title}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            {check.detail}
                          </div>
                        </div>
                      </div>

                      {!check.ready && (
                        <button
                          type="button"
                          onClick={() => setCurrentStep(check.step)}
                          className="text-xs font-bold text-error hover:underline"
                        >
                          Perbaiki →
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/30 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Status Kesiapan:</span>
                    <span className={allChecksReady ? "text-secondary" : "text-error"}>
                      {allChecksReady
                        ? "Siap Diterbitkan ke Siswa ✨"
                        : "Lengkapi data wajib di atas terlebih dahulu"}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        allChecksReady ? "bg-secondary" : "bg-error"
                      }`}
                      style={{
                        width: `${
                          (preflightChecks.filter((c) => c.ready).length /
                            preflightChecks.length) *
                          100
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Live Preview Card (Mirip tampilan di layar siswa) */}
              <div className="lg:col-span-5 space-y-4">
                <h3 className="font-semibold text-sm text-primary">
                  Pratinjau Kartu di Layar Peserta
                </h3>
                <div className="p-5 rounded-2xl bg-surface-container-low border border-outline-variant/30 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-secondary-fixed text-on-secondary-fixed px-2 py-0.5 rounded">
                      {level} • {className || "Semua Kelas"}
                    </span>
                    <span className="text-[10px] font-semibold text-secondary bg-secondary/10 px-2 py-0.5 rounded">
                      {duration} Menit
                    </span>
                  </div>

                  <h4 className="font-bold text-sm text-primary leading-snug">
                    {title || "Judul Ujian Belum Ditentukan"}
                  </h4>

                  <div className="text-[11px] text-on-surface-variant space-y-1">
                    <div>Mata Pelajaran: <strong>{subject || "—"}</strong></div>
                    <div>Semester: <strong>{semester}</strong></div>
                    <div>Jumlah Soal: <strong>{questions.length} Butir ({totalPoints} Poin)</strong></div>
                    <div>Kode Akses: <code className="font-mono font-bold bg-surface-container-highest px-1.5 py-0.5 rounded text-primary">{accessCode}</code></div>
                  </div>

                  <div className="pt-2 border-t border-outline-variant/20 flex items-center justify-between">
                    <span className="text-[10px] text-on-surface-variant">
                      AI Proctoring: {proctoring ? "Aktif 🛡️" : "Nonaktif"}
                    </span>
                    <span className="text-[10px] text-secondary font-bold">
                      {randomize ? "Urutan Acak 🔀" : "Urutan Tetap"}
                    </span>
                  </div>
                </div>

                {/* Tombol Eksekusi Terbitkan */}
                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    onClick={() => saveExam("Published")}
                    className="w-full py-3 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2"
                  >
                    Terbitkan Ujian Sekarang 🚀
                  </button>
                  <button
                    type="button"
                    onClick={() => saveExam("Draft")}
                    className="w-full py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-semibold text-xs transition-colors"
                  >
                    Simpan Saja Sebagai Draft
                  </button>
                  <Link
                    href={`/student/exam/${id}`}
                    className="block text-center py-2 text-xs text-secondary hover:underline font-semibold"
                  >
                    Uji Coba Langsung di Layar Siswa →
                  </Link>
                </div>
              </div>
            </div>

            {/* Stepper Footer Action */}
            <div className="flex items-center justify-between pt-4 border-t border-outline-variant/20">
              <button
                type="button"
                onClick={() => setCurrentStep(3)}
                className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-semibold text-xs sm:text-sm text-primary transition-colors"
              >
                ← Kembali ke Langkah 3 (Butir Soal)
              </button>
            </div>
          </section>
        )}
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

      {/* Dialog Modal: Form Penambahan Butir Soal Baru */}
      <Dialog
        open={isAddQuestionModalOpen}
        onClose={() => setIsAddQuestionModalOpen(false)}
        className="relative z-50"
      >
        <div className="fixed inset-0 bg-scrim/40 backdrop-blur-sm" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4 overflow-y-auto">
          <DialogPanel className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-container-lowest p-6 shadow-2xl border border-outline-variant/20 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
              <div>
                <DialogTitle className="font-headline-sm text-primary font-bold text-base sm:text-lg">
                  Tambah Butir Soal Baru
                </DialogTitle>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Isi teks pertanyaan, tentukan tipe soal, kunci jawaban, dan bobot poin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddQuestionModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface p-1 rounded-lg text-sm"
              >
                ✕
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveNewQuestion} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Tipe Soal <span className="text-error">*</span>
                  </label>
                  <select
                    value={modalType}
                    onChange={(e) => {
                      setModalType(e.target.value as "pilihan-ganda" | "esai" | "numerik");
                    }}
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low text-xs font-semibold border border-outline-variant/30 text-primary"
                  >
                    <option value="pilihan-ganda">Pilihan Ganda (Koreksi Otomatis)</option>
                    <option value="numerik">Numerik (Angka Pasti)</option>
                    <option value="esai">Esai (Koreksi Guru)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Bobot Poin <span className="text-error">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={modalPoints}
                    onChange={(e) => setModalPoints(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low text-xs font-semibold border border-outline-variant/30 text-primary"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                  Teks Pertanyaan <span className="text-error">*</span>
                </label>
                <textarea
                  rows={3}
                  value={modalPrompt}
                  onChange={(e) => {
                    setModalPrompt(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                  placeholder="Ketik pertanyaan soal di sini..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs sm:text-sm border border-outline-variant/30 focus:outline-none focus:ring-2 focus:ring-secondary text-primary"
                  autoFocus
                  required
                />
              </div>

              {modalType === "pilihan-ganda" && (
                <div className="space-y-2.5 pt-1">
                  <label className="block text-[11px] font-bold text-on-surface-variant">
                    Pilihan Jawaban (Pilih radio untuk menandai kunci benar) <span className="text-error">*</span>
                  </label>
                  {modalOptions.map((opt, oIdx) => (
                    <div key={opt.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <label className="sm:col-span-3 flex items-center gap-1.5 text-xs font-bold text-primary cursor-pointer">
                        <input
                          type="radio"
                          name="modalCorrectOption"
                          checked={modalCorrect === opt.id}
                          onChange={() => setModalCorrect(opt.id)}
                          className="accent-secondary"
                        />
                        <span>Opsi {opt.id} {modalCorrect === opt.id ? "(Kunci)" : ""}</span>
                      </label>
                      <input
                        type="text"
                        value={opt.title}
                        onChange={(e) => {
                          const updated = [...modalOptions];
                          updated[oIdx] = { ...updated[oIdx], title: e.target.value };
                          setModalOptions(updated);
                        }}
                        placeholder={`Teks Jawaban Opsi ${opt.id}`}
                        className="sm:col-span-9 px-3 py-1.5 rounded-lg bg-surface-container-low text-xs border border-outline-variant/30"
                      />
                    </div>
                  ))}
                </div>
              )}

              {modalType === "numerik" && (
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">
                    Kunci Jawaban Angka <span className="text-error">*</span>
                  </label>
                  <input
                    type="text"
                    value={modalCorrect}
                    onChange={(e) => setModalCorrect(e.target.value)}
                    placeholder="Contoh: 42 atau 100"
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low text-xs font-mono border border-outline-variant/30"
                    required
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-outline-variant/20">
                <button
                  type="button"
                  onClick={() => setIsAddQuestionModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-primary cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold shadow-sm cursor-pointer"
                >
                  + Simpan &amp; Masukkan ke Daftar
                </button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>
    </DashboardShell>
  );
}
