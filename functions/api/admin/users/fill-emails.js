// POST /api/admin/users/fill-emails — fill in MISSING student emails.
// Body: { items: [{ id, email }] } (max 500). Admin only.
// Only a student whose email box is empty gets the new email; a student
// who already has an email is NEVER changed (skipped 'has-email'). Works
// for Active and Inactive students alike. Nothing else is touched.
// Returns { done, results: [{ id, status: 'filled'|'skipped', reason? }] }
// reasons: not-found, not-student, has-email, bad-email.
import { json, error, auth, body, checkOrigin } from '../../_lib/util.js';
import { validateEmail } from '../../_lib/email.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d || !Array.isArray(d.items) || !d.items.length) return error('কোনো তথ্য পাঠানো হয়নি।', 400);
  if (d.items.length > 500) return error('একবারে সর্বোচ্চ ৫০০ জন।', 400);
  const db = env.EXAM_DB;
  const results = [];
  let done = 0;
  for (const it of d.items) {
    const id = String((it && it.id) || '').trim();
    const v = validateEmail(it && it.email);
    if (!id) continue;
    if (!v.ok) { results.push({ id, status: 'skipped', reason: 'bad-email' }); continue; }
    const u = await db.prepare('SELECT id, role, email FROM users WHERE id = ?').bind(id).first();
    if (!u) { results.push({ id, status: 'skipped', reason: 'not-found' }); continue; }
    if (u.role !== 'student') { results.push({ id, status: 'skipped', reason: 'not-student' }); continue; }
    if (u.email && String(u.email).trim()) { results.push({ id, status: 'skipped', reason: 'has-email' }); continue; }
    const r = await db.prepare(
      "UPDATE users SET email = ? WHERE id = ? AND role = 'student' AND (email IS NULL OR TRIM(email) = '')"
    ).bind(v.value, id).run();
    if (r.meta && r.meta.changes === 0) { results.push({ id, status: 'skipped', reason: 'has-email' }); continue; }
    done++;
    results.push({ id, status: 'filled' });
  }
  return json({ done, results });
}
