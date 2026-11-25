import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_SECTIONS = [
  "hero",
  "announcement",
  "feature",
  "pricing",
  "faq",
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
            "Hanya Superadmin / Owner aktif yang dapat mengelola konten portal",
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
      .from("portal_contents")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("updated_at", { ascending: false });

    if (error) {
      const tableMissing =
        error.message.includes("schema cache") ||
        error.message.includes("does not exist");
      return NextResponse.json(
        { error: error.message, tableMissing, contents: [] },
        { status: tableMissing ? 503 : 500 }
      );
    }

    return NextResponse.json({ contents: data ?? [] });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat konten portal" },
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
      section?: string;
      slug?: string;
      title?: string;
      subtitle?: string;
      body?: string;
      badge?: string;
      ctaLabel?: string;
      ctaHref?: string;
      sortOrder?: number;
      isPublished?: boolean;
    };

    const title = (body.title ?? "").trim();
    if (!title) {
      return NextResponse.json(
        { error: "Judul konten wajib diisi" },
        { status: 400 }
      );
    }

    const section = ALLOWED_SECTIONS.includes(
      body.section as (typeof ALLOWED_SECTIONS)[number]
    )
      ? body.section!
      : "announcement";

    const slug =
      (body.slug ?? "").trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-") ||
      `${section}-${Date.now().toString(36)}`;

    const { data, error } = await supabase
      .from("portal_contents")
      .upsert(
        {
          section,
          slug,
          title,
          subtitle: (body.subtitle ?? "").trim(),
          body: (body.body ?? "").trim(),
          badge: (body.badge ?? "").trim(),
          cta_label: (body.ctaLabel ?? "").trim(),
          cta_href: (body.ctaHref ?? "").trim(),
          sort_order: Number(body.sortOrder ?? 0) || 0,
          is_published: body.isPublished ?? true,
          updated_by: user.id,
        },
        { onConflict: "slug" }
      )
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Gagal menyimpan konten portal" },
        { status: 400 }
      );
    }

    return NextResponse.json({ content: data }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat menyimpan konten" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authorizeAdmin(req, true);
    if ("error" in auth && auth.error) return auth.error;
    const { user, supabase } = auth;

    const body = (await req.json()) as {
      id?: string;
      section?: string;
      title?: string;
      subtitle?: string;
      body?: string;
      badge?: string;
      ctaLabel?: string;
      ctaHref?: string;
      sortOrder?: number;
      isPublished?: boolean;
    };

    if (!body.id) {
      return NextResponse.json(
        { error: "Parameter id konten wajib diisi" },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = { updated_by: user.id };
    if (
      body.section !== undefined &&
      ALLOWED_SECTIONS.includes(body.section as (typeof ALLOWED_SECTIONS)[number])
    ) {
      patch.section = body.section;
    }
    if (body.title !== undefined) patch.title = body.title.trim();
    if (body.subtitle !== undefined) patch.subtitle = body.subtitle.trim();
    if (body.body !== undefined) patch.body = body.body.trim();
    if (body.badge !== undefined) patch.badge = body.badge.trim();
    if (body.ctaLabel !== undefined) patch.cta_label = body.ctaLabel.trim();
    if (body.ctaHref !== undefined) patch.cta_href = body.ctaHref.trim();
    if (body.sortOrder !== undefined) patch.sort_order = Number(body.sortOrder) || 0;
    if (typeof body.isPublished === "boolean") patch.is_published = body.isPublished;

    const { data, error } = await supabase
      .from("portal_contents")
      .update(patch)
      .eq("id", body.id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Gagal memperbarui konten" },
        { status: 400 }
      );
    }

    return NextResponse.json({ content: data });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat memperbarui konten" },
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
        { error: "Parameter id konten wajib diisi" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("portal_contents")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghapus konten" },
      { status: 500 }
    );
  }
}
