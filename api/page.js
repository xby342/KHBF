import { getSession } from '../lib/auth.js';
import { ASSETS } from '../lib/assets.generated.js';

const TYPES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8'
};

export async function GET(request) {
  const name = new URL(request.url).searchParams.get('f') || 'app.html';
  if (!Object.hasOwn(ASSETS, name)) return new Response('Not Found', { status: 404 });
  if (!getSession(request)) {
    if (name === 'app.html') return new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });
    return new Response('未登录', { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(ASSETS[name], {
    headers: {
      'Content-Type': TYPES[name.split('.').pop()],
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
