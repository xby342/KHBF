import { isPasswordAuth, sessionCookieHeader } from "../../../../lib/auth";
import { checkWriteOrigin, json, NO_STORE } from "../../../../lib/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isPasswordAuth()) return json({ error: "未启用账号密码登录模式" }, 404);
  const csrfErr = checkWriteOrigin(request);
  if (csrfErr) return csrfErr;
  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        ...NO_STORE,
        "set-cookie": sessionCookieHeader("", request, true),
      },
    },
  );
}
