// /api/admin/users/:id — PUT update (name/year/subject/password reset), DELETE user.
// Deleting a user removes their sessions; their past attempts stay (results are kept).
import { json, error, auth, body, hashPassword, randomToken, checkOrigin } from '../../_lib/util.js';

export async function onRequestPut(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('কিছু দেওয়া হয়নি।', 400);
  const user = await env.EXAM_DB.prepare('SELECT * FROM users WHERE id = ?').bind(params.id).first();
  if (!user) return error('ব্যবহারকারী পাওয়া যায়নি।', 404);
  if (user.id === a.user.id && d.role && d.role !== 'admin') {
    return error('নিজের ভূমিকা বদলানো যাবে না।', 400);
  }
  // Clear the password (preferred reset): the user must create a new one on
  // their next login. The admin never sees or sets the user's password.
  // All sessions are deleted, so the user is logged out everywhere.
  if (d.clear_password) {
    await env.EXAM_DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
    await env.EXAM_DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?')
      .bind('', '', user.id).run();
    return json({ ok: true, cleared: true });
  }
  const name = typeof d.name === 'string' && d.name.trim() ? d.name.slice(0, 100) : user.name;
  const year = d.year !== undefined ? d.year : user.year;
  const subject = d.subject !== undefined ? d.subject : user.subject;
  let hash = user.password_hash, salt = user.salt;
  if (d.password) {
    if (String(d.password).length < 6) return error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 400);
    salt = randomToken().slice(0, 32);
    hash = await hashPassword(salt, String(d.password));
    await env.EXAM_DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
  }
  await env.EXAM_DB.prepare(
    'UPDATE users SET name = ?, year = ?, subject = ?, password_hash = ?, salt = ? WHERE id = ?'
  ).bind(name, year, subject, hash, salt, user.id).run();
  return json({ ok: true });
}

export async function onRequestDelete(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  if (params.id === a.user.id) return error('নিজেকে মোছা যাবে না।', 400);
  const user = await env.EXAM_DB.prepare('SELECT id FROM users WHERE id = ?').bind(params.id).first();
  if (!user) return error('ব্যবহারকারী পাওয়া যায়নি।', 404);
  await env.EXAM_DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(params.id).run();
  await env.EXAM_DB.prepare('DELETE FROM users WHERE id = ?').bind(params.id).run();
  return json({ ok: true });
}
