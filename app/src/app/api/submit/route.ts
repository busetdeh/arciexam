import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { calculateExamScore, type ScorableQuestion } from "@/lib/scoring";
import { verifySameOrigin } from "@/lib/security/csrf";
import { validateWebhookUrl } from "@/lib/security/ssrf";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      examId?: string;
      answers?: Record<string, string>;
      accessCode?: string;
      integrityScore?: number;
    };

    if (!body.examId || !body.answers || typeof body.answers !== "object") {
      return NextResponse.json(
        { error: "examId dan answers wajib diisi" },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, role, status")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.status !== "Aktif") {
      return NextResponse.json(
        { error: "Akun tidak aktif atau belum terverifikasi" },
        { status: 403 }
      );
    }

    // Strictly fetch exam from Supabase DB (never trust client-sent questions)
    const { data: exam, error: examError } = await supabase
      .from("exams")
      .select("*")
      .eq("id", body.examId)
      .maybeSingle();

    if (examError || !exam) {
      return NextResponse.json(
        { error: "Ujian tidak ditemukan di database" },
        { status: 404 }
      );
    }

    if (exam.status !== "Published") {
      return NextResponse.json(
        { error: "Ujian belum diterbitkan atau sudah ditutup" },
        { status: 403 }
      );
    }

    const nowMs = Date.now();
    if (exam.starts_at && nowMs < new Date(exam.starts_at).getTime()) {
      return NextResponse.json(
        { error: "Sesi ujian belum dimulai sesuai jadwal" },
        { status: 403 }
      );
    }
    if (exam.ends_at && nowMs > new Date(exam.ends_at).getTime()) {
      return NextResponse.json(
        { error: "Batas waktu jadwal ujian telah berakhir" },
        { status: 403 }
      );
    }

    if (exam.access_code) {
      const providedCode = (body.accessCode ?? "").trim();
      if (providedCode !== exam.access_code) {
        return NextResponse.json(
          { error: "Kode akses ujian tidak valid" },
          { status: 403 }
        );
      }
    }

    const { data: existing } = await supabase
      .from("exam_attempts")
      .select("id")
      .eq("exam_id", body.examId)
      .eq("user_id", user.id)
      .neq("sha256", "DRAFT")
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: "Ujian sudah pernah dikumpulkan sebelumnya" },
        { status: 409 }
      );
    }

    const questions: ScorableQuestion[] = Array.isArray(exam.questions)
      ? (exam.questions as ScorableQuestion[])
      : [];

    const { score, correctCount, totalQuestions } = calculateExamScore(
      questions,
      body.answers
    );

    const submittedIso = new Date().toISOString();
    const studentName = profile.full_name || user.email || "Peserta";
    const clampedIntegrity = Math.max(
      0,
      Math.min(100, Math.round(body.integrityScore ?? 100))
    );

    const hashPayload = JSON.stringify({
      examId: body.examId,
      studentId: user.id,
      answers: body.answers,
      score,
      submittedIso,
    });
    const sha256 = `SHA256: ${createHash("sha256")
      .update(hashPayload)
      .digest("hex")
      .slice(0, 32)}`;

    const attemptId = `att-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    const { error: insertError } = await supabase.from("exam_attempts").insert({
      id: attemptId,
      exam_id: body.examId,
      user_id: user.id,
      student_name: studentName,
      answers: body.answers,
      score,
      correct_count: correctCount,
      total_questions: totalQuestions,
      integrity_score: clampedIntegrity,
      sha256,
      regrade_requested: false,
    });

    if (insertError) {
      if (insertError.code === "23505") {
        return NextResponse.json(
          { error: "Ujian sudah pernah dikumpulkan sebelumnya" },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Gagal menyimpan hasil ujian ke database" },
        { status: 500 }
      );
    }

    // Fetch LMS webhook from server-side system_settings (never trust client-supplied URL)
    const { data: settingsRow } = await supabase
      .from("system_settings")
      .select("lms_webhook")
      .limit(1)
      .maybeSingle();

    if (settingsRow?.lms_webhook) {
      const check = await validateWebhookUrl(settingsRow.lms_webhook);
      if (check.ok && check.url) {
        fetch(check.url.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: "exam.submitted",
            attemptId,
            examId: body.examId,
            examTitle: exam.title,
            studentName,
            score,
            integrityScore: clampedIntegrity,
            sha256,
            submittedAt: submittedIso,
          }),
          redirect: "error",
        }).catch(() => {
          // non-blocking webhook dispatch
        });
      }
    }

    return NextResponse.json({
      attemptId,
      score,
      correctCount,
      totalQuestions,
      sha256,
      studentName,
      submittedAt: new Date(submittedIso).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    });
  } catch (err) {
    console.error("[/api/submit] unexpected error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat menilai ujian" },
      { status: 500 }
    );
  }
}
