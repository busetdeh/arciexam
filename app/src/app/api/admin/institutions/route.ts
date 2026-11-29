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

    const [{ data, error }, { data: allInvoices }] = await Promise.all([
      query,
      supabase
        .from("invoices")
        .select("institution_id, institution_name, plan_name, status, created_at")
        .order("created_at", { ascending: false }),
    ]);

    if (error) {
      const tableMissing =
        error.message.includes("schema cache") ||
        error.message.includes("does not exist");
      return NextResponse.json(
        { error: error.message, tableMissing, institutions: [] },
        { status: tableMissing ? 503 : 500 }
      );
    }

    const planMap = new Map<string, string>();
    const planNameMap = new Map<string, string>();
    for (const inv of allInvoices ?? []) {
      if (inv.status !== "Dibatalkan") {
        if (inv.institution_id && !planMap.has(inv.institution_id)) {
          planMap.set(inv.institution_id, inv.plan_name);
        }
        const lowerName = (inv.institution_name ?? "").trim().toLowerCase();
        if (lowerName && !planNameMap.has(lowerName)) {
          planNameMap.set(lowerName, inv.plan_name);
        }
      }
    }

    const enriched = (data ?? []).map((inst) => ({
      ...inst,
      plan_name:
        planMap.get(inst.id) ||
        planNameMap.get(inst.name.trim().toLowerCase()) ||
        "Starter Ujian Sekolah",
    }));

    return NextResponse.json({
      institutions: enriched,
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
      selectedPlan?: string;
      billingCycle?: string;
      invoiceStatus?: "Lunas" | "Belum Lunas";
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

    // Auto-create initial invoice for the selected plan
    const PLAN_DEFAULTS: Record<
      string,
      { quota: number; amount: number; cycle: string }
    > = {
      "Starter Ujian Sekolah": {
        quota: 150,
        amount: 750000,
        cycle: "Per Bulan",
      },
      "Pro Ujian + AI Proctoring": {
        quota: 500,
        amount: 1750000,
        cycle: "Per Bulan",
      },
      "Enterprise Kampus & Dinas": {
        quota: 3000,
        amount: 7500000,
        cycle: "Per Semester",
      },
    };

    const selectedPlan = (body.selectedPlan ?? "Starter Ujian Sekolah").trim();
    const planMeta = PLAN_DEFAULTS[selectedPlan] ?? {
      quota: 150,
      amount: 750000,
      cycle: "Per Bulan",
    };
    const invStatus =
      body.invoiceStatus === "Belum Lunas" ? "Belum Lunas" : "Lunas";
    const invCycle = (body.billingCycle ?? planMeta.cycle).trim();
    const invNumber = `INV-${new Date().getFullYear()}${String(
      new Date().getMonth() + 1
    ).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;

    await supabase.from("invoices").insert({
      invoice_number: invNumber,
      institution_id: institution.id,
      institution_name: name,
      plan_name: selectedPlan,
      period_label: invCycle,
      student_quota: planMeta.quota,
      amount_idr: planMeta.amount,
      status: invStatus,
      paid_at: invStatus === "Lunas" ? new Date().toISOString() : null,
      notes: `Paket otomatis terdaftar saat pendaftaran sekolah oleh Superadmin (${selectedPlan})`,
      created_by: user.id,
    });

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
      {
        institution: { ...institution, plan_name: selectedPlan },
        createdAdmin,
        adminWarning,
      },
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
      plan_name?: string;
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

    const updatedPlan = body.plan_name?.trim();
    if (updatedPlan) {
      const invNumber = `INV-${new Date().getFullYear()}${String(
        new Date().getMonth() + 1
      ).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
      await supabase.from("invoices").insert({
        invoice_number: invNumber,
        institution_id: data.id,
        institution_name: data.name,
        plan_name: updatedPlan,
        period_label: updatedPlan.includes("Enterprise")
          ? "Per Semester"
          : "Per Bulan",
        amount: updatedPlan.includes("Enterprise")
          ? 7500000
          : updatedPlan.includes("Pro")
          ? 1750000
          : 750000,
        status: "Lunas",
        payment_method: "Transfer Bank",
      });
    }

    return NextResponse.json({
      institution: {
        ...data,
        ...(updatedPlan ? { plan_name: updatedPlan } : {}),
      },
    });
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
