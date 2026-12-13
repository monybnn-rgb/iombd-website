// /api/admin/users/:id — PUT update (name/year/subject/password reset), DELETE user.
// Deleting a user removes their sessions; their past attempts stay (results are kept).
import { json, error, auth, body, hashPassword, randomToken, checkOrigin, parseSubjects, yearTextToInt, isQuranClass } from '../../_lib/util.js';
import { validateRate, teacherRate } from '../../_lib/salary.js';
import { validateEmail } from '../../_lib/email.js';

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
  const year = d.year !== undefined ? String(d.year).trim() : user.year;
  if (user.role === 'student' && d.year !== undefined && !isQuranClass(year)) {
    const y = yearTextToInt(year);
    if (!y || y < 1 || y > 5) return error('সঠিক বর্ষ দিন।', 400);
  }
  const subject = d.subject !== undefined ? d.subject : user.subject;
  // Keep the subjects list in sync when the single subject is set
  // directly: subject is always subjects[0], so a new subject replaces
  // the first entry (the rest of the list is kept). When the teacher has
  // no subjects list, the single subject is the whole list.
  let subjects = user.subjects;
  if (d.subject !== undefined && user.role === 'teacher') {
    const list = parseSubjects(user.subjects);
    const s = String(d.subject || '').trim();
    if (s) {
      if (list.length) { list[0] = s; subjects = JSON.stringify([...new Set(list)]); }
      else subjects = JSON.stringify([s]);
    } else {
      subjects = JSON.stringify([]);
    }
  }
  let hash = user.password_hash, salt = user.salt;
  if (d.password) {
    if (String(d.password).length < 6) return error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 400);
    salt = randomToken().slice(0, 32);
    hash = await hashPassword(salt, String(d.password));
    await env.EXAM_DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
  }
  // Per-class pay (teachers only): the rate the salary tab uses. Only
  // changed when the body carries per_class_rate; otherwise the stored
  // rate is kept. A later rate change never rewrites an old payment —
  // payments store the rate from payment time.
  let rate = teacherRate(user);
  if (d.per_class_rate !== undefined && user.role === 'teacher') {
    const v = validateRate(d.per_class_rate);
    if (!v.ok) return error(v.error, 400);
    rate = v.value;
  }
  // Email (for the salary-payment email): only changed when the body
  // carries email. A non-empty value must look like an email address;
  // an empty value clears it (no email set — the pay endpoint then skips
  // sending instead of failing).
  let email = user.email || null;
  if (d.email !== undefined) {
    if (d.email === null || String(d.email).trim() === '') {
      email = null;
    } else {
      const v = validateEmail(d.email);
      if (!v.ok) return error(v.error, 400);
      email = v.value;
    }
  }
  await env.EXAM_DB.prepare(
    'UPDATE users SET name = ?, year = ?, subject = ?, subjects = ?, per_class_rate = ?, email = ?, password_hash = ?, salt = ? WHERE id = ?'
  ).bind(name, year, subject, subjects, rate, email, hash, salt, user.id).run();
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
