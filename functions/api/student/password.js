// POST /api/student/password — change my own password.
// { current_password, new_password } — the current password is verified
// first, so a stolen session alone cannot lock the student out.
// All old sessions are invalidated and a fresh session is issued, so the
// user stays logged in on this device only.
import { json, error, auth, body, hashPassword, randomToken, setSessionCookie, checkOrigin } from '../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d || !d.current_password || !d.new_password) return error('বর্তমান ও নতুন — দুটো পাসওয়ার্ডই দিন।', 400);
  const user = await env.EXAM_DB.prepare('SELECT * FROM users WHERE id = ?').bind(a.user.id).first();
  if (!user || !user.password_hash) {
    return error('এই অ্যাকাউন্টে এখনো পাসওয়ার্ড তৈরি হয়নি — প্রথমে নতুন পাসওয়ার্ড তৈরি করুন।', 400);
  }
  const currentHash = await hashPassword(user.salt, String(d.current_password));
  if (currentHash !== user.password_hash) return error('বর্তমান পাসওয়ার্ড ভুল।', 401);
  if (String(d.new_password).length < 6) return error('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 400);
  const salt = randomToken().slice(0, 32);
  const hash = await hashPassword(salt, String(d.new_password));
  await env.EXAM_DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?')
    .bind(hash, salt, user.id).run();
  await env.EXAM_DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
  const token = randomToken();
  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  await env.EXAM_DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(token, user.id, expires).run();
  return json({ ok: true }, 200, { 'set-cookie': setSessionCookie(token, request) });
}
