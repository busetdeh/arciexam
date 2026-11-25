import { NextResponse } from "next/server";

export async function GET() {
  const supabaseUrlConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKeyConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const serviceRoleConfigured = Boolean(
    serviceKey &&
      !serviceKey.includes("your_service_role_key") &&
      !serviceKey.includes("PLACEHOLDER")
  );

  return NextResponse.json({
    ok: supabaseUrlConfigured && anonKeyConfigured,
    supabaseUrlConfigured,
    anonKeyConfigured,
    serviceRoleConfigured,
  });
}
