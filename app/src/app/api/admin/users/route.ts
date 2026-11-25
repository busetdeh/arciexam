import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { createClient } from "@/lib/supabase/server";

const ROLE_TO_DB: Record<string, "mahasiswa" | "dosen" | "proctor" | "admin"> = {
  "Siswa / Mahasiswa": "mahasiswa",
  "Guru / Dosen": "dosen",
  Pengawas: "proctor",
  "Admin Institusi": "admin",
};

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const { data: callerProfile } = await supabase
      .from("profiles")
      .select("role, status")
      .eq("id", user.id)
      .maybeSingle();

    if (
      !callerProfile ||
      callerProfile.status !== "Aktif" ||
      callerProfile.role !== "admin"
    ) {
      return NextResponse.json(
        { error: "Hanya Admin Institusi aktif yang dapat menambah pengguna" },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
      role?: string;
      unit?: string;
    };

    const name = (body.name ?? "").trim();
    const email = (body.email ?? "").trim();
    const password = (body.password ?? "").trim();
    const unit = (body.unit ?? "Institusi").trim();
    const dbRole = ROLE_TO_DB[body.role ?? "Siswa / Mahasiswa"] ?? "mahasiswa";

    if (!name || !email || password.length < 6) {
      return NextResponse.json(
        { error: "Nama, email, dan kata sandi (min. 6 karakter) wajib diisi" },
        { status: 400 }
      );
    }

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (
      !supabaseUrl ||
      !serviceKey ||
      serviceKey.includes("your_service_role_key") ||
      serviceKey.includes("PLACEHOLDER")
    ) {
      return NextResponse.json(
        {
          error:
            "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server (.env.local) untuk membuat akun Auth.",
        },
        { status: 503 }
      );
    }

    const adminClient = createSupabaseAdmin(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: created, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: name,
          role: dbRole,
          institution: unit,
        },
      });

    if (createError || !created.user) {
      return NextResponse.json(
        { error: createError?.message ?? "Gagal membuat pengguna di Supabase Auth" },
        { status: 400 }
      );
    }

    const { error: profileError } = await adminClient.from("profiles").upsert({
      id: created.user.id,
      email,
      full_name: name,
      role: dbRole,
      institution: unit,
      status: "Aktif",
    });

    if (profileError) {
      return NextResponse.json(
        { error: `User Auth dibuat, tetapi profil gagal disimpan: ${profileError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        user: {
          id: created.user.id,
          name,
          email,
          role: body.role ?? "Siswa / Mahasiswa",
          unit,
          status: "Aktif" as const,
          canManageStudents: dbRole === "admin",
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[/api/admin/users] unexpected error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat membuat pengguna" },
      { status: 500 }
    );
  }
}
