import { describe, expect, it } from "vitest";
import { isPrivateOrReservedIp, isValidWebhookSyntax } from "../security/ssrf";

describe("SSRF webhook protection", () => {
  it("blocks private, loopback, and metadata IPs", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
  });

  it("rejects non-HTTPS, localhost, and internal hostnames", () => {
    expect(isValidWebhookSyntax("http://lms.sekolah.sch.id/hook").ok).toBe(false);
    expect(isValidWebhookSyntax("https://localhost/hook").ok).toBe(false);
    expect(isValidWebhookSyntax("https://metadata.google.internal/computeMetadata").ok).toBe(false);
    expect(isValidWebhookSyntax("https://169.254.169.254/latest").ok).toBe(false);
    expect(isValidWebhookSyntax("https://user:pass@lms.sekolah.sch.id/hook").ok).toBe(false);
  });

  it("allows valid public HTTPS webhook URLs", () => {
    const res = isValidWebhookSyntax("https://lms.sekolah.sch.id/api/arci-webhook");
    expect(res.ok).toBe(true);
  });
});
