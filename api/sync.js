import crypto from 'node:crypto';
import { withTx } from '../lib/db.js';
import { sanitize } from '../lib/common.js';
import { requireSession } from '../lib/auth.js';

const MAX_BODY = 2 * 1024 * 1024;
const MAX_INCOMING = 5000;
const MAX_STORED = 20000;
const MAX_SPACES = 500;
const CREATE_PER_IP_HOUR = 5;
const CREATE_ALL_HOUR = 50;
const LOCK_AFTER = 10;
const IP_LOCK_AFTER = 50;
const LOCK_MS = 15 * 60000;
const HOUR = 3600000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });

const hashKey = (key, salt) => crypto.scryptSync(key, salt, 32);

const clientIp = request =>
  (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown').trim().slice(0, 64);

export async function POST(request) {
  const denied = requireSession(request);
  if (denied) return denied;
  const id = request.headers.get('x-space') || '';
  const key = request.headers.get('x-key') || '';
  const ip = clientIp(request);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return json({ error: '同步空间名需为 8-64 位字母、数字、下划线或短横线' }, 400);
  if (key.length < 10 || key.length > 128) return json({ error: '密钥长度需为 10-128 位' }, 400);
  if ((+request.headers.get('content-length') || 0) > MAX_BODY) return json({ error: '数据过大' }, 413);

  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: '数据过大' }, 413);
    body = JSON.parse(text || '{}');
  } catch {
    return json({ error: '请求格式错误' }, 400);
  }
  const incoming = Array.isArray(body.records) ? body.records : [];
  if (incoming.length > MAX_INCOMING) return json({ error: '单次同步记录过多' }, 413);
  const since = Number.isFinite(+body.since) ? Math.max(0, Math.floor(+body.since)) : 0;

  return withTx(async q => {
    const now = Date.now();
    const [{ ipFails }] = await q(
      'select coalesce(sum(fails), 0)::int as "ipFails" from auth_fails where ip = $1 and fail_at > $2',
      [ip, now - LOCK_MS]
    );
    const [fail] = await q('select fails, fail_at from auth_fails where space = $1 and ip = $2', [id, ip]);
    const recent = fail && now - Number(fail.fail_at) < LOCK_MS;
    if (ipFails >= IP_LOCK_AFTER || (recent && fail.fails >= LOCK_AFTER)) {
      return json({ error: '尝试次数过多，请稍后再试' }, 429);
    }

    let [space] = await q('select * from spaces where id = $1', [id]);
    if (!space) {
      await q('delete from space_creations where created_at < $1', [now - HOUR]);
      const [{ mine, total }] = await q(
        'select count(*) filter (where ip = $1)::int as mine, count(*)::int as total from space_creations where created_at > $2',
        [ip, now - HOUR]
      );
      if (mine >= CREATE_PER_IP_HOUR || total >= CREATE_ALL_HOUR) return json({ error: '新建同步空间过于频繁，请稍后再试' }, 429);
      const [{ n }] = await q('select count(*)::int as n from spaces');
      if (n >= MAX_SPACES) return json({ error: '同步空间数量已达上限' }, 503);
      const salt = crypto.randomBytes(16).toString('hex');
      const created = await q(
        'insert into spaces (id, salt, hash, created_at) values ($1, $2, $3, $4) on conflict (id) do nothing returning id',
        [id, salt, hashKey(key, salt).toString('hex'), now]
      );
      if (created.length) await q('insert into space_creations (ip, created_at) values ($1, $2)', [ip, now]);
    }
    [space] = await q('select * from spaces where id = $1 for update', [id]);

    const expected = Buffer.from(space.hash, 'hex');
    if (!crypto.timingSafeEqual(hashKey(key, space.salt), expected)) {
      await q('delete from auth_fails where fail_at < $1', [now - LOCK_MS]);
      await q(
        `insert into auth_fails (space, ip, fails, fail_at) values ($1, $2, 1, $3)
         on conflict (space, ip) do update set fails = auth_fails.fails + 1, fail_at = excluded.fail_at`,
        [id, ip, now]
      );
      return json({ error: '同步空间已存在，但密钥不正确' }, 401);
    }
    if (fail) await q('delete from auth_fails where space = $1 and ip = $2', [id, ip]);

    const clean = [];
    for (const raw of incoming) { const r = sanitize(raw); if (r) clean.push(r); }
    let counter = Number(space.counter);
    if (clean.length) {
      const existing = new Map(
        (await q('select id, updated_at from records where space = $1 and id = any($2::text[])', [id, clean.map(r => r.id)]))
          .map(r => [r.id, Number(r.updated_at)])
      );
      const [{ n }] = await q('select count(*)::int as n from records where space = $1', [id]);
      if (n + clean.filter(r => !existing.has(r.id)).length > MAX_STORED) return json({ error: '记录数量超出上限' }, 413);
      for (const r of clean) {
        const cur = existing.get(r.id);
        if (cur !== undefined && cur >= r.updatedAt) continue;
        counter += 1;
        await q(
          `insert into records (space, id, seq, updated_at, data) values ($1, $2, $3, $4, $5::jsonb)
           on conflict (space, id) do update set seq = excluded.seq, updated_at = excluded.updated_at, data = excluded.data`,
          [id, r.id, counter, r.updatedAt, JSON.stringify(r)]
        );
      }
    }
    if (counter !== Number(space.counter)) {
      await q('update spaces set counter = $2 where id = $1', [id, counter]);
    }

    const rows = await q('select data from records where space = $1 and seq > $2 order by seq', [id, since]);
    return json({ records: rows.map(r => r.data), cursor: counter, serverTime: now });
  }).catch(() => json({ error: '服务器错误' }, 500));
}
