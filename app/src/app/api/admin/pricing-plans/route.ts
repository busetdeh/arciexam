import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_CYCLES = [
  "Per Sesi Ujian",
  "Per Bulan",
  "Per Semester",
  "Per Tahun",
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
            "Hanya Superadmin / Owner aktif yang dapat mengelola paket harga",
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
      .from("pricing_plans")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      const tableMissing =
        error.message.includes("schema cache") ||
        error.message.includes("does not exist");
      return NextResponse.json(
        { error: error.message, tableMissing, plans: [] },
        { status: tableMissing ? 503 : 500 }
      );
    }

    return NextResponse.json({ plans: data ?? [] });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat daftar paket harga" },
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
      code?: string;
      name?: string;
      targetLevel?: string;
      billingCycle?: string;
      priceIdr?: number;
      studentQuota?: number;
      proctoringIncluded?: boolean;
      features?: string[];
      isPopular?: boolean;
      isActive?: boolean;
      sortOrder?: number;
    };

    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Nama paket harga wajib diisi" },
        { status: 400 }
      );
    }

    const code =
      (body.code ?? "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-_]/g, "-") ||
      `PLAN-${Date.now().toString(36).toUpperCase()}`;

    const billingCycle = ALLOWED_CYCLES.includes(
      body.billingCycle as (typeof ALLOWED_CYCLES)[number]
    )
      ? body.billingCycle!
      : "Per Bulan";

    const features = Array.isArray(body.features)
      ? body.features.map((f) => String(f).trim()).filter(Boolean)
      : [];

    const { data, error } = await supabase
      .from("pricing_plans")
      .upsert(
        {
          code,
          name,
          target_level: (body.targetLevel ?? "SMP / SMA / SMK").trim(),
          billing_cycle: billingCycle,
          price_idr: Math.max(0, Math.round(Number(body.priceIdr ?? 0))),
          student_quota: Math.max(0, Math.round(Number(body.studentQuota ?? 100))),
          proctoring_included: body.proctoringIncluded ?? true,
          features,
          is_popular: Boolean(body.isPopular),
          is_active: body.isActive ?? true,
          sort_order: Number(body.sortOrder ?? 0) || 0,
          created_by: user.id,
        },
        { onConflict: "code" }
      )
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Gagal menyimpan paket harga" },
        { status: 400 }
      );
    }

    return NextResponse.json({ plan: data }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat menyimpan paket" },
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
      name?: string;
      targetLevel?: string;
      billingCycle?: string;
      priceIdr?: number;
      studentQuota?: number;
      proctoringIncluded?: boolean;
      features?: string[];
      isPopular?: boolean;
      isActive?: boolean;
      sortOrder?: number;
    };

    if (!body.id) {
      return NextResponse.json(
        { error: "Parameter id paket wajib diisi" },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name.trim();
    if (body.targetLevel !== undefined) patch.target_level = body.targetLevel.trim();
    if (
      body.billingCycle !== undefined &&
      ALLOWED_CYCLES.includes(body.billingCycle as (typeof ALLOWED_CYCLES)[number])
    ) {
      patch.billing_cycle = body.billingCycle;
    }
    if (body.priceIdr !== undefined) {
      patch.price_idr = Math.max(0, Math.round(Number(body.priceIdr)));
    }
    if (body.studentQuota !== undefined) {
      patch.student_quota = Math.max(0, Math.round(Number(body.studentQuota)));
    }
    if (typeof body.proctoringIncluded === "boolean") {
      patch.proctoring_included = body.proctoringIncluded;
    }
    if (Array.isArray(body.features)) {
      patch.features = body.features.map((f) => String(f).trim()).filter(Boolean);
    }
    if (typeof body.isPopular === "boolean") patch.is_popular = body.isPopular;
    if (typeof body.isActive === "boolean") patch.is_active = body.isActive;
    if (body.sortOrder !== undefined) patch.sort_order = Number(body.sortOrder) || 0;

    const { data, error } = await supabase
      .from("pricing_plans")
      .update(patch)
      .eq("id", body.id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Gagal memperbarui paket harga" },
        { status: 400 }
      );
    }

    return NextResponse.json({ plan: data });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat memperbarui paket" },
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
        { error: "Parameter id paket wajib diisi" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("pricing_plans")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghapus paket harga" },
      { status: 500 }
    );
  }
}
