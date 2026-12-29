// POST /api/auth/setup-password — first-time password for an account that
// has none yet (an imported student, or a password the office cleared).
// { id, password, confirm?, invite_code? } -> sets the password (same SHA-256(salt +
// password) as everywhere else) and logs the user in immediately.
// invite_code (optional): who brought this new student. A wrong code stops
// here, before the password is saved, so the student can correct it. A right
// one waits for the office — no money is added here.
import { json, error, body, hashPassword, randomToken, setSessionCookie, checkOrigin } from '../_lib/util.js';
import { canUseCode, findReferrer, insertReferralStmt } from '../_lib/invite.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const data = await body(request);
  if (!data || !data.id || !data.password) return error('আইডি ও নতুন পাসওয়ার্ড দিন।', 400);
  const password = String(data.password);
  if (password.length < 6) return error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 400);
  if (data.confirm !== undefined && String(data.confirm) !== password) {
    return error('দুটো পাসওয়ার্ড মেলেনি।', 400);
  }
  const user = await env.EXAM_DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(data.id).trim()).first();
  if (!user) return error('এই ID পাওয়া যায়নি — অফিসে যোগাযোগ করুন।', 404);
  if (user.password_hash) return error('পাসওয়ার্ড ইতিমধ্যে তৈরি হয়েছে — পাসওয়ার্ড দিয়ে লগইন করুন।', 409);
  let referrer = null;
  if (typeof data.invite_code === 'string' && data.invite_code.trim()) {
    if (!(await canUseCode(env, user))) return error('এই অ্যাকাউন্টে Invite Code বসানো যাবে না — ঘরটি খালি রেখে প্রবেশ করুন।', 400);
    referrer = await findReferrer(env, data.invite_code);
    if (!referrer) return error('Invite Code মেলেনি — ঠিক করে লিখুন, অথবা ঘরটি খালি রেখে প্রবেশ করুন।', 400);
    if (referrer.id === user.id) return error('নিজের code নিজে বসানো যাবে না — ঘরটি খালি রেখে প্রবেশ করুন।', 400);
  }
  const salt = randomToken().slice(0, 32);
  const hash = await hashPassword(salt, password);
  const save = env.EXAM_DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').bind(hash, salt, user.id);
  if (referrer) await env.EXAM_DB.batch([save, insertReferralStmt(env, user, referrer, 'first_login')]);
  else await save.run();
  const token = randomToken();
  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  await env.EXAM_DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(token, user.id, expires).run();
  const { password_hash, salt: _salt, ...safe } = user;
  return json(
    { user: safe },
    200,
    { 'set-cookie': setSessionCookie(token, request) }
  );
}
