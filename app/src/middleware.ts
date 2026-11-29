import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DUMMY_ACCOUNTS } from "@/data/dummyAccounts";
import { DEMO_SESSION_COOKIE } from "@/lib/multiSession";

const STUDENT_ROUTES = ["/student"];
const STAFF_ROUTES = ["/instructor", "/proctor", "/admin"];

function matchesRoute(pathname: string, routes: string[]) {
  return routes.some((r) => pathname === r || pathname.startsWith(r + "/"));
}

function getDefaultRouteForRole(role: string): string {
  switch (role) {
    case "dosen":
      return "/instructor";
    case "proctor":
      return "/proctor";
    case "admin":
      return "/admin";
    case "mahasiswa":
      return "/student";
    default:
      return "/login";
  }
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { pathname } = request.nextUrl;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Demo accounts are client-side sessions used for local multi-tab testing.
  // The cookie only acts as a route gate; the active account remains isolated
  // per tab through sessionStorage and is never trusted for real API auth.
  const demoSessionParam = request.nextUrl.searchParams.get("session");
  const demoSessionId =
    demoSessionParam || request.cookies.get(DEMO_SESSION_COOKIE)?.value;
  const validDemoSession =
    Boolean(demoSessionId) &&
    DUMMY_ACCOUNTS.some((account) => `sess-${account.id}` === demoSessionId);

  if (validDemoSession && demoSessionParam) {
    response.cookies.set(DEMO_SESSION_COOKIE, demoSessionId!, {
      path: "/",
      sameSite: "lax",
    });
  }

  const isStudentRoute = matchesRoute(pathname, STUDENT_ROUTES);
  const isStaffRoute = matchesRoute(pathname, STAFF_ROUTES);

  if (!isStudentRoute && !isStaffRoute) {
    return response;
  }

  if (!user) {
    if (validDemoSession) {
      return response;
    }
    const loginPath = isStudentRoute ? "/login" : "/staff/login";
    const redirectUrl = new URL(loginPath, request.url);
    redirectUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  // Strictly read role & status from DB profiles table (never trust cookies or user_metadata)
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, status, can_manage_students, institution")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile || profile.status !== "Aktif") {
    const loginPath = isStudentRoute ? "/login" : "/staff/login";
    return NextResponse.redirect(
      new URL(`${loginPath}?error=unauthorized`, request.url)
    );
  }

  const role = profile.role;
  const isSuperadmin = Boolean(
    user.app_metadata?.is_superadmin ||
      user.app_metadata?.role === "superadmin" ||
      user.email?.toLowerCase() === "guntur@arciexam.com" ||
      profile.institution?.toLowerCase().includes("arci exam pusat") ||
      profile.institution?.toLowerCase().includes("superadmin")
  );

  if (isStudentRoute) {
    if (["dosen", "proctor", "admin"].includes(role)) {
      return NextResponse.redirect(
        new URL(getDefaultRouteForRole(role), request.url)
      );
    }
    if (role !== "mahasiswa") {
      return NextResponse.redirect(new URL("/login?error=unauthorized", request.url));
    }
  }

  if (isStaffRoute) {
    // 1. Proctor Console: /proctor
    // Guru / Dosen strictly cannot access /proctor
    if (pathname.startsWith("/proctor")) {
      if (!["proctor", "admin"].includes(role)) {
        return NextResponse.redirect(
          new URL(getDefaultRouteForRole(role) + "?error=unauthorized", request.url)
        );
      }
    }

    // 2. Instructor: /instructor
    // Pengawas / Proctor strictly cannot access /instructor or /instructor/analytics
    if (pathname.startsWith("/instructor")) {
      if (!["dosen", "admin"].includes(role)) {
        return NextResponse.redirect(
          new URL(getDefaultRouteForRole(role) + "?error=unauthorized", request.url)
        );
      }

      // Special subroute: /instructor/students
      // Guru / Dosen dengan izin khusus dapat menambah siswa jika can_manage_students = true
      if (pathname.startsWith("/instructor/students")) {
        const canManage =
          Boolean(profile.can_manage_students) ||
          role === "admin" ||
          isSuperadmin;
        if (!canManage) {
          return NextResponse.redirect(
            new URL("/instructor?error=unauthorized", request.url)
          );
        }
      }
    }

    // 3. Admin: /admin
    if (pathname.startsWith("/admin")) {
      if (role !== "admin") {
        return NextResponse.redirect(
          new URL(getDefaultRouteForRole(role) + "?error=unauthorized", request.url)
        );
      }

      // Subroutes reserved only for Superadmin / Owner:
      const SUPERADMIN_ONLY_ROUTES = [
        "/admin/billing",
        "/admin/portal-content",
        "/admin/pricing",
        "/admin/settings",
      ];
      const isSuperadminOnly = SUPERADMIN_ONLY_ROUTES.some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
      );

      if (isSuperadminOnly && !isSuperadmin) {
        // Operator Sekolah trying to access superadmin-only pages
        return NextResponse.redirect(
          new URL("/admin?error=unauthorized", request.url)
        );
      }
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
