import { lookup } from "dns/promises";
import net from "net";

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & AWS/GCP metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fe80:")) return true; // link-local
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA
    if (normalized.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }

  return true;
}

export function isValidWebhookSyntax(rawUrl: string): { ok: boolean; url?: URL; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "Invalid URL" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Webhook URL must use HTTPS" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Credentials in URL are not allowed" };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return { ok: false, reason: "Local or internal hostnames are blocked" };
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    return { ok: false, reason: "Private IP addresses are blocked" };
  }

  const allowlistEnv = process.env.ALLOWED_WEBHOOK_HOSTS;
  if (allowlistEnv) {
    const allowed = allowlistEnv
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(host)) {
      return { ok: false, reason: "Host not in ALLOWED_WEBHOOK_HOSTS" };
    }
  }

  return { ok: true, url: parsed };
}

export async function validateWebhookUrl(
  rawUrl: string
): Promise<{ ok: boolean; url?: URL; reason?: string }> {
  const syntax = isValidWebhookSyntax(rawUrl);
  if (!syntax.ok || !syntax.url) return syntax;

  const host = syntax.url.hostname;
  if (net.isIP(host)) {
    return isPrivateOrReservedIp(host)
      ? { ok: false, reason: "Private IP blocked" }
      : syntax;
  }

  try {
    const records = await lookup(host, { all: true });
    if (records.length === 0) {
      return { ok: false, reason: "DNS resolution returned no addresses" };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { ok: false, reason: "Resolved IP is private or reserved" };
      }
    }
    return syntax;
  } catch {
    return { ok: false, reason: "DNS lookup failed" };
  }
}
