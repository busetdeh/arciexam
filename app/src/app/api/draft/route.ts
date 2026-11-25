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
    } = await supabase.auth.getUser();

    if (!user) {
      // Demo mode or unauthenticated: report ok=false silently for DB, client keeps localStorage draft
      return NextResponse.json({ ok: true, localOnly: true });
    }

    const { error } = await supabase.from("exam_attempts").upsert(
      {
        id: body.attemptId,
        exam_id: body.examId,
        user_id: user.id,
        student_name:
          (user.user_metadata?.full_name as string | undefined) ??
          user.email ??
          "",
        answers: body.answers ?? {},
        score: 0,
        correct_count: 0,
        total_questions: 0,
        integrity_score: body.integrityScore ?? 100,
        sha256: "DRAFT",
        regrade_requested: false,
      },
      { onConflict: "id" }
    );

    if (error) {
      return NextResponse.json({ ok: true, localOnly: true });
    }

    return NextResponse.json({ ok: true, localOnly: false });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
