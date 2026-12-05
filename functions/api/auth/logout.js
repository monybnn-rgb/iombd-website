// POST /api/auth/logout — deletes the session, clears the cookie.
import { json, clearSessionCookie } from '../_lib/util.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const raw = request.headers.get('cookie') || '';
  const token = (raw.split(';').map((s) => s.trim()).find((s) => s.startsWith('exam_session=')) || '').slice('exam_session='.length);
  if (token && env.EXAM_DB) {
    await env.EXAM_DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
  }
  return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie(request) });
}
