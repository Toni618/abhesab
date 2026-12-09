// آب‌حساب — امنیت و لایسنس
// License code generation + session tokens (HMAC-SHA256, HttpOnly cookie).
import crypto from "node:crypto";

function getSessionSecret(): string {
  const configuredSecret = process.env.ABHESAB_SESSION_SECRET;
  if (process.env.NODE_ENV === "production" && (!configuredSecret || configuredSecret.length < 32 || configuredSecret === "change-me-openssl-rand-hex-32")) {
    throw new Error("ABHESAB_SESSION_SECRET در production باید یک راز تصادفی حداقل ۳۲ کاراکتری باشد.");
  }
  return configuredSecret || "development-only-secret-not-for-production-2026";
}

// ─── License codes ────────────────────────────────────────────────
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars

export function generateLicenseCode(): string {
  const rnd = crypto.randomBytes(12);
  const chars = Array.from(rnd).map((b) => ALPHABET[b % ALPHABET.length]);
  const block = (s: string) => s.slice(0, 4).padEnd(4, "0");
  return `ABHESAB-${block(chars.slice(0, 4).join(""))}-${block(chars.slice(4, 8).join(""))}-${block(chars.slice(8, 12).join(""))}`;
}

export function isValidLicenseCodeFormat(code: string): boolean {
  return /^ABHESAB-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code.trim().toUpperCase());
}

/** Stable non-reversible hash for device fingerprints. */
export function hashDevice(fingerprint: string): string {
  return crypto
    .createHash("sha256")
    .update("abhesab-device:" + fingerprint)
    .digest("hex");
}

// ─── Session tokens ───────────────────────────────────────────────
type SessionPayload = { uid: string; role: string; lic: string; exp: number };

export function signSession(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifySession(token?: string | null): SessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const expect = crypto.createHmac("sha256", getSessionSecret()).update(body).digest("base64url");
  const a = Buffer.from(sig || "");
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as SessionPayload;
    if (!p || typeof p.uid !== "string" || typeof p.exp !== "number" || !Number.isFinite(p.exp) || p.exp <= Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h
export const SESSION_COOKIE = "abhesab_session";

/** Simple in-memory rate limiter for activation attempts (per license+ip). */
const buckets = new Map<string, { n: number; t: number }>();
export function rateLimit(key: string, max = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now - b.t > windowMs) {
    buckets.set(key, { n: 1, t: now });
    return true;
  }
  b.n += 1;
  if (buckets.size > 5000) {
    for (const [k, value] of buckets) if (now - value.t > windowMs * 2) buckets.delete(k);
  }
  return b.n <= max;
}
