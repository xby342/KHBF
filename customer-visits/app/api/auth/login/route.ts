import {
  clearLoginFailures,
  clientKey,
  createSessionToken,
  getAuthConfig,
  isPasswordAuth,
  isRateLimited,
  recordLoginFailure,
  safeEqual,
  sessionCookieHeader,
} from "../../../../lib/auth";
import { checkWriteOrigin, json, NO_STORE, readJson } from "../../../../lib/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isPasswordAuth()) return json({ error: "未启用账号密码登录模式" }, 404);
  const csrfErr = checkWriteOrigin(request);
  if (csrfErr) return csrfErr;

  const cfg = getAuthConfig();
  if (!cfg) {
    return json({ error: "服务端未正确配置登录环境变量（APP_USERNAME / APP_PASSWORD / SESSION_SECRET）" }, 500);
  }

  const key = clientKey(request);
  if (isRateLimited(key)) {
    return json({ error: "登录尝试过于频繁，请 15 分钟后再试" }, 429);
  }

  let body: unknown;
  try {
    body = await readJson(request, 4096);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "请求格式错误" }, 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return json({ error: "请输入账号和密码" }, 400);
  }
  const { username, password } = body as { username?: unknown; password?: unknown };
  if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
    return json({ error: "请输入账号和密码" }, 400);
  }

  const ok = safeEqual(username.trim(), cfg.username) && safeEqual(password, cfg.password);
  if (!ok) {
    recordLoginFailure(key);
    return json({ error: "账号或密码错误" }, 401);
  }

  clearLoginFailures(key);
  const token = createSessionToken(cfg.username, cfg.secret);
  return Response.json(
    { ok: true, user: { name: cfg.username } },
    {
      status: 200,
      headers: {
        ...NO_STORE,
        "set-cookie": sessionCookieHeader(token, request, false),
      },
    },
  );
}
