"use client";

import type {
  ExamAttempt,
  ExamItem,
  ManagedUser,
  SystemSettings,
} from "@/store/examStore";
import { createClient } from "./client";

const getClient = () => createClient();

export function encodeExamScheduleLabel(exam: Partial<ExamItem>): string {
  const meta = {
    semester: exam.semester || "Semester 1 (Ganjil)",
    className: exam.className || "",
    subject: exam.subject || "",
    institution: exam.institution || "",
  };
  const labelText = `${meta.semester} • ${exam.status === "Published" ? "TERJADWAL • AKTIF" : "DRAFT"}`;
  return `[META:${JSON.stringify(meta)}] ${labelText}`;
}

export function decodeExamScheduleLabel(rawLabel?: string | null): {
  semester: string;
  className: string;
  subject: string;
  institution: string;
  displayLabel: string;
} {
  if (!rawLabel) {
    return {
      semester: "Semester 1 (Ganjil)",
      className: "",
      subject: "",
      institution: "",
      displayLabel: "",
    };
  }
  const match = rawLabel.match(/^\[META:(.+?)\]\s*(.*)$/);
  if (match) {
    try {
      const meta = JSON.parse(match[1]);
      return {
        semester: meta.semester || "Semester 1 (Ganjil)",
        className: meta.className || "",
        subject: meta.subject || "",
        institution: meta.institution || "",
        displayLabel: match[2] || "TERJADWAL • AKTIF",
      };
    } catch {
      // fallback
    }
  }
  // Fallback if no meta prefix
  const semester = rawLabel.includes("Semester 2")
    ? "Semester 2 (Genap)"
    : rawLabel.includes("Semester Pendek")
    ? "Semester Pendek / Antara"
    : "Semester 1 (Ganjil)";
  return {
    semester,
    className: "",
    subject: "",
    institution: "",
    displayLabel: rawLabel,
  };
}

export async function syncExamToSupabase(exam: ExamItem, userId?: string): Promise<boolean> {
  try {
    const supabase = getClient();
    const scheduleLabel = encodeExamScheduleLabel(exam);
    const { error } = await supabase.from("exams").upsert(
      {
        id: exam.id,
        title: exam.title,
        level: exam.level,
        schedule_label: scheduleLabel,
        duration_minutes: exam.durationMinutes,
        proctoring: exam.proctoring,
        randomize: exam.randomize,
        access_code: exam.accessCode,
        starts_at: exam.startsAt || null,
        ends_at: exam.endsAt || null,
        status: exam.status,
        questions: exam.questions,
        ...(userId ? { created_by: userId } : {}),
      },
      { onConflict: "id" }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function deleteExamFromSupabase(examId: string): Promise<boolean> {
  try {
    const supabase = getClient();
    const { error } = await supabase.from("exams").delete().eq("id", examId);
    return !error;
  } catch {
    return false;
  }
}

export async function fetchExamsFromSupabase(): Promise<ExamItem[] | null> {
  try {
    const supabase = getClient();
    const { data, error } = await supabase
      .from("exams")
      .select("*")
      .order("created_at", { ascending: false });
    if (error || !data) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((r: any) => {
      const decoded = decodeExamScheduleLabel(r.schedule_label);
      return {
        id: r.id,
        title: r.title,
        level: r.level,
        semester: decoded.semester,
        institution: decoded.institution || undefined,
        className: decoded.className || undefined,
        subject: decoded.subject || undefined,
        scheduleLabel: decoded.displayLabel || r.schedule_label || "",
        durationMinutes: r.duration_minutes,
        proctoring: Boolean(r.proctoring),
        randomize: Boolean(r.randomize),
        accessCode: r.access_code ?? "",
        startsAt: r.starts_at ?? undefined,
        endsAt: r.ends_at ?? undefined,
        status: r.status as ExamItem["status"],
        questions: Array.isArray(r.questions) ? r.questions : [],
      };
    });
  } catch {
    return null;
  }
}

export async function syncAttemptToSupabase(
  attempt: ExamAttempt,
  userId?: string
): Promise<boolean> {
  try {
    const supabase = getClient();
    if (!userId) return false;
    const { error } = await supabase.from("exam_attempts").upsert(
      {
        id: attempt.id,
        exam_id: attempt.examId,
        user_id: userId,
        student_name: attempt.studentName,
        answers: attempt.answers,
        score: attempt.score,
        correct_count: attempt.correctCount,
        total_questions: attempt.totalQuestions,
        integrity_score: attempt.integrityScore,
        sha256: attempt.sha256,
        regrade_requested: attempt.regradeRequested,
      },
      { onConflict: "id" }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function fetchAttemptsFromSupabase(
  userId?: string
): Promise<ExamAttempt[] | null> {
  try {
    const supabase = getClient();
    let query = supabase
      .from("exam_attempts")
      .select("*, exams(title)")
      .neq("sha256", "DRAFT")
      .order("submitted_at", { ascending: false });
    if (userId) {
      query = query.eq("user_id", userId);
    }
    const { data, error } = await query;
    if (error || !data) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((r: any) => ({
      id: r.id,
      examId: r.exam_id,
      examTitle: r.exams?.title ?? r.exam_id,
      studentName: r.student_name ?? "Peserta",
      submittedAt: new Date(r.submitted_at).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      }),
      answers: r.answers ?? {},
      score: r.score ?? 0,
      correctCount: r.correct_count ?? 0,
      totalQuestions: r.total_questions ?? 0,
      integrityScore: r.integrity_score ?? 100,
      sha256: r.sha256 ?? "",
      regradeRequested: Boolean(r.regrade_requested),
    }));
  } catch {
    return null;
  }
}

export async function addProctorLogToSupabase(opts: {
  examId?: string;
  studentId?: string;
  studentName: string;
  eventType: string;
  message: string;
  proctorId?: string;
}): Promise<boolean> {
  try {
    const supabase = getClient();
    const { error } = await supabase.from("proctor_logs").insert({
      exam_id: opts.examId ?? null,
      student_id: opts.studentId ?? null,
      student_name: opts.studentName,
      event_type: opts.eventType,
      message: opts.message,
      proctor_id: opts.proctorId ?? null,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function fetchProctorLogsFromSupabase(
  examId?: string
): Promise<string[] | null> {
  try {
    const supabase = getClient();
    let query = supabase
      .from("proctor_logs")
      .select("created_at, student_name, message")
      .order("created_at", { ascending: false })
      .limit(50);
    if (examId) query = query.eq("exam_id", examId);
    const { data, error } = await query;
    if (error || !data) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((r: any) => {
      const t = new Date(r.created_at).toLocaleTimeString("id-ID", {
        hour12: false,
      });
      return `${t} — ${r.message}${r.student_name ? ` (${r.student_name})` : ""}`;
    });
  } catch {
    return null;
  }
}

export async function fetchSettingsFromSupabase(
  ownerId: string
): Promise<Partial<SystemSettings> | null> {
  try {
    const supabase = getClient();
    const { data, error } = await supabase
      .from("system_settings")
      .select("*")
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      gazeSensitivity: data.gaze_sensitivity,
      vadEnabled: data.vad_enabled,
      smtpHost: data.smtp_host,
      smtpPort: data.smtp_port,
      slackWebhook: data.slack_webhook,
      primaryColor: data.primary_color,
      secondaryColor: data.secondary_color,
      apiKey: data.api_key,
      lmsWebhook: data.lms_webhook,
    };
  } catch {
    return null;
  }
}

export async function upsertSettingsToSupabase(
  ownerId: string,
  settings: SystemSettings
): Promise<boolean> {
  try {
    const supabase = getClient();
    const { error } = await supabase.from("system_settings").upsert(
      {
        owner_id: ownerId,
        gaze_sensitivity: settings.gazeSensitivity,
        vad_enabled: settings.vadEnabled,
        smtp_host: settings.smtpHost,
        smtp_port: settings.smtpPort,
        slack_webhook: settings.slackWebhook,
        primary_color: settings.primaryColor,
        secondary_color: settings.secondaryColor,
        api_key: settings.apiKey,
        lms_webhook: settings.lmsWebhook,
      },
      { onConflict: "owner_id" }
    );
    return !error;
  } catch {
    return false;
  }
}

const ROLE_MAP_TO_UI: Record<string, ManagedUser["role"]> = {
  mahasiswa: "Siswa / Mahasiswa",
  dosen: "Guru / Dosen",
  proctor: "Pengawas",
  admin: "Admin Institusi",
};

const ROLE_MAP_TO_DB: Record<ManagedUser["role"], string> = {
  "Siswa / Mahasiswa": "mahasiswa",
  "Guru / Dosen": "dosen",
  Pengawas: "proctor",
  "Admin Institusi": "admin",
};

export async function updateManagedUserInSupabase(
  userId: string,
  patch: {
    role?: ManagedUser["role"];
    status?: ManagedUser["status"];
    canManageStudents?: boolean;
  }
): Promise<boolean> {
  try {
    const supabase = getClient();
    const payload: Record<string, unknown> = {};
    if (patch.role) payload.role = ROLE_MAP_TO_DB[patch.role];
    if (patch.status) payload.status = patch.status;
    if (typeof patch.canManageStudents === "boolean") {
      payload.can_manage_students = patch.canManageStudents;
    }
    const { error } = await supabase
      .from("profiles")
      .update(payload)
      .eq("id", userId);
    return !error;
  } catch {
    return false;
  }
}

export async function fetchAttemptByIdFromSupabase(
  attemptId: string
): Promise<ExamAttempt | null> {
  try {
    const supabase = getClient();
    const { data, error } = await supabase
      .from("exam_attempts")
      .select("*, exams(title)")
      .eq("id", attemptId)
      .neq("sha256", "DRAFT")
      .maybeSingle();
    if (error || !data) return null;
    return {
      id: data.id,
      examId: data.exam_id,
      examTitle: data.exams?.title ?? data.exam_id,
      studentName: data.student_name ?? "Peserta",
      submittedAt: new Date(data.submitted_at).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      }),
      answers: data.answers ?? {},
      score: data.score ?? 0,
      correctCount: data.correct_count ?? 0,
      totalQuestions: data.total_questions ?? 0,
      integrityScore: data.integrity_score ?? 100,
      sha256: data.sha256 ?? "",
      regradeRequested: Boolean(data.regrade_requested),
    };
  } catch {
    return null;
  }
}

export async function requestRegradeInSupabase(attemptId: string): Promise<boolean> {
  try {
    const supabase = getClient();
    const { error } = await supabase
      .from("exam_attempts")
      .update({ regrade_requested: true })
      .eq("id", attemptId);
    return !error;
  } catch {
    return false;
  }
}

export async function fetchManagedUsersFromSupabase(): Promise<ManagedUser[] | null> {
  try {
    const supabase = getClient();
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });
    if (error || !data) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.map((r: any) => ({
      id: r.id,
      name: r.full_name || r.email || "Pengguna",
      email: r.email || "",
      role: ROLE_MAP_TO_UI[r.role] ?? "Siswa / Mahasiswa",
      unit: r.institution || "-",
      status: r.status === "Nonaktif" ? "Nonaktif" : "Aktif",
      canManageStudents: Boolean(r.can_manage_students),
    }));
  } catch {
    return null;
  }
}
