import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { createAdminClient } from "@/lib/supabase/adminServer";
import { createClient } from "@/lib/supabase/server";

async function authorizeBackupInstructor(req: NextRequest) {
  if (!verifySameOrigin(req)) {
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
    .select("role, status, can_manage_students")
    .eq("id", user.id)
    .maybeSingle();

  const allowed =
    profile &&
    profile.status === "Aktif" &&
    (profile.role === "admin" ||
      (profile.role === "dosen" && profile.can_manage_students));

  if (!allowed) {
    return {
      error: NextResponse.json(
        { error: "Anda tidak memiliki izin Guru Backup untuk manajemen siswa" },
        { status: 403 }
      ),
    };
  }

  return { user, supabase };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeBackupInstructor(req);
    if ("error" in auth && auth.error) return auth.error;

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server." },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
      unit?: string;
    };

    const name = (body.name ?? "").trim();
    const email = (body.email ?? "").trim();
    const password = (body.password ?? "").trim();
    const unit = (body.unit ?? "Sekolah / Kampus").trim();

    if (!name || !email || password.length < 6) {
      return NextResponse.json(
        { error: "Nama, email, dan sandi awal (min. 6 karakter) wajib diisi" },
        { status: 400 }
      );
    }

    const { data: created, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: name,
          role: "mahasiswa",
          institution: unit,
        },
      });

    if (createError || !created.user) {
      return NextResponse.json(
        { error: createError?.message ?? "Gagal membuat akun siswa" },
        { status: 400 }
      );
    }

    const { error: profileError } = await adminClient.from("profiles").upsert({
      id: created.user.id,
      email,
      full_name: name,
      role: "mahasiswa",
      institution: unit,
      status: "Aktif",
    });

    if (profileError) {
      return NextResponse.json(
        { error: profileError.message },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        student: {
          id: created.user.id,
          name,
          email,
          role: "Siswa / Mahasiswa" as const,
          unit,
          status: "Aktif" as const,
          canManageStudents: false,
        },
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat menambah siswa" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authorizeBackupInstructor(req);
    if ("error" in auth && auth.error) return auth.error;
    const { supabase } = auth;

    const body = (await req.json()) as {
      id?: string;
      status?: "Aktif" | "Nonaktif";
    };

    if (!body.id || !body.status || !["Aktif", "Nonaktif"].includes(body.status)) {
      return NextResponse.json(
        { error: "Parameter id dan status tidak valid" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("profiles")
      .update({ status: body.status })
      .eq("id", body.id)
      .eq("role", "mahasiswa");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, id: body.id, status: body.status });
  } catch {
    return NextResponse.json(
      { error: "Gagal memperbarui status siswa" },
      { status: 500 }
    );
  }
}
