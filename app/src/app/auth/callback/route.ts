import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ROLE_ROUTE: Record<string, string> = {
  mahasiswa: "/student",
  dosen: "/instructor",
  proctor: "/proctor",
  admin: "/admin",
};

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const role = data.user?.user_metadata?.role as string | undefined;
      const target = nextParam ?? ROLE_ROUTE[role ?? "mahasiswa"] ?? "/student";
      return NextResponse.redirect(`${origin}${target}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
