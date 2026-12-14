import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "cv_session";
export const SESSION_TTL_SEC = 60 * 60 * 24 * 7;

export function isPasswordAuth(): boolean {
  return (process.env.AUTH_MODE ?? "").trim().toLowerCase() === "password";
}

export interface AuthConfig {
  username: string;
  password: string;
  secret: string;
}

export function getAuthConfig(): AuthConfig | null {
  const username = (process.env.APP_USERNAME ?? "").trim();
  const password = process.env.APP_PASSWORD ?? "";
  const secret = (process.env.SESSION_SECRET ?? "").trim();
  if (!username || !password || secret.length < 16) return null;
  return { username, password, secret };
}

function sha256(s: string): Buffer {
  return createHash("sha256").update(s, "utf8").digest();
}

export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

function sign(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function createSessionToken(username: string, secret: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const payloadB64 = Buffer.from(JSON.stringify({ u: username, exp }), "utf8").toString("base64url");
  return `${payloadB64}.${sign(payloadB64, secret)}`;
}

export function verifySessionToken(token: string, secret: string): { username: string; exp: number } | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!sig) return null;
  const expected = sign(payloadB64, secret);
  if (!safeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as { u?: unknown; exp?: unknown };
    if (typeof parsed.u !== "string" || !parsed.u || typeof parsed.exp !== "number") return null;
    if (parsed.exp <= Math.floor(Date.now() / 1000)) return null;
    return { username: parsed.u, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return "";
}

export function verifySessionRequest(request: Request): { sub: string; name: string } | null {
  const cfg = getAuthConfig();
  if (!cfg) return null;
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const verified = verifySessionToken(token, cfg.secret);
  if (!verified || !safeEqual(verified.username, cfg.username)) return null;
  return { sub: `local:${verified.username}`, name: verified.username };
}

function shouldUseSecureCookie(request: Request): boolean {
  const mode = (process.env.COOKIE_SECURE ?? "auto").trim().toLowerCase();
  if (mode === "true" || mode === "1") return true;
  if (mode === "false" || mode === "0") return false;
  const proto = (request.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  if (proto === "https") return true;
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function sessionCookieHeader(token: string, request: Request, clear = false): string {
  const parts = [
    `${SESSION_COOKIE}=${clear ? "" : encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${clear ? 0 : SESSION_TTL_SEC}`,
  ];
  if (shouldUseSecureCookie(request)) parts.push("Secure");
  return parts.join("; ");
}

// 简单的内存登录失败限流（每个 IP 15 分钟内最多允许 10 次失败）
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_FAILS = 10;
const failMap = new Map<string, { count: number; resetAt: number }>();

export function clientKey(request: Request): string {
  const xff = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const realIp = (request.headers.get("x-real-ip") ?? "").trim();
  return xff || realIp || "local";
}

export function isRateLimited(key: string): boolean {
  const now = Date.now();
  const rec = failMap.get(key);
  if (!rec) return false;
  if (rec.resetAt <= now) {
    failMap.delete(key);
    return false;
  }
  return rec.count >= RATE_MAX_FAILS;
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  if (failMap.size > 5000) failMap.clear();
  const rec = failMap.get(key);
  if (!rec || rec.resetAt <= now) {
    failMap.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    rec.count++;
  }
}

export function clearLoginFailures(key: string): void {
  failMap.delete(key);
}
