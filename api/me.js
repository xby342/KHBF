import { getSession, json, requireSession } from '../lib/auth.js';

export async function GET(request) {
  return requireSession(request) ?? json({ user: getSession(request).user });
}
