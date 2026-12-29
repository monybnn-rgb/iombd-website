// /api/admin/users/:id — PUT update (name/year/subject/password reset,
// { active: true|false } Active/Inactive switch), DELETE user.
// Deleting a user removes their sessions. A student with exam records or a
// paid teacher is refused unless the records may go too (see _lib/accounts.js).
import { json, error, auth, body, hashPassword, randomToken, checkOrigin, parseSubjects, ensureActiveColumn, yearTextToInt, isQuranClass } from '../../_lib/util.js';
import { validateRate, teacherRate } from '../../_lib/salary.js';
import { validateEmail } from '../../_lib/email.js';
import { deleteAccounts } from '../../_lib/accounts.js';
import { closeInviteFor } from '../../_lib/invite.js';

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
  // Active / Inactive switch (students and teachers only). Inactive: the
  // account cannot log in, and every open session is deleted so the user
  // is logged out at once. Active again: they log in as before (their
  // password and data are untouched).
  if (d.active !== undefined) {
    if (user.role === 'admin') return error('অ্যাডমিন অ্যাকাউন্ট Inactive করা যায় না।', 400);
    await ensureActiveColumn(env);
    const active = d.active === true || d.active === 1 || d.active === '1' ? 1 : 0;
    await env.EXAM_DB.prepare('UPDATE users SET active = ? WHERE id = ?').bind(active, user.id).run();
    if (!active) await env.EXAM_DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
    return json({ ok: true, active: !!active });
  }
  // Clear the password (preferred reset): the user must create a new one on
  // their next login. The admin never sees or sets the user's password.
  // All sessions are deleted, so the user is logged out everywhere.
  if (d.clear_password) {
    // Not a first login any more: no invite code on the next password screen.
    if (user.role === 'student' && user.password_hash) await closeInviteFor(env, user.id);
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
  const user = await env.EXAM_DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(params.id).first();
  if (!user) return error('ব্যবহারকারী পাওয়া যায়নি।', 404);
  // Students/teachers go through deleteAccounts(): a student who sat exams
  // (or a paid teacher) cannot be deleted while those records point at the
  // account (foreign keys) — say so plainly instead of a database error.
  // ?with_exam_data=1 deletes a student's exam records with the account.
  if (user.role === 'student' || user.role === 'teacher') {
    const withExamData = new URL(request.url).searchParams.get('with_exam_data') === '1';
    const r = await deleteAccounts(env, [user.id], { withExamData, selfId: a.user.id });
    const s = r.skipped[0];
    if (s && s.reason === 'exams') return error('এই শিক্ষার্থীর পরীক্ষার খাতা ও নম্বর আছে — নম্বরসহ মুছতে হলে নিশ্চিত করুন, অথবা Inactive করে রাখুন।', 409);
    if (s && s.reason === 'payments') return error('এই শিক্ষকের বেতনের রেকর্ড আছে, তাই মোছা যাবে না — Inactive করে রাখুন।', 409);
    if (s && s.reason === 'quran') return error('কোরআন ক্লাসের হিসাব/রুটিনে এই অ্যাকাউন্ট আছে, তাই মোছা যাবে না — Inactive করে রাখুন।', 409);
    if (s && s.reason === 'invite') return error('এই অ্যাকাউন্টের Invite ব্যালেন্সের হিসাব আছে, তাই মোছা যাবে না — Inactive করে রাখুন, অথবা আগে Invite ট্যাব থেকে এন্ট্রি মুছুন।', 409);
    if (s) return error('মোছা যায়নি।', 400);
    return json({ ok: true, attempts: r.attempts });
  }
  await env.EXAM_DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(params.id).run();
  await env.EXAM_DB.prepare('DELETE FROM users WHERE id = ?').bind(params.id).run();
  return json({ ok: true });
}
