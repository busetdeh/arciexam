import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";

export function isServiceRoleConfigured(): boolean {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      serviceKey &&
      !serviceKey.includes("your_service_role_key") &&
      !serviceKey.includes("PLACEHOLDER")
  );
}

export function createAdminClient() {
  if (!isServiceRoleConfigured()) return null;
  return createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}
