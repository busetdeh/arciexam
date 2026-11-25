import { NextRequest, NextResponse } from "next/server";
import { isRootOwner } from "@/app/admin/nav";
import { verifySameOrigin } from "@/lib/security/csrf";
import { createAdminClient } from "@/lib/supabase/adminServer";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_LEVELS = [
  "SMP",
  "SMA/SMU",
  "SMK",
  "Perguruan Tinggi",
  "Lainnya",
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
    .select("role, status, email, institution")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.status !== "Aktif" || profile.role !== "admin") {
    return {
      error: NextResponse.json(
        { error: "Hanya Superadmin / Admin Institusi aktif yang diizinkan" },
        { status: 403 }
      ),
    };
  }

  return { user, supabase, profile };
}

async function checkMultiSchoolAccess(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profile: { email?: string | null; institution?: string | null }
) {
  if (isRootOwner({ email: profile.email ?? "", institution: profile.institution ?? "" })) {
    return {
      isOwner: true,
      canMultiSchool: true,
      activePlan: "Root / Owner",
      ownInstitution: null as string | null,
    };
  }

  const rawInst = (profile.institution ?? "").trim();
  const baseSchool = rawInst.replace(/\s*\([^)]+\)\s*$/, "").trim();

  let activePlan = "Belum Ada Paket Aktif";
  let canMultiSchool = false;

  if (baseSchool) {
    const { data: invoices } = await supabase
      .from("invoices")
      .select("plan_name, status, created_at")
      .ilike("institution_name", `%${baseSchool}%`)
      .order("created_at", { ascending: false })
      .limit(10);

    const validInvoices = (invoices ?? []).filter(
      (inv) => inv.status !== "Dibatalkan"
    );
    if (validInvoices.length > 0) {
      activePlan = validInvoices[0].plan_name;
      canMultiSchool = validInvoices.some((inv) =>
        (inv.plan_name ?? "").toLowerCase().includes("enterprise")
      );
    }
  }

  return {
    isOwner: false,
    canMultiSchool,
    activePlan,
    ownInstitution: baseSchool || null,
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeAdmin(req, false);
    if ("error" in auth && auth.error) return auth.error;
    const { supabase, profile } = auth;
    const access = await checkMultiSchoolAccess(supabase, profile);

    const detailId = req.nextUrl.searchParams.get("id")?.trim();
    if (detailId) {
      const { data: institution, error: instErr } = await supabase
        .from("institutions")
        .select("*")
        .eq("id", detailId)
        .maybeSingle();

      if (instErr || !institution) {
        return NextResponse.json(
          { error: instErr?.message ?? "Sekolah tidak ditemukan" },
          { status: 404 }
        );
      }

      if (
        !access.canMultiSchool &&
        access.ownInstitution &&
        !institution.name.toLowerCase().includes(access.ownInstitution.toLowerCase())
      ) {
        return NextResponse.json(
          {
            error:
              "Akses ditolak: Operator non-Enterprise hanya dapat mengelola sekolahnya sendiri.",
          },
          { status: 403 }
        );
      }

      const [{ data: users }, { data: invoices }] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, email, full_name, role, institution, can_manage_students, status, created_at")
          .ilike("institution", `%${institution.name}%`)
          .order("created_at", { ascending: false }),
        supabase
          .from("invoices")
          .select("*")
          .or(`institution_id.eq.${detailId},institution_name.ilike.%${institution.name}%`)
          .order("created_at", { ascending: false }),
      ]);

      const passwordMap = new Map<string, string>();
      const adminClient = createAdminClient();
      if (adminClient && users && users.length > 0) {
        const { data: authList } = await adminClient.auth.admin.listUsers({
          perPage: 1000,
        });
        for (const authUser of authList?.users ?? []) {
          const initialPw = authUser.user_metadata?.initial_password;
          if (typeof initialPw === "string" && initialPw.length > 0) {
            passwordMap.set(authUser.id, initialPw);
          }
        }
      }

      const enrichedUsers = (users ?? []).map((u) => ({
        ...u,
        initial_password: passwordMap.get(u.id) ?? null,
      }));

      return NextResponse.json({
        institution,
        users: enrichedUsers,
        invoices: invoices ?? [],
      });
    }

    let query = supabase
      .from("institutions")
      .select("*")
      .order("created_at", { ascending: false });

    if (!access.canMultiSchool && access.ownInstitution) {
      query = query.ilike("name", `%${access.ownInstitution}%`);
    }

    const { data, error } = await query;

    if (error) {
      const tableMissing =
        error.message.includes("schema cache") ||
        error.message.includes("does not exist");
      return NextResponse.json(
        { error: error.message, tableMissing, institutions: [] },
        { status: tableMissing ? 503 : 500 }
      );
    }

    return NextResponse.json({
      institutions: data ?? [],
      isOwner: access.isOwner,
      canMultiSchool: access.canMultiSchool,
      activePlan: access.activePlan,
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat daftar sekolah" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeAdmin(req, true);
    if ("error" in auth && auth.error) return auth.error;
    const { user, supabase, profile } = auth;

    const access = await checkMultiSchoolAccess(supabase, profile);
    if (!access.canMultiSchool) {
      return NextResponse.json(
        {
          error: `Paket saat ini (${access.activePlan}) tidak mendukung Multi-School. Upgrade ke paket Enterprise untuk menambah sekolah baru.`,
        },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      name?: string;
      level?: string;
      npsn?: string;
      city?: string;
      address?: string;
      contactEmail?: string;
      createAdmin?: boolean;
      adminName?: string;
      adminEmail?: string;
      adminPassword?: string;
    };

    const name = (body.name ?? "").trim();
    const level = ALLOWED_LEVELS.includes(
      body.level as (typeof ALLOWED_LEVELS)[number]
    )
      ? body.level!
      : "SMA/SMU";

    if (!name) {
      return NextResponse.json(
        { error: "Nama sekolah / institusi wajib diisi" },
        { status: 400 }
      );
    }

    const { data: institution, error: insertError } = await supabase
      .from("institutions")
      .insert({
        name,
        level,
        npsn: (body.npsn ?? "").trim(),
        city: (body.city ?? "").trim(),
        address: (body.address ?? "").trim(),
        contact_email: (body.contactEmail ?? "").trim(),
        status: "Aktif",
        created_by: user.id,
      })
      .select("*")
      .single();

    if (insertError || !institution) {
      return NextResponse.json(
        { error: insertError?.message ?? "Gagal menyimpan sekolah baru" },
        { status: 400 }
      );
    }

    let createdAdmin: { id: string; email: string; name: string } | null = null;
    let adminWarning: string | null = null;

    if (body.createAdmin) {
      const adminName = (body.adminName ?? "").trim();
      const adminEmail = (body.adminEmail ?? "").trim();
      const adminPassword = (body.adminPassword ?? "").trim();

      if (!adminName || !adminEmail || adminPassword.length < 6) {
        adminWarning =
          "Sekolah berhasil dibuat, tetapi data Admin Sekolah tidak lengkap (sandi min. 6 karakter).";
      } else {
        const adminClient = createAdminClient();
        if (!adminClient) {
          adminWarning =
            "Sekolah berhasil dibuat, tetapi SUPABASE_SERVICE_ROLE_KEY belum siap untuk membuat akun Auth.";
        } else {
          const { data: created, error: createErr } =
            await adminClient.auth.admin.createUser({
              email: adminEmail,
              password: adminPassword,
              email_confirm: true,
              user_metadata: {
                full_name: adminName,
                role: "admin",
                institution: name,
              },
            });

          if (createErr || !created.user) {
            adminWarning = `Sekolah berhasil dibuat, namun gagal membuat Admin Sekolah: ${
              createErr?.message ?? "unknown error"
            }`;
          } else {
            await adminClient.from("profiles").upsert({
              id: created.user.id,
              email: adminEmail,
              full_name: adminName,
              role: "admin",
              institution: name,
              can_manage_students: true,
              status: "Aktif",
            });
            createdAdmin = {
              id: created.user.id,
              email: adminEmail,
              name: adminName,
            };
          }
        }
      }
    }

    return NextResponse.json(
      { institution, createdAdmin, adminWarning },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat membuat sekolah" },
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
      level?: string;
      npsn?: string;
      city?: string;
      address?: string;
      contactEmail?: string;
      status?: "Aktif" | "Nonaktif";
    };

    if (!body.id) {
      return NextResponse.json(
        { error: "Parameter id sekolah wajib diisi" },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name.trim();
    if (
      body.level !== undefined &&
      ALLOWED_LEVELS.includes(body.level as (typeof ALLOWED_LEVELS)[number])
    ) {
      patch.level = body.level;
    }
    if (body.npsn !== undefined) patch.npsn = body.npsn.trim();
    if (body.city !== undefined) patch.city = body.city.trim();
    if (body.address !== undefined) patch.address = body.address.trim();
    if (body.contactEmail !== undefined) {
      patch.contact_email = body.contactEmail.trim();
    }
    if (body.status === "Aktif" || body.status === "Nonaktif") {
      patch.status = body.status;
    }

    const { data, error } = await supabase
      .from("institutions")
      .update(patch)
      .eq("id", body.id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Gagal memperbarui data sekolah" },
        { status: 400 }
      );
    }

    return NextResponse.json({ institution: data });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan server saat memperbarui sekolah" },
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
        { error: "Parameter id sekolah wajib diisi" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("institutions")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghapus sekolah" },
      { status: 500 }
    );
  }
}
