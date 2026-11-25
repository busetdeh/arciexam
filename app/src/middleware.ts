import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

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

  const demoRoleCookie = request.cookies.get("arci-demo-role")?.value ?? null;
  const isAuthenticated = Boolean(user) || Boolean(demoRoleCookie);
  const role: string =
    (user?.user_metadata?.role as string | undefined) ??
    demoRoleCookie ??
    "";

  const isStudentRoute = matchesRoute(pathname, STUDENT_ROUTES);
  const isStaffRoute = matchesRoute(pathname, STAFF_ROUTES);

  if (isStudentRoute) {
    if (!isAuthenticated) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (["dosen", "proctor", "admin"].includes(role)) {
      return NextResponse.redirect(
        new URL(getDefaultRouteForRole(role), request.url)
      );
    }
  }

  if (isStaffRoute) {
    if (!isAuthenticated) {
      const staffLoginUrl = new URL("/staff/login", request.url);
      staffLoginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(staffLoginUrl);
    }

    if (pathname.startsWith("/admin") && role !== "admin") {
      return NextResponse.redirect(
        new URL("/staff/login?error=unauthorized", request.url)
      );
    }
    if (pathname.startsWith("/proctor") && !["proctor", "admin"].includes(role)) {
      return NextResponse.redirect(
        new URL("/staff/login?error=unauthorized", request.url)
      );
    }
    if (pathname.startsWith("/instructor") && !["dosen", "admin"].includes(role)) {
      return NextResponse.redirect(
        new URL("/staff/login?error=unauthorized", request.url)
      );
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
