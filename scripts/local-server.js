import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const PORT = +process.env.PORT || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 2 * 1024 * 1024;
const SECURITY_HEADERS = Object.fromEntries(
  JSON.parse(fs.readFileSync(path.resolve(ROOT, '..', 'vercel.json'), 'utf8')).headers[0].headers.map(h => [h.key, h.value])
);
const STATIC = {
  'index.html': 'text/html; charset=utf-8',
  'login.js': 'text/javascript; charset=utf-8',
  'sw.js': 'text/javascript; charset=utf-8',
  'manifest.webmanifest': 'application/manifest+json',
  'icon.svg': 'image/svg+xml'
};

const ROUTES = {
  '/api/sync': await import('../api/sync.js'),
  '/api/login': await import('../api/login.js'),
  '/api/logout': await import('../api/logout.js'),
  '/api/me': await import('../api/me.js'),
  '/api/page': await import('../api/page.js')
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (Object.hasOwn(ROUTES, url.pathname)) {
      const handler = ROUTES[url.pathname][req.method === 'HEAD' ? 'GET' : req.method];
      if (!handler) { res.writeHead(405); return res.end('Method Not Allowed'); }
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const body = hasBody ? await readBody(req) : undefined;
      const headers = { ...req.headers, 'x-real-ip': req.socket.remoteAddress || 'unknown' };
      delete headers['x-forwarded-for'];
      const r = await handler(new Request(url, { method: req.method === 'HEAD' ? 'GET' : req.method, headers, body }));
      const out = {};
      for (const [k, v] of r.headers) if (k !== 'set-cookie') out[k] = v;
      const cookies = r.headers.getSetCookie();
      if (cookies.length) out['set-cookie'] = cookies;
      res.writeHead(r.status, { ...SECURITY_HEADERS, ...out });
      return res.end(req.method === 'HEAD' ? undefined : Buffer.from(await r.arrayBuffer()));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end('Method Not Allowed'); }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!Object.hasOwn(STATIC, name)) { res.writeHead(404); return res.end('Not Found'); }
    const file = fs.readFileSync(path.join(ROOT, name));
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': STATIC[name], 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : file);
  } catch (e) {
    if (!res.headersSent) res.writeHead(e.message === 'too large' ? 413 : 500);
    res.end(e.message === 'too large' ? '数据过大' : '服务器错误');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`客户拜访看板已启动: http://localhost:${PORT}`);
});
