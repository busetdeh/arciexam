import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ROLE_ROUTE: Record<string, string> = {
  mahasiswa: "/student",
  dosen: "/instructor",
  proctor: "/proctor",
  admin: "/admin",
};

function sanitizeNextPath(nextParam: string | null): string | null {
  if (!nextParam) return null;
  if (!nextParam.startsWith("/") || nextParam.startsWith("//")) return null;
  return nextParam;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextParam = sanitizeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .maybeSingle();

      const role = profile?.role ?? "mahasiswa";
      const target = nextParam ?? ROLE_ROUTE[role] ?? "/student";
      return NextResponse.redirect(`${origin}${target}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
