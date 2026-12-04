import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);

export const COOKIE = 'vt_session';
const MAX_TTL_HOURS = 24 * 30;

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers
    }
  });

export function authConfig() {
  const user = process.env.APP_USERNAME?.trim() ?? '';
  const passwordHash = process.env.APP_PASSWORD_HASH?.trim() ?? '';
  const secret = process.env.SESSION_SECRET?.trim() ?? '';
  const hours = Number(process.env.SESSION_TTL_HOURS);
  const ttlHours = Number.isFinite(hours) && hours > 0 ? Math.min(hours, MAX_TTL_HOURS) : 12;
  const ok = user !== '' && /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(passwordHash) && secret.length >= 32;
  return { ok, user, passwordHash, secret, ttlMs: ttlHours * 3600000 };
}

const digest = v => crypto.createHash('sha256').update(String(v)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

export async function hashPassword(password, saltHex = crypto.randomBytes(16).toString('hex')) {
  const key = await scrypt(password.normalize('NFKC'), Buffer.from(saltHex, 'hex'), 64);
  return `scrypt$${saltHex}$${key.toString('hex')}`;
}

export async function checkCredentials(cfg, username, password) {
  const [, salt] = cfg.passwordHash.split('$');
  const candidate = await hashPassword(password, salt);
  const userOk = safeEqual(username, cfg.user);
  const passOk = safeEqual(candidate, cfg.passwordHash);
  return userOk && passOk;
}

// Changing the password hash also changes this key, which signs every existing session out.
const sessionKey = cfg => crypto.createHmac('sha256', cfg.secret).update(cfg.passwordHash).digest();

export function createSession(cfg) {
  const payload = Buffer.from(JSON.stringify({ u: cfg.user, exp: Date.now() + cfg.ttlMs })).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionKey(cfg)).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function getSession(request) {
  const cfg = authConfig();
  if (!cfg.ok) return null;
  const raw = (request.headers.get('cookie') || '')
    .split(';')
    .map(s => s.trim())
    .find(s => s.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  const [payload, sig, extra] = raw.slice(COOKIE.length + 1).split('.');
  if (!payload || !sig || extra !== undefined) return null;
  const expected = crypto.createHmac('sha256', sessionKey(cfg)).update(payload).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.u !== cfg.user || !(data.exp > Date.now())) return null;
    return { user: data.u, exp: data.exp };
  } catch {
    return null;
  }
}

const isHttps = request => {
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  return proto ? proto === 'https' : new URL(request.url).protocol === 'https:';
};

export function sessionCookie(request, value, maxAgeSec) {
  const parts = [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`];
  if (isHttps(request)) parts.push('Secure');
  return parts.join('; ');
}

export const clientIp = request =>
  (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown').trim().slice(0, 64);

export const requireSession = request =>
  getSession(request) ? null : json({ error: '未登录或会话已过期，请重新登录', code: 'login' }, 401);
