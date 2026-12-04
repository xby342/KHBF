import crypto from 'node:crypto';
import { withTx } from '../lib/db.js';
import { sanitize } from '../lib/common.js';

const MAX_BODY = 6 * 1024 * 1024;
const MAX_INCOMING = 20000;
const MAX_STORED = 100000;
const LOCK_AFTER = 10;
const LOCK_MS = 60000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });

const hashKey = (key, salt) => crypto.scryptSync(key, salt, 32);

export async function POST(request) {
  const id = request.headers.get('x-space') || '';
  const key = request.headers.get('x-key') || '';
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(id)) return json({ error: '同步空间名需为 3-40 位字母、数字、下划线或短横线' }, 400);
  if (key.length < 6 || key.length > 128) return json({ error: '密钥长度需为 6-128 位' }, 400);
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
    let [space] = await q('select * from spaces where id = $1', [id]);
    if (!space) {
      const salt = crypto.randomBytes(16).toString('hex');
      await q(
        'insert into spaces (id, salt, hash, created_at) values ($1, $2, $3, $4) on conflict (id) do nothing',
        [id, salt, hashKey(key, salt).toString('hex'), now]
      );
    }
    [space] = await q('select * from spaces where id = $1 for update', [id]);

    if (space.fails >= LOCK_AFTER && now - Number(space.fail_at) < LOCK_MS) {
      return json({ error: '尝试次数过多，请稍后再试' }, 429);
    }
    const expected = Buffer.from(space.hash, 'hex');
    if (!crypto.timingSafeEqual(hashKey(key, space.salt), expected)) {
      const fails = now - Number(space.fail_at) < LOCK_MS ? space.fails + 1 : 1;
      await q('update spaces set fails = $2, fail_at = $3 where id = $1', [id, fails, now]);
      return json({ error: '同步空间已存在，但密钥不正确' }, 401);
    }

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
    if (counter !== Number(space.counter) || space.fails) {
      await q('update spaces set counter = $2, fails = 0 where id = $1', [id, counter]);
    }

    const rows = await q('select data from records where space = $1 and seq > $2 order by seq', [id, since]);
    return json({ records: rows.map(r => r.data), cursor: counter, serverTime: now });
  }).catch(() => json({ error: '服务器错误' }, 500));
}
