import { describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { verifySameOrigin } from "../security/csrf";

function mockRequest(origin: string | null, host: string | null): NextRequest {
  const headers = new Headers();
  if (origin) headers.set("origin", origin);
  if (host) headers.set("host", host);
  return { headers } as unknown as NextRequest;
}

describe("verifySameOrigin", () => {
  it("allows matching origin and host", () => {
    expect(verifySameOrigin(mockRequest("http://localhost:3005", "localhost:3005"))).toBe(true);
  });

  it("blocks cross-origin requests", () => {
    expect(verifySameOrigin(mockRequest("https://evil.example", "localhost:3005"))).toBe(false);
  });

  it("allows requests without origin header", () => {
    expect(verifySameOrigin(mockRequest(null, "localhost:3005"))).toBe(true);
  });
});
