// POST /api/admin/email/send — email the people the admin selected.
// Body:
//   { kind: 'login', items: [{ id, password? }], overwrite?: bool }
//       login details: campus link + ID + password. A typed password is
//       checked against the saved one (see _lib/campusmail.js
//       resolveLoginPassword); with none saved yet, the typed one is saved.
//   { kind: 'notice', items: [{ id }], subject, text }
//       a notice; {নাম} {আইডি} {বর্ষ} are filled in per person.
// At most 20 people per request (the admin panel sends in small batches and
// shows progress). Admin accounts, Inactive accounts, people without an
// email and anyone beyond today's limit are skipped with a reason.
// Returns { results: [{ id, status: 'sent'|'failed'|'skipped', reason? }],
//           sent_today, limit }.
import { json, error, auth, body, checkOrigin, ensureActiveColumn } from '../../_lib/util.js';
import {
  dailyLimit, sentToday, buildLoginEmail, buildNoticeEmail, sendToUser,
  resolveLoginPassword, savePassword, hasValidEmail, pause,
} from '../../_lib/campusmail.js';

const MAX_ITEMS = 20;

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  if (!env.RESEND_API_KEY) return error('RESEND_API_KEY সেট করা নেই — ইমেইল পাঠানো যাবে না।', 500);
  const d = await body(request);
  const kind = d && d.kind;
  if (kind !== 'login' && kind !== 'notice') return error('কী ধরনের ইমেইল, তা বলা হয়নি।', 400);
  const items = Array.isArray(d.items) ? d.items.filter((x) => x && typeof x.id === 'string' && x.id.trim()) : [];
  if (!items.length) return error('কাউকে বাছাই করা হয়নি।', 400);
  if (items.length > MAX_ITEMS) return error(`একবারে সর্বোচ্চ ${MAX_ITEMS} জনকে পাঠানো যায়।`, 400);
  let subject = '', text = '';
  if (kind === 'notice') {
    subject = String(d.subject || '').trim();
    text = String(d.text || '').trim();
    if (!subject) return error('ইমেইলের বিষয় (Subject) লিখুন।', 400);
    if (!text) return error('ইমেইলের বার্তা লিখুন।', 400);
    if (text.length > 10000) return error('বার্তা খুব বড় — ১০,০০০ অক্ষরের মধ্যে রাখুন।', 400);
  }
  await ensureActiveColumn(env);
  const limit = dailyLimit(env);
  let today = await sentToday(env);
  const results = [];
  let first = true;
  for (const item of items) {
    const id = item.id.trim();
    const user = await env.EXAM_DB.prepare('SELECT id, name, role, year, email, password_hash, salt, active FROM users WHERE id = ?').bind(id).first();
    if (!user) { results.push({ id, status: 'skipped', reason: 'not-found' }); continue; }
    if (user.role === 'admin') { results.push({ id, status: 'skipped', reason: 'admin' }); continue; }
    if (Number(user.active) === 0) { results.push({ id, status: 'skipped', reason: 'inactive' }); continue; }
    if (!hasValidEmail(user)) { results.push({ id, status: 'skipped', reason: 'no-email' }); continue; }
    if (today >= limit) { results.push({ id, status: 'skipped', reason: 'limit' }); continue; }
    let mail;
    let newPassword = null;
    if (kind === 'login') {
      const r = await resolveLoginPassword(user, item.password, d.overwrite === true);
      if (!r.ok) { results.push({ id, status: 'skipped', reason: r.reason }); continue; }
      if (r.setHash) newPassword = r.password;
      mail = buildLoginEmail({ name: user.name, id: user.id, password: r.password, hasPassword: !!user.password_hash });
    } else {
      mail = buildNoticeEmail({ subject, text, user });
    }
    if (!first) await pause();
    first = false;
    // Save a new password only once the email actually went out, so a
    // failed send never changes what the student logs in with.
    const sent = await sendToUser(env, { user, kind, subject: mail.subject, text: mail.text, sentBy: a.user.id });
    if (sent.status === 'sent') {
      today++;
      if (newPassword) await savePassword(env, user.id, newPassword);
      results.push({ id, status: 'sent', ...(newPassword ? { password_set: true } : {}) });
    } else {
      results.push({ id, status: 'failed', reason: sent.error || 'failed' });
    }
  }
  return json({ results, sent_today: today, limit });
}
