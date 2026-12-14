import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "cv_session";

function base64UrlToBytes(b64u: string): Uint8Array | null {
  try {
    const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
    const b64 = (b64u + pad).replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function hasValidSession(token: string, secret: string, expectedUser: string): Promise<boolean> {
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const payloadB64 = token.slice(0, dot);
  const sigBytes = base64UrlToBytes(token.slice(dot + 1));
  if (!sigBytes) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("HMAC", key, sigBytes.buffer as ArrayBuffer, enc.encode(payloadB64));
  if (!ok) return false;

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) return false;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as { u?: unknown; exp?: unknown };
    return parsed.u === expectedUser && typeof parsed.exp === "number" && parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function redirectTo(request: NextRequest, pathname: string): NextResponse {
  const proto = (request.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim() || request.nextUrl.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) return NextResponse.redirect(`${proto}://${host}${pathname}`);
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  return NextResponse.redirect(url);
}

export async function middleware(request: NextRequest) {
  if ((process.env.AUTH_MODE ?? "").trim().toLowerCase() !== "password") {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value ?? "";
  const secret = (process.env.SESSION_SECRET ?? "").trim();
  const username = (process.env.APP_USERNAME ?? "").trim();
  const authed = Boolean(token && secret.length >= 16 && username && (await hasValidSession(token, secret, username)));

  if (pathname === "/login") {
    if (authed) return redirectTo(request, "/");
    return NextResponse.next();
  }

  if (!authed) {
    return redirectTo(request, "/login");
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login"],
};
