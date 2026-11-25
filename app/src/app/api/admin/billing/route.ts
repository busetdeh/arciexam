import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_STATUSES = [
  "Belum Lunas",
  "Lunas",
  "Jatuh Tempo",
  "Dibatalkan",
] as const;

async function authorizeAdmin(req: NextRequest, checkOrigin: boolean) {
  if (checkOrigin && !verifySameOrigin(req)) {
    return { error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: NextResponse.json({ error: "Unauthenticated" }, { status: 401 }) };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, status, institution")
    .eq("id", user.id)
    .maybeSingle();

  const isSuperadmin = Boolean(
    user.app_metadata?.is_superadmin ||
      user.app_metadata?.role === "superadmin" ||
      user.email?.toLowerCase() === "guntur@arciexam.com" ||
      profile?.institution?.toLowerCase().includes("arci exam pusat") ||
      profile?.institution?.toLowerCase().includes("superadmin")
  );

  if (
    !profile ||
    profile.status !== "Aktif" ||
    profile.role !== "admin" ||
    !isSuperadmin
  ) {
    return {
      error: NextResponse.json(
        {
          error:
            "Hanya Superadmin / Owner aktif yang diizinkan mengakses tagihan & reporting",
        },
        { status: 403 }
      ),
    };
  }

  return { user, supabase };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeAdmin(req, false);
    if ("error" in auth && auth.error) return auth.error;
    const { supabase } = auth;

    const { data, error } = await supabase
      .from("invoices")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      const tableMissing =
        error.message.includes("schema cache") ||
        error.message.includes("does not exist");
      return NextResponse.json(
        { error: error.message, tableMissing, invoices: [] },
        { status: tableMissing ? 503 : 500 }
      );
    }

    return NextResponse.json({ invoices: data ?? [] });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat data tagihan" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeAdmin(req, true);
    if ("error" in auth && auth.error) return auth.error;
    const { user, supabase } = auth;

    const body = (await req.json()) as {
      invoiceNumber?: string;
      institutionId?: string | null;
      institutionName?: string;
      planName?: string;
      periodLabel?: string;
      studentQuota?: number;
      amountIdr?: number;
      dueDate?: string;
      status?: string;
      notes?: string;
    };

    const institutionName = (body.institutionName ?? "").trim();
    if (!institutionName) {
      return NextResponse.json(
        { error: "Nama sekolah / institusi wajib diisi" },
        { status: 400 }
      );
    }

    const amountIdr = Math.max(0, Math.round(Number(body.amountIdr ?? 0)));
    const studentQuota = Math.max(0, Math.round(Number(body.studentQuota ?? 100)));
    const status = ALLOWED_STATUSES.includes(
      body.status as (typeof ALLOWED_STATUSES)[number]
    )
      ? body.status!
      : "Belum Lunas";

    const invoiceNumber =
      (body.invoiceNumber ?? "").trim() ||
      `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;

    const { data, error } = await supabase
      .from("invoices")
      .insert({
        invoice_number: invoiceNumber,
        institution_id: body.institutionId || null,
        institution_name: institutionName,
        plan_name: (body.planName ?? "Paket Institusi").trim(),
        period_label: (body.periodLabel ?? "").trim(),
        student_quota: studentQuota,
        amount_idr: amountIdr,
        due_date: body.dueDate || null,
        status,
        paid_at: status === "Lunas" ? new Date().toISOString() : null,
        notes: (body.notes ?? "").trim(),
        created_by: user.id,
      })
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Gagal membuat tagihan baru" },
        { status: 400 }
      );
    }

    return NextResponse.json({ invoice: data }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat membuat tagihan" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authorizeAdmin(req, true);
    if ("error" in auth && auth.error) return auth.error;
    const { supabase } = auth;

    const body = (await req.json()) as {
      id?: string;
      institutionName?: string;
      planName?: string;
      periodLabel?: string;
      studentQuota?: number;
      amountIdr?: number;
      dueDate?: string | null;
      status?: string;
      notes?: string;
    };

    if (!body.id) {
      return NextResponse.json(
        { error: "Parameter id tagihan wajib diisi" },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {};
    if (body.institutionName !== undefined) {
      patch.institution_name = body.institutionName.trim();
    }
    if (body.planName !== undefined) patch.plan_name = body.planName.trim();
    if (body.periodLabel !== undefined) patch.period_label = body.periodLabel.trim();
    if (body.studentQuota !== undefined) {
      patch.student_quota = Math.max(0, Math.round(Number(body.studentQuota)));
    }
    if (body.amountIdr !== undefined) {
      patch.amount_idr = Math.max(0, Math.round(Number(body.amountIdr)));
    }
    if (body.dueDate !== undefined) patch.due_date = body.dueDate || null;
    if (body.notes !== undefined) patch.notes = body.notes.trim();
    if (
      body.status !== undefined &&
      ALLOWED_STATUSES.includes(body.status as (typeof ALLOWED_STATUSES)[number])
    ) {
      patch.status = body.status;
      patch.paid_at = body.status === "Lunas" ? new Date().toISOString() : null;
    }

    const { data, error } = await supabase
      .from("invoices")
      .update(patch)
      .eq("id", body.id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Gagal memperbarui tagihan" },
        { status: 400 }
      );
    }

    return NextResponse.json({ invoice: data });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat memperbarui tagihan" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authorizeAdmin(req, true);
    if ("error" in auth && auth.error) return auth.error;
    const { supabase } = auth;

    const id = req.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      return NextResponse.json(
        { error: "Parameter id tagihan wajib diisi" },
        { status: 400 }
      );
    }

    const { error } = await supabase.from("invoices").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghapus tagihan" },
      { status: 500 }
    );
  }
}
