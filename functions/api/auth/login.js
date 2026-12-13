// POST /api/auth/login — { id, password } -> sets HttpOnly session cookie.
import { json, error, body, hashPassword, randomToken, setSessionCookie, nowIso, checkOrigin, isInactive, INACTIVE_MSG } from '../_lib/util.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const data = await body(request);
  if (!data || !data.id || !data.password) return error('আইডি ও পাসওয়ার্ড দিন।', 400);
  const user = await env.EXAM_DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(data.id).trim()).first();
  if (!user) return error('আইডি বা পাসওয়ার্ড ভুল।', 401);
  // Inactive account (the admin turned it off): no login at all.
  if (isInactive(user)) return json({ error: INACTIVE_MSG, code: 'inactive' }, 403);
  // Imported students (and accounts whose password the office cleared) have
  // no password yet — they set it on first login, not here.
  if (!user.password_hash) {
    return json({ error: 'পাসওয়ার্ড এখনো তৈরি হয়নি — প্রথমে নতুন পাসওয়ার্ড তৈরি করুন।', code: 'password_not_set' }, 409);
  }
  const hash = await hashPassword(user.salt, String(data.password));
  if (hash !== user.password_hash) return error('আইডি বা পাসওয়ার্ড ভুল।', 401);
  const token = randomToken();
  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  await env.EXAM_DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(token, user.id, expires).run();
  const { password_hash, salt, ...safe } = user;
  return json(
    { user: safe },
    200,
    { 'set-cookie': setSessionCookie(token, request) }
  );
}
