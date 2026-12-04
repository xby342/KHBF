import { withTx } from '../lib/db.js';
import { authConfig, checkCredentials, clientIp, createSession, json, sessionCookie } from '../lib/auth.js';

const LOCK_AFTER = 10;
const LOCK_MS = 15 * 60000;
const MAX_BODY = 4096;

export async function POST(request) {
  const cfg = authConfig();
  if (!cfg.ok) return json({ error: '服务端尚未配置登录账号，请联系管理员' }, 503);
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    return json({ error: '请求格式错误' }, 415);
  }
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: '请求格式错误' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: '请求格式错误' }, 400);
  }
  const username = typeof body?.username === 'string' ? body.username.slice(0, 200) : '';
  const password = typeof body?.password === 'string' ? body.password.slice(0, 200) : '';
  if (!username || !password) return json({ error: '请输入账号和密码' }, 400);

  const ip = clientIp(request);
  try {
    const locked = await withTx(async q => {
      const [row] = await q('select fails, fail_at from login_fails where ip = $1', [ip]);
      return row && row.fails >= LOCK_AFTER && Date.now() - Number(row.fail_at) < LOCK_MS;
    });
    if (locked) return json({ error: '尝试次数过多，请 15 分钟后再试' }, 429);

    if (!(await checkCredentials(cfg, username, password))) {
      await withTx(async q => {
        const now = Date.now();
        await q('delete from login_fails where fail_at < $1', [now - LOCK_MS]);
        await q(
          `insert into login_fails (ip, fails, fail_at) values ($1, 1, $2)
           on conflict (ip) do update set fails = login_fails.fails + 1, fail_at = excluded.fail_at`,
          [ip, now]
        );
      });
      return json({ error: '账号或密码不正确' }, 401);
    }
    await withTx(q => q('delete from login_fails where ip = $1', [ip]));
  } catch {
    return json({ error: '服务器错误' }, 500);
  }
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request, createSession(cfg), Math.floor(cfg.ttlMs / 1000)) });
}
