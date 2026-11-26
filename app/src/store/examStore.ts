"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { DUMMY_ACCOUNTS } from "@/data/dummyAccounts";
import { safeStorage } from "@/lib/safeStorage";
import { calculateExamScore } from "@/lib/scoring";

export interface QuestionOption {
  id: string;
  title: string;
  desc: string;
}

export interface ExamQuestion {
  id: string;
  type?: "pilihan-ganda" | "esai" | "numerik";
  section: string;
  prompt: string;
  points: number;
  correctOption: string;
  options: QuestionOption[];
}

export interface ExamItem {
  id: string;
  title: string;
  level: string;
  institution?: string;
  className?: string;
  subject?: string;
  scheduleLabel: string;
  durationMinutes: number;
  proctoring: boolean;
  randomize: boolean;
  accessCode: string;
  startsAt?: string;
  endsAt?: string;
  status: "Published" | "Draft" | "Completed";
  questions: ExamQuestion[];
}

export interface ExamAttempt {
  id: string;
  examId: string;
  examTitle: string;
  studentName: string;
  submittedAt: string;
  answers: Record<string, string>;
  score: number;
  correctCount: number;
  totalQuestions: number;
  integrityScore: number;
  sha256: string;
  regradeRequested: boolean;
}

export interface ProctorStream {
  id: string;
  name: string;
  meta: string;
  integrity: number;
  alert: string | null;
  paused: boolean;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: "Siswa / Mahasiswa" | "Guru / Dosen" | "Pengawas" | "Admin Institusi";
  unit: string;
  status: "Aktif" | "Nonaktif";
  canManageStudents?: boolean;
}

export interface SystemSettings {
  gazeSensitivity: string;
  vadEnabled: boolean;
  smtpHost: string;
  smtpPort: number;
  slackWebhook: string;
  primaryColor: string;
  secondaryColor: string;
  apiKey: string;
  lmsWebhook: string;
}

const DEFAULT_QUESTIONS: ExamQuestion[] = [
  {
    id: "Q-1",
    section: "BAGIAN A: ALGORITMA GRAF",
    prompt:
      "Diberikan graf berbobot positif terarah G = (V, E). Jika algoritma Dijkstra dijalankan dengan Fibonacci Heap, berapakah kompleksitas waktu asimtotik terketatnya?",
    points: 20,
    correctOption: "B",
    options: [
      { id: "A", title: "Binary Min-Heap", desc: "O((|V| + |E|) log |V|)" },
      { id: "B", title: "Fibonacci Heap Teroptimasi", desc: "O(|E| + |V| log |V|)" },
      { id: "C", title: "Matriks Kuadratik", desc: "O(|V|²)" },
      { id: "D", title: "Bellman-Ford", desc: "O(|V| · |E|)" },
    ],
  },
  {
    id: "Q-2",
    section: "BAGIAN A: POHON RENTANG MINIMUM",
    prompt:
      "Struktur data apakah yang digunakan Algoritma Kruskal untuk mendeteksi siklus (cycle) secara efisien saat menggabungkan sisi berbobot?",
    points: 20,
    correctOption: "A",
    options: [
      { id: "A", title: "Disjoint Set (Union-Find)", desc: "Dengan path compression & union by rank" },
      { id: "B", title: "Stack LIFO", desc: "Untuk penelusuran rekursif" },
      { id: "C", title: "Hash Table Terbuka", desc: "Untuk pemetaan indeks" },
      { id: "D", title: "Doubly Linked List", desc: "Untuk antrean prioritas" },
    ],
  },
  {
    id: "Q-3",
    section: "BAGIAN B: PERSAMAAN & FUNGSI",
    prompt:
      "Jika f(x) = 2x² - 8x + 10, berapakah nilai minimum fungsi f(x) untuk x bilangan real?",
    points: 20,
    correctOption: "C",
    options: [
      { id: "A", title: "0", desc: "Pada titik x = 0" },
      { id: "B", title: "1", desc: "Pada titik x = 1" },
      { id: "C", title: "2", desc: "Pada titik puncak x = 2" },
      { id: "D", title: "10", desc: "Pada titik potong sumbu-y" },
    ],
  },
  {
    id: "Q-4",
    section: "BAGIAN B: LOGIKA KOMPUTASI",
    prompt:
      "Berapakah kompleksitas waktu pencarian biner (Binary Search) pada array terurut berukuran N?",
    points: 20,
    correctOption: "B",
    options: [
      { id: "A", title: "O(N)", desc: "Linear terhadap jumlah elemen" },
      { id: "B", title: "O(log N)", desc: "Membagi ruang pencarian menjadi dua setiap langkah" },
      { id: "C", title: "O(N log N)", desc: "Setara merge sort" },
      { id: "D", title: "O(1)", desc: "Waktu konstan tanpa perbandingan" },
    ],
  },
  {
    id: "Q-5",
    section: "BAGIAN C: KEAMANAN INFORMASI",
    prompt:
      "Fungsi kriptografi manakah yang digunakan pada ARCI EXAM untuk menghasilkan segel integritas hasil ujian yang bersifat satu arah (one-way hash)?",
    points: 20,
    correctOption: "D",
    options: [
      { id: "A", title: "Base64 Encoding", desc: "Format pengkodean teks" },
      { id: "B", title: "ROT13", desc: "Substitusi karakter sederhana" },
      { id: "C", title: "Gzip Compression", desc: "Kompresi ukuran berkas" },
      { id: "D", title: "SHA-256", desc: "Cryptographic hash 256-bit" },
    ],
  },
];

const INITIAL_EXAMS: ExamItem[] = [
  {
    id: "ex-101",
    title: "Asesmen Sumatif Matematika & Logika Digital",
    level: "SMP Kelas VII, VIII & IX",
    institution: "SMPN 1 Cilegon",
    scheduleLabel: "HARI INI • AKTIF",
    durationMinutes: 60,
    proctoring: true,
    randomize: true,
    accessCode: "SMPN1-2026",
    status: "Published",
    questions: DEFAULT_QUESTIONS,
  },
  {
    id: "ex-301",
    title: "Algoritma & Struktur Data / Informatika XII",
    level: "SMP, SMU/SMK & S1",
    scheduleLabel: "HARI INI • 09:00 WIB",
    durationMinutes: 90,
    proctoring: true,
    randomize: true,
    accessCode: "ARCI-2026",
    status: "Published",
    questions: DEFAULT_QUESTIONS,
  },
  {
    id: "ex-205",
    title: "Matematika Peminatan: Kalkulus & Vektor",
    level: "SMA / SMU Kelas XI",
    institution: "SMAN 1 Jakarta",
    scheduleLabel: "BESOK • 13:30 WIB",
    durationMinutes: 120,
    proctoring: true,
    randomize: false,
    accessCode: "MAT-2026",
    status: "Published",
    questions: DEFAULT_QUESTIONS.slice(0, 3),
  },
  {
    id: "ex-109",
    title: "Ujian Tengah Semester IPA Terpadu",
    level: "SMP Kelas IX",
    institution: "SMPN 1 Cilegon",
    scheduleLabel: "SELESAI",
    durationMinutes: 60,
    proctoring: false,
    randomize: true,
    accessCode: "IPA-SMP9",
    status: "Completed",
    questions: DEFAULT_QUESTIONS.slice(0, 4),
  },
];

const INITIAL_ATTEMPTS: ExamAttempt[] = [
  {
    id: "att-301",
    examId: "ex-301",
    examTitle: "Algoritma & Struktur Data / Informatika XII",
    studentName: "Siti Aisyah Putri",
    submittedAt: "25 Nov 2026, 08:40 WIB",
    answers: { "Q-1": "B", "Q-2": "A", "Q-3": "C", "Q-4": "B", "Q-5": "D" },
    score: 100,
    correctCount: 5,
    totalQuestions: 5,
    integrityScore: 98,
    sha256: "SHA256: 7c12a9b0e44f1288a90d11",
    regradeRequested: false,
  },
  {
    id: "att-109",
    examId: "ex-109",
    examTitle: "Ujian Tengah Semester IPA Terpadu",
    studentName: "Bagus Pratama",
    submittedAt: "24 Nov 2026, 10:15 WIB",
    answers: { "Q-1": "B", "Q-2": "A", "Q-3": "C", "Q-4": "B" },
    score: 91,
    correctCount: 4,
    totalQuestions: 4,
    integrityScore: 99,
    sha256: "SHA256: 9f84b2c4e1a0d772e71a0c",
    regradeRequested: false,
  },
];

const INITIAL_STREAMS: ProctorStream[] = [
  {
    id: "P-01",
    name: "M. Rayhan Al-Farisi",
    meta: "NISN 0084521099 • SMA",
    integrity: 99,
    alert: null,
    paused: false,
  },
  {
    id: "P-02",
    name: "Siti Aisyah Putri",
    meta: "NIM 2209106011 • S1",
    integrity: 74,
    alert: "Tatapan ke luar layar (>4 dtk)",
    paused: false,
  },
  {
    id: "P-03",
    name: "Bagus Pratama",
    meta: "NISN 0091124501 • SMP",
    integrity: 98,
    alert: null,
    paused: false,
  },
  {
    id: "P-04",
    name: "Dewi Lestari",
    meta: "NISN 0078821104 • SMK",
    integrity: 62,
    alert: "Terdeteksi suara sekunder (VAD)",
    paused: false,
  },
];

const INITIAL_USERS: ManagedUser[] = DUMMY_ACCOUNTS.map((acc) => ({
  id: acc.id,
  name: acc.name,
  email: acc.email,
  role: acc.roleLabel,
  unit: acc.unit,
  status: "Aktif",
  canManageStudents:
    acc.role === "admin" || acc.id === "guru-sma",
}));

const INITIAL_SETTINGS: SystemSettings = {
  gazeSensitivity: "Standar (5 detik di luar layar)",
  vadEnabled: true,
  smtpHost: "smtp.institusi.ac.id",
  smtpPort: 587,
  slackWebhook: "https://hooks.slack.com/services/T000/B000/XXXX",
  primaryColor: "#000922",
  secondaryColor: "#006591",
  apiKey: "arci_live_98a7f62c11d4e890",
  lmsWebhook: "https://lms.sekolah.sch.id/api/arci-webhook",
};

interface ExamStoreState {
  exams: ExamItem[];
  attempts: ExamAttempt[];
  streams: ProctorStream[];
  proctorLogs: string[];
  users: ManagedUser[];
  settings: SystemSettings;
  addOrUpdateExam: (exam: ExamItem) => void;
  setExams: (exams: ExamItem[]) => void;
  setAttempts: (attempts: ExamAttempt[]) => void;
  setUsers: (users: ManagedUser[]) => void;
  setProctorLogs: (logs: string[]) => void;
  recordServerAttempt: (attempt: ExamAttempt) => void;
  submitAttempt: (
    examId: string,
    studentName: string,
    answers: Record<string, string>
  ) => ExamAttempt;
  requestRegrade: (attemptId: string) => void;
  warnStream: (streamId: string) => void;
  togglePauseStream: (streamId: string) => void;
  addProctorLog: (entry: string) => void;
  addUser: (user: Omit<ManagedUser, "id">) => void;
  updateUserRole: (userId: string, role: ManagedUser["role"]) => void;
  toggleUserStatus: (userId: string) => void;
  toggleStudentMgmtPermission: (userId: string) => void;
  updateSettings: (partial: Partial<SystemSettings>) => void;
}

export const useExamStore = create<ExamStoreState>()(
  persist(
    (set, get) => ({
      exams: INITIAL_EXAMS,
      attempts: INITIAL_ATTEMPTS,
      streams: INITIAL_STREAMS,
      proctorLogs: [
        "09:12:04 — AI mendeteksi suara sekunder pada Dewi Lestari (P-04).",
        "09:10:41 — Peringatan fokus dikirim ke Siti Aisyah Putri (P-02).",
      ],
      users: INITIAL_USERS,
      settings: INITIAL_SETTINGS,

      addOrUpdateExam: (exam) =>
        set((state) => {
          const exists = state.exams.some((e) => e.id === exam.id);
          return {
            exams: exists
              ? state.exams.map((e) => (e.id === exam.id ? exam : e))
              : [exam, ...state.exams],
          };
        }),

      setExams: (exams) => set({ exams }),
      setAttempts: (attempts) => set({ attempts }),
      setUsers: (users) => set({ users }),
      setProctorLogs: (proctorLogs) => set({ proctorLogs }),
      recordServerAttempt: (attempt) =>
        set((state) => ({
          attempts: [
            attempt,
            ...state.attempts.filter((a) => a.id !== attempt.id),
          ],
        })),

      submitAttempt: (examId, studentName, answers) => {
        const exam =
          get().exams.find((e) => e.id === examId) ?? get().exams[0];
        const { score, correctCount, totalQuestions } = calculateExamScore(
          exam.questions,
          answers
        );
        const attempt: ExamAttempt = {
          id: `att-${Date.now().toString(36)}`,
          examId: exam.id,
          examTitle: exam.title,
          studentName,
          submittedAt: new Date().toLocaleString("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
          }),
          answers,
          score,
          correctCount,
          totalQuestions,
          integrityScore: 99,
          sha256: `SHA256: ${Math.random().toString(16).slice(2, 10)}...${Math.random()
            .toString(16)
            .slice(2, 8)}`,
          regradeRequested: false,
        };

        set((state) => ({
          attempts: [attempt, ...state.attempts],
        }));

        return attempt;
      },

      requestRegrade: (attemptId) =>
        set((state) => ({
          attempts: state.attempts.map((a) =>
            a.id === attemptId ? { ...a, regradeRequested: true } : a
          ),
        })),

      warnStream: (streamId) =>
        set((state) => {
          const target = state.streams.find((s) => s.id === streamId);
          const time = new Date().toLocaleTimeString("id-ID", {
            hour12: false,
          });
          return {
            streams: state.streams.map((s) =>
              s.id === streamId
                ? { ...s, integrity: Math.max(0, s.integrity - 3) }
                : s
            ),
            proctorLogs: target
              ? [
                  `${time} — Peringatan dikirim ke ${target.name} (${target.id}).`,
                  ...state.proctorLogs,
                ]
              : state.proctorLogs,
          };
        }),

      togglePauseStream: (streamId) =>
        set((state) => {
          const target = state.streams.find((s) => s.id === streamId);
          const time = new Date().toLocaleTimeString("id-ID", {
            hour12: false,
          });
          return {
            streams: state.streams.map((s) =>
              s.id === streamId ? { ...s, paused: !s.paused } : s
            ),
            proctorLogs: target
              ? [
                  `${time} — Sesi ${target.name} ${
                    target.paused ? "dilanjutkan" : "dijeda"
                  }.`,
                  ...state.proctorLogs,
                ]
              : state.proctorLogs,
          };
        }),

      addProctorLog: (entry) =>
        set((state) => ({ proctorLogs: [entry, ...state.proctorLogs] })),

      addUser: (user) =>
        set((state) => ({
          users: [{ ...user, id: `U-${Date.now().toString(36)}` }, ...state.users],
        })),

      updateUserRole: (userId, role) =>
        set((state) => ({
          users: state.users.map((u) =>
            u.id === userId ? { ...u, role } : u
          ),
        })),

      toggleUserStatus: (userId) =>
        set((state) => ({
          users: state.users.map((u) =>
            u.id === userId
              ? {
                  ...u,
                  status: u.status === "Aktif" ? "Nonaktif" : "Aktif",
                }
              : u
          ),
        })),

      toggleStudentMgmtPermission: (userId) =>
        set((state) => ({
          users: state.users.map((u) =>
            u.id === userId
              ? { ...u, canManageStudents: !u.canManageStudents }
              : u
          ),
        })),

      updateSettings: (partial) =>
        set((state) => ({
          settings: { ...state.settings, ...partial },
        })),
    }),
    {
      name: "arci-exam-dynamic-store",
      storage: createJSONStorage(() => safeStorage),
    }
  )
);
