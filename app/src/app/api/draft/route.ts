import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Invalid origin" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      attemptId?: string;
      examId?: string;
      answers?: Record<string, string>;
      integrityScore?: number;
    };

    if (!body.attemptId || !body.examId) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ ok: false, error: "Unauthenticated" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, status")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.status !== "Aktif") {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    // Verify target exam exists, is Published, and is within active schedule window
    const { data: exam, error: examError } = await supabase
      .from("exams")
      .select("id, status, starts_at, ends_at")
      .eq("id", body.examId)
      .maybeSingle();

    if (examError || !exam) {
      return NextResponse.json(
        { ok: false, error: "Ujian tidak ditemukan" },
        { status: 404 }
      );
    }

    if (exam.status !== "Published") {
      return NextResponse.json(
        { ok: false, error: "Ujian belum diterbitkan atau sudah ditutup" },
        { status: 403 }
      );
    }

    const nowMs = Date.now();
    if (exam.starts_at && nowMs < new Date(exam.starts_at).getTime()) {
      return NextResponse.json(
        { ok: false, error: "Sesi ujian belum dimulai" },
        { status: 403 }
      );
    }
    if (exam.ends_at && nowMs > new Date(exam.ends_at).getTime()) {
      return NextResponse.json(
        { ok: false, error: "Jadwal ujian telah berakhir" },
        { status: 403 }
      );
    }

    // Prevent overwriting an already finalized attempt or saving draft after final submission
    const { data: existingFinal } = await supabase
      .from("exam_attempts")
      .select("id, sha256")
      .eq("user_id", user.id)
      .or(`id.eq.${body.attemptId},exam_id.eq.${body.examId}`)
      .neq("sha256", "DRAFT")
      .limit(1)
      .maybeSingle();

    if (existingFinal) {
      return NextResponse.json(
        { ok: false, error: "Ujian sudah final dan tidak dapat ditimpa oleh draft" },
        { status: 409 }
      );
    }

    const { error } = await supabase.from("exam_attempts").upsert(
      {
        id: body.attemptId,
        exam_id: body.examId,
        user_id: user.id,
        student_name: profile.full_name || user.email || "",
        answers: body.answers ?? {},
        score: 0,
        correct_count: 0,
        total_questions: 0,
        integrity_score: Math.max(0, Math.min(100, Math.round(body.integrityScore ?? 100))),
        sha256: "DRAFT",
        regrade_requested: false,
      },
      { onConflict: "id" }
    );

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
