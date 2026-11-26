import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { decodeExamScheduleLabel, encodeExamScheduleLabel } from "@/lib/supabase/scheduleLabel";
import type { ExamItem } from "@/store/examStore";

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, {
    auth: { persistSession: false },
  });
}

export async function GET() {
  try {
    const supabase = getAdminClient();
    const { data, error } = await supabase
      .from("exams")
      .select("*")
      .order("created_at", { ascending: false });

    if (error || !data) {
      return NextResponse.json({ ok: false, error: error?.message }, { status: 500 });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const exams: ExamItem[] = data.map((r: any) => {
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

    return NextResponse.json({ ok: true, exams });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal Error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      exam: ExamItem;
      userId?: string;
    };
    const { exam, userId } = body;
    if (!exam || !exam.id || !exam.title) {
      return NextResponse.json({ ok: false, error: "Invalid exam payload" }, { status: 400 });
    }

    const supabase = getAdminClient();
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

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal Error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const examId = searchParams.get("id");
    if (!examId) {
      return NextResponse.json({ ok: false, error: "Missing exam id" }, { status: 400 });
    }

    const supabase = getAdminClient();

    // 1. Delete any attempts referencing this exam first (foreign key protection)
    await supabase.from("exam_attempts").delete().eq("exam_id", examId);

    // 2. Delete the exam
    const { error } = await supabase.from("exams").delete().eq("id", examId);
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, deletedId: examId });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Internal Error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
