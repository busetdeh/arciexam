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
          initial_password: password,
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
          initial_password: password,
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

async function verifyAdminAndGetClient(req: NextRequest) {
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
    return {
      error: NextResponse.json(
        { error: "Hanya Admin Institusi aktif yang diizinkan" },
        { status: 403 }
      ),
    };
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (
    !supabaseUrl ||
    !serviceKey ||
    serviceKey.includes("your_service_role_key") ||
    serviceKey.includes("PLACEHOLDER")
  ) {
    return {
      error: NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server." },
        { status: 503 }
      ),
    };
  }

  const adminClient = createSupabaseAdmin(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return { user, supabase, adminClient };
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await verifyAdminAndGetClient(req);
    if ("error" in auth && auth.error) return auth.error;
    const { supabase, adminClient } = auth;

    const body = (await req.json()) as {
      action?: string;
      id?: string;
      ids?: string[];
      email?: string;
      name?: string;
      unit?: string;
      className?: string;
      schoolName?: string;
      role?: string;
      status?: "Aktif" | "Nonaktif";
      canManageStudents?: boolean;
    };

    if (body.action === "reset-password") {
      const email = (body.email ?? "").trim();
      if (!email) {
        return NextResponse.json(
          { error: "Email wajib diisi" },
          { status: 400 }
        );
      }
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${req.nextUrl.origin}/auth/callback`,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({
        ok: true,
        message: `Email reset sandi dikirim ke ${email}`,
      });
    }

    if (body.action === "update" && body.id) {
      const patch: Record<string, unknown> = {};
      if (body.name !== undefined) patch.full_name = body.name.trim();
      if (body.unit !== undefined) patch.institution = body.unit.trim();
      if (body.role && ROLE_TO_DB[body.role]) {
        patch.role = ROLE_TO_DB[body.role];
      }
      if (body.status === "Aktif" || body.status === "Nonaktif") {
        patch.status = body.status;
      }
      if (typeof body.canManageStudents === "boolean") {
        patch.can_manage_students = body.canManageStudents;
      }

      const { error: profErr } = await adminClient
        .from("profiles")
        .update(patch)
        .eq("id", body.id);

      if (profErr) {
        return NextResponse.json({ error: profErr.message }, { status: 400 });
      }

      return NextResponse.json({ ok: true, id: body.id });
    }

    if (
      body.action === "bulk-update" &&
      Array.isArray(body.ids) &&
      body.ids.length > 0
    ) {
      const targetIds = body.ids.slice(0, 200);
      const patch: Record<string, unknown> = {};
      if (body.status === "Aktif" || body.status === "Nonaktif") {
        patch.status = body.status;
      }
      if (body.role && ROLE_TO_DB[body.role]) {
        patch.role = ROLE_TO_DB[body.role];
      }
      if (body.unit !== undefined) {
        patch.institution = body.unit.trim();
      } else if (body.className !== undefined && body.schoolName) {
        const cls = body.className.trim();
        patch.institution = cls
          ? `${body.schoolName.trim()} (${cls})`
          : body.schoolName.trim();
      }

      if (Object.keys(patch).length === 0) {
        return NextResponse.json(
          { error: "Tidak ada perubahan yang dipilih" },
          { status: 400 }
        );
      }

      const { error: bulkErr } = await adminClient
        .from("profiles")
        .update(patch)
        .in("id", targetIds);

      if (bulkErr) {
        return NextResponse.json({ error: bulkErr.message }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        updatedCount: targetIds.length,
        patch,
      });
    }

    return NextResponse.json(
      { error: "Aksi atau parameter tidak valid" },
      { status: 400 }
    );
  } catch {
    return NextResponse.json(
      { error: "Gagal memperbarui data pengguna" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await verifyAdminAndGetClient(req);
    if ("error" in auth && auth.error) return auth.error;
    const { adminClient } = auth;

    const body = (await req.json()) as {
      users?: Array<{
        name: string;
        email: string;
        password?: string;
        role: string;
        unit: string;
      }>;
    };

    const rows = Array.isArray(body.users) ? body.users.slice(0, 200) : [];
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "Daftar pengguna CSV kosong" },
        { status: 400 }
      );
    }

    const createdUsers: Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      unit: string;
      status: "Aktif";
      canManageStudents: boolean;
      initial_password: string;
    }> = [];
    const errors: Array<{ email: string; error: string }> = [];

    for (const row of rows) {
      const name = (row.name ?? "").trim();
      const email = (row.email ?? "").trim();
      const password = (row.password ?? "Password123!").trim();
      const finalPassword = password.length >= 6 ? password : "Password123!";
      const unit = (row.unit ?? "Institusi").trim();
      const uiRole = row.role ?? "Siswa / Mahasiswa";
      const dbRole = ROLE_TO_DB[uiRole] ?? "mahasiswa";

      if (!name || !email) {
        errors.push({ email: email || "(kosong)", error: "Nama atau email kosong" });
        continue;
      }

      const { data: created, error: createError } =
        await adminClient.auth.admin.createUser({
          email,
          password: finalPassword,
          email_confirm: true,
          user_metadata: {
            full_name: name,
            role: dbRole,
            institution: unit,
            initial_password: finalPassword,
          },
        });

      if (createError || !created.user) {
        errors.push({
          email,
          error: createError?.message ?? "Gagal membuat akun Auth",
        });
        continue;
      }

      const { error: profErr } = await adminClient.from("profiles").upsert({
        id: created.user.id,
        email,
        full_name: name,
        role: dbRole,
        institution: unit,
        can_manage_students: dbRole === "admin",
        status: "Aktif",
      });

      if (profErr) {
        errors.push({ email, error: profErr.message });
        continue;
      }

      createdUsers.push({
        id: created.user.id,
        name,
        email,
        role: uiRole,
        unit,
        status: "Aktif",
        canManageStudents: dbRole === "admin",
        initial_password: finalPassword,
      });
    }

    return NextResponse.json({
      createdUsers,
      createdCount: createdUsers.length,
      errorCount: errors.length,
      errors,
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat impor CSV" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await verifyAdminAndGetClient(req);
    if ("error" in auth && auth.error) return auth.error;
    const { user, adminClient } = auth;

    const singleId = req.nextUrl.searchParams.get("id")?.trim() ?? "";
    const idsParam = req.nextUrl.searchParams.get("ids")?.trim() ?? "";
    let targetIds: string[] = [];

    if (singleId) {
      targetIds = [singleId];
    } else if (idsParam) {
      targetIds = idsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      try {
        const body = (await req.json()) as { ids?: string[] };
        if (Array.isArray(body.ids)) {
          targetIds = body.ids.map((s) => String(s).trim()).filter(Boolean);
        }
      } catch {
        // no body
      }
    }

    if (targetIds.length === 0) {
      return NextResponse.json(
        { error: "Parameter id atau ids pengguna wajib diisi" },
        { status: 400 }
      );
    }

    const filteredIds = targetIds.filter((id) => id !== user.id).slice(0, 200);
    if (filteredIds.length === 0) {
      return NextResponse.json(
        { error: "Admin tidak dapat menghapus akunnya sendiri" },
        { status: 400 }
      );
    }

    let deletedCount = 0;
    const failedIds: string[] = [];

    for (const targetId of filteredIds) {
      const { error: deleteError } =
        await adminClient.auth.admin.deleteUser(targetId);
      if (deleteError) {
        failedIds.push(targetId);
        continue;
      }
      await adminClient.from("profiles").delete().eq("id", targetId);
      deletedCount++;
    }

    return NextResponse.json({
      ok: deletedCount > 0,
      deletedCount,
      failedIds,
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghapus pengguna" },
      { status: 500 }
    );
  }
}
