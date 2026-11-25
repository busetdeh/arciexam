import type { NextRequest } from "next/server";

/**
 * Verifies same-origin for state-changing Route Handlers (defense-in-depth CSRF check).
 */
export function verifySameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin) return true; // non-browser / same-origin curl without Origin header
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}
