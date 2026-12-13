// /api/admin/users — GET list (no password data, only has_password), POST create a user.
// Students log in with their Edufy student ID. The office may set a password
// here, or leave it empty — the student then sets their own on first login
// (same as the Excel import: POST /api/admin/users/import).
// teaching_years: for each teacher, the parsed array of year ints they teach
// (from users.teaching_years JSON, e.g. '[2,3]'); [] for everyone else. The
// admin panel uses it to render the teaching-year checkboxes per teacher row.
// subjects: for each teacher, the parsed array of subject strings they teach
// (from users.subjects JSON); [] for everyone else. The admin panel uses it
// to render the subjects editor per teacher row. subject is always
// subjects[0] (kept in sync on create and on PUT .../subjects).
import { json, error, auth, body, hashPassword, randomToken, checkOrigin, parseTeachingYears, parseSubjects, validateSubjects, yearTextToInt, ensureActiveColumn, isQuranClass } from '../_lib/util.js';
import { validateRate, teacherRate } from '../_lib/salary.js';
import { validateEmail } from '../_lib/email.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  // Adds users.active on first use (see util.js) — the list shows it.
  await ensureActiveColumn(env);
  const role = new URL(request.url).searchParams.get('role');
  const rows = role
    ? await env.EXAM_DB.prepare(`SELECT id, name, role, year, subject, subjects, teaching_years, per_class_rate, email, created_at, active, (password_hash != '') AS has_password FROM users WHERE role = ? ORDER BY id`).bind(role).all()
    : await env.EXAM_DB.prepare(`SELECT id, name, role, year, subject, subjects, teaching_years, per_class_rate, email, created_at, active, (password_hash != '') AS has_password FROM users ORDER BY role, id`).all();
  const users = (rows.results || []).map((u) => ({
    id: u.id, name: u.name, role: u.role, year: u.year, subject: u.subject,
    subjects: u.role === 'teacher' ? parseSubjects(u.subjects) : [],
    teaching_years: u.role === 'teacher' ? parseTeachingYears(u.teaching_years) : [],
    per_class_rate: u.role === 'teacher' ? teacherRate(u) : null,
    email: u.email || null,
    created_at: u.created_at, has_password: u.has_password,
    active: Number(u.active) !== 0,
  }));
  return json({ users });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d || !['admin', 'teacher', 'student'].includes(d.role)) {
    return error('আইডি, নাম ও ভূমিকা — তিনটাই দিন।', 400);
  }
  // Trim first — a whitespace-only ID/name is empty, not a value (the old
  // check `!d.id` passed '   ' and stored a blank ID).
  const id = String(d.id || '').trim();
  const name = String(d.name || '').trim();
  if (!id || !name) return error('আইডি, নাম ও ভূমিকা — তিনটাই দিন।', 400);
  if (!d.password && d.role !== 'student') return error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 400);
  // Minimum 6 applies to teacher/admin passwords. For a STUDENT created by
  // the office, a short password is allowed on purpose: the office often
  // sets the initial password to the Edufy ID itself (e.g. "S101", 4 chars)
  // so the student can log in at once and change it after first login (the
  // student panel's "পাসওয়ার্ড বদলান" card). This does NOT weaken the
  // student's own password rules — first-login setup
  // (POST /api/auth/setup-password) and self-change
  // (POST /api/student/password) still require 6+ characters.
  if (d.password && String(d.password).length < 6 && d.role !== 'student') return error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 400);
  // A teacher may be created with several subjects at once (subjects array).
  // subject is then subjects[0]; a single subject in the body still works
  // (it becomes the one-element list). A teacher needs at least one subject
  // either way — the requirement is satisfied from subjects[0] if given.
  let subjects = [];
  if (d.role === 'teacher' && d.subjects !== undefined) {
    const v = validateSubjects(d.subjects);
    if (!v.ok) return error(v.error, 400);
    subjects = v.value;
  }
  const firstSubject = subjects[0] || (typeof d.subject === 'string' ? d.subject.trim() : '');
  if (d.role === 'teacher' && !firstSubject) return error('শিক্ষকের বিষয় দিন।', 400);
  if (!subjects.length && firstSubject) subjects = [firstSubject];
  // Per-class pay (teachers only): the rate the salary tab uses to compute
  // the teacher's pay (count x rate). Defaults to 200 when not given.
  let rate = 200;
  if (d.role === 'teacher' && d.per_class_rate !== undefined && d.per_class_rate !== null && d.per_class_rate !== '') {
    const v = validateRate(d.per_class_rate);
    if (!v.ok) return error(v.error, 400);
    rate = v.value;
  }
  // Email (for the salary-payment email): optional, stored trimmed.
  // An empty/missing value means no email — the pay endpoint then skips
  // sending and says so instead of failing.
  let email = null;
  if (d.email !== undefined && d.email !== null && String(d.email).trim() !== '') {
    const v = validateEmail(d.email);
    if (!v.ok) return error(v.error, 400);
    email = v.value;
  }
  // Student year must be a real Alim year (১ম–৫ম) or the কোরআন ক্লাস
  // category (2026-12-13). Anything else is rejected. yearTextToInt('৬ষ্ঠ বর্ষ')
  // parses as 6 — the range check is what rejects it, not the parse.
  const yearText = d.role === 'student' ? String(d.year || '').trim() : null;
  if (d.role === 'student' && !isQuranClass(yearText)) {
    const y = yearTextToInt(yearText);
    if (!y || y < 1 || y > 5) return error('সঠিক বর্ষ দিন।', 400);
  }
  const exists = await env.EXAM_DB.prepare('SELECT id FROM users WHERE id = ?').bind(id).first();
  if (exists) return error('এই আইডি ইতিমধ্যে আছে।', 400);
  // Students may be created without a password — they set their own on
  // first login (same as the Excel import). Teachers/admins always need one.
  const salt = d.password ? randomToken().slice(0, 32) : '';
  const hash = d.password ? await hashPassword(salt, String(d.password)) : '';
  await env.EXAM_DB.prepare(
    `INSERT INTO users (id, name, role, year, subject, subjects, per_class_rate, email, password_hash, salt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, name.slice(0, 100), d.role,
    d.role === 'student' ? yearText : null,
    d.role === 'teacher' ? firstSubject : null,
    d.role === 'teacher' ? JSON.stringify(subjects) : null,
    d.role === 'teacher' ? rate : 200,
    email,
    hash, salt).run();
  return json({ ok: true, id }, 201);
}
