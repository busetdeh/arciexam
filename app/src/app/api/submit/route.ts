import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { calculateExamScore, type ScorableQuestion } from "@/lib/scoring";
import { verifySameOrigin } from "@/lib/security/csrf";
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
      lmsWebhook?: string;
      fallbackQuestions?: ScorableQuestion[];
      fallbackTitle?: string;
    };

    if (!body.examId || !body.answers) {
      return NextResponse.json(
        { error: "examId dan answers wajib diisi" },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const demoRole = req.cookies.get("arci-demo-role")?.value;
    if (!user && !demoRole) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    let questions: ScorableQuestion[] = body.fallbackQuestions ?? [];
    let examTitle = body.fallbackTitle ?? body.examId;

    if (user) {
      const { data: exam } = await supabase
        .from("exams")
        .select("*")
        .eq("id", body.examId)
        .maybeSingle();

      if (exam) {
        if (
          exam.access_code &&
          body.accessCode !== undefined &&
          exam.access_code !== body.accessCode
        ) {
          return NextResponse.json(
            { error: "Kode akses ujian tidak valid" },
            { status: 403 }
          );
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

        if (Array.isArray(exam.questions) && exam.questions.length > 0) {
          questions = exam.questions as ScorableQuestion[];
        }
        examTitle = exam.title ?? examTitle;
      }
    }

    const { score, correctCount, totalQuestions } = calculateExamScore(
      questions,
      body.answers
    );

    const submittedIso = new Date().toISOString();
    const studentId = user?.id ?? `demo-${demoRole ?? "peserta"}`;
    const studentName =
      (user?.user_metadata?.full_name as string | undefined) ??
      user?.email ??
      "Peserta Demo";

    const hashPayload = JSON.stringify({
      examId: body.examId,
      studentId,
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

    if (user) {
      await supabase.from("exam_attempts").upsert(
        {
          id: attemptId,
          exam_id: body.examId,
          user_id: user.id,
          student_name: studentName,
          answers: body.answers,
          score,
          correct_count: correctCount,
          total_questions: totalQuestions,
          integrity_score: body.integrityScore ?? 100,
          sha256,
          regrade_requested: false,
        },
        { onConflict: "id" }
      );
    }

    // Optional LMS Webhook dispatch (Priority 7)
    if (body.lmsWebhook && body.lmsWebhook.startsWith("https://")) {
      fetch(body.lmsWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "exam.submitted",
          attemptId,
          examId: body.examId,
          examTitle,
          studentName,
          score,
          integrityScore: body.integrityScore ?? 100,
          sha256,
          submittedAt: submittedIso,
        }),
      }).catch(() => {
        // non-blocking webhook
      });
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
