// POST /api/admin/users/import — upload an .xlsx file of students (Edufy ID,
// name, year; optional email and password) and upsert them by Edufy ID.
// - New student: created with the password from the sheet, or with NO
//   password (password_hash='' / salt='') when the cell is empty — the
//   student then sets their own on first login.
// - Existing student: name/year updated. The password is set from the sheet
//   ONLY when the student has none yet; a saved password is never changed.
// - Email (optional column): saved when the cell has one; an empty cell
//   leaves an existing student's saved email as it is.
// - An ID that belongs to a teacher/admin is skipped (reported, not imported).
// - Form field send_login=1: after the import, NEW students who have an
//   email get their login details by email (link, ID and the password from
//   the sheet), up to today's email limit.
// Returns { added, updated, skipped, errors, added_ids, login_mail? }.
import { json, error, auth, checkOrigin, hashPassword, randomToken } from '../../_lib/util.js';
import { parseStudentXlsx } from '../../_lib/xlsx.js';
import { dailyLimit, sentToday, buildLoginEmail, sendToUser, hasValidEmail, pause } from '../../_lib/campusmail.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  let form;
  try {
    form = await request.formData();
  } catch {
    return error('ফাইল পাঠানো যায়নি।', 400);
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') return error('Excel (.xlsx) ফাইল দিন।', 400);
  if (!/\.xlsx$/i.test(file.name || '')) return error('শুধু .xlsx ফাইল দেওয়া যাবে।', 400);
  if (file.size > 5 * 1024 * 1024) return error('ফাইল ৫ MB-এর বেশি হতে পারবে না।', 400);
  const sendLogin = String(form.get('send_login') || '') === '1';
  const { students, errors, warnings = [] } = await parseStudentXlsx(await file.arrayBuffer());
  let added = 0, updated = 0;
  const addedIds = [];
  const newOnes = []; // { id, name, year, email, password } for the login email
  for (const s of students) {
    const existing = await env.EXAM_DB.prepare('SELECT id, role, password_hash FROM users WHERE id = ?').bind(s.id).first();
    if (existing) {
      if (existing.role !== 'student') {
        const who = existing.role === 'teacher' ? 'শিক্ষকের' : 'অ্যাডমিনের';
        errors.push(`‘${s.id}’ — এই আইডি একজন ${who}, তাই শিক্ষার্থী হিসেবে যোগ করা হয়নি`);
        continue;
      }
      await env.EXAM_DB.prepare('UPDATE users SET name = ?, year = ?, email = COALESCE(?, email) WHERE id = ?')
        .bind(s.name, s.year, s.email || null, s.id).run();
      if (s.password && !existing.password_hash) {
        const salt = randomToken().slice(0, 32);
        await env.EXAM_DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?')
          .bind(await hashPassword(salt, s.password), salt, s.id).run();
      }
      updated++;
    } else {
      const salt = s.password ? randomToken().slice(0, 32) : '';
      const hash = s.password ? await hashPassword(salt, s.password) : '';
      await env.EXAM_DB.prepare(
        `INSERT INTO users (id, name, role, year, subject, email, password_hash, salt)
         VALUES (?, ?, 'student', ?, NULL, ?, ?, ?)`
      ).bind(s.id, s.name, s.year, s.email || null, hash, salt).run();
      added++;
      addedIds.push(s.id);
      newOnes.push(s);
    }
  }
  const out = { added, updated, skipped: errors.length, errors: [...errors, ...warnings], added_ids: addedIds };
  if (sendLogin && env.RESEND_API_KEY) {
    const limit = dailyLimit(env);
    let today = await sentToday(env);
    const mail = { sent: 0, failed: 0, no_email: 0, over_limit: 0 };
    let first = true;
    for (const s of newOnes) {
      if (!hasValidEmail(s)) { mail.no_email++; continue; }
      if (today >= limit) { mail.over_limit++; continue; }
      if (!first) await pause();
      first = false;
      const m = buildLoginEmail({ name: s.name, id: s.id, password: s.password || null, hasPassword: false });
      const r = await sendToUser(env, { user: s, kind: 'login', subject: m.subject, text: m.text, sentBy: a.user.id });
      if (r.status === 'sent') { mail.sent++; today++; } else mail.failed++;
    }
    out.login_mail = mail;
  } else if (sendLogin) {
    out.login_mail = { error: 'RESEND_API_KEY সেট করা নেই' };
  }
  return json(out);
}
