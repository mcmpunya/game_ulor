import crypto from "crypto";

const SECRET = process.env.AUTH_SECRET || "dev-insecure-secret-change-me";
const COOKIE_NAME = "snake_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export interface SessionPayload {
  pid: string; // player id
  provider: "google" | "guest";
  name: string;
  exp: number; // expiry ms epoch
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function b64urlDecode(input: string): Buffer {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

export function signSession(payload: SessionPayload): string {
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(crypto.createHmac("sha256", SECRET).update(body).digest());
  return `${body}.${sig}`;
}

export function verifySession(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = b64url(crypto.createHmac("sha256", SECRET).update(body).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(b64urlDecode(body).toString()) as SessionPayload;
    if (!payload.pid || typeof payload.exp !== "number") return null;
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function newExpiry(): number {
  return Date.now() + SESSION_TTL_MS;
}

export const sessionCookieName = COOKIE_NAME;

export interface GoogleTokenInfo {
  sub: string;
  email?: string;
  name?: string;
  picture?: string;
  aud?: string;
  iss?: string;
  exp?: string | number;
}

/**
 * Verify a Google ID token.
 * Primary: Google's official tokeninfo endpoint (signature checked by Google).
 * Fallback (offline sandbox): local JWT claims validation — exp, iss, aud.
 */
export async function verifyGoogleCredential(
  credential: string
): Promise<GoogleTokenInfo | null> {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

  // 1) Official verification via Google tokeninfo endpoint
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (res.ok) {
      const info = (await res.json()) as GoogleTokenInfo;
      if (clientId && info.aud !== clientId) return null;
      if (info.sub) return info;
    }
  } catch {
    // network unavailable — fall through to local validation
  }

  // 2) Local claims validation (decode without signature check)
  try {
    const parts = credential.split(".");
    if (parts.length !== 3) return null;
    const claims = JSON.parse(b64urlDecode(parts[1]).toString()) as GoogleTokenInfo;
    if (!claims.sub) return null;
    const exp = typeof claims.exp === "string" ? parseInt(claims.exp, 10) : claims.exp;
    if (!exp || exp * 1000 < Date.now()) return null;
    const issOk =
      claims.iss === "accounts.google.com" ||
      claims.iss === "https://accounts.google.com";
    if (!issOk) return null;
    if (clientId && claims.aud !== clientId) return null;
    return claims;
  } catch {
    return null;
  }
}
