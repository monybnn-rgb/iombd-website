// POST /api/admin/users/bulk — act on many students/teachers at once.
// Body: { action, ids: [userId, ...], with_exam_data? }
//   action 'check'      -> { exams: {id: n}, payments: {id: n} } — who has
//                          exam records / salary records (nothing changes).
//   action 'delete'     -> deletes the accounts (see _lib/accounts.js).
//                          A student who sat exams is deleted only when
//                          with_exam_data is true (their answers, marks and
//                          khata photos are deleted with them); otherwise
//                          skipped. A paid teacher is always skipped (salary
//                          records are kept) — set them Inactive instead.
//   action 'deactivate' -> active = 0 and every open session ends at once.
//   action 'activate'   -> active = 1.
// Only student and teacher accounts are ever touched; admin accounts and the
// admin's own account are always skipped.
// Returns { ok, action, done, skipped: [{id, reason}], attempts?, photos? }.
import { json, error, auth, body, checkOrigin, ensureActiveColumn } from '../../_lib/util.js';
import { accountRecords, deleteAccounts } from '../../_lib/accounts.js';

const MAX_IDS = 5000;
const ph = (arr) => arr.map(() => '?').join(',');

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  const action = d && d.action;
  if (!['check', 'delete', 'activate', 'deactivate'].includes(action)) return error('কাজটি ঠিকমতো বলা হয়নি।', 400);
  if (!Array.isArray(d.ids) || !d.ids.length) return error('কোনো ব্যবহারকারী বাছাই করা হয়নি।', 400);
  if (d.ids.length > MAX_IDS) return error('একবারে সর্বোচ্চ ' + MAX_IDS + ' জন বাছাই করা যায়।', 400);
  const ids = [...new Set(d.ids.map((x) => String(x || '').trim()).filter(Boolean))];

  try {
    if (action === 'check') {
      const r = await accountRecords(env, ids);
      return json({ ok: true, action, exams: r.exams, payments: r.payments, quran: r.quran || {} });
    }
    if (action === 'delete') {
      const r = await deleteAccounts(env, ids, { withExamData: d.with_exam_data === true, selfId: a.user.id });
      return json({ ok: true, action, done: r.deleted.length, skipped: r.skipped, attempts: r.attempts, photos: r.photos });
    }

    // activate / deactivate
    await ensureActiveColumn(env);
    const { roles } = await accountRecords(env, ids);
    const targets = ids.filter((id) => (roles[id] === 'student' || roles[id] === 'teacher') && id !== a.user.id);
    const skipped = ids.filter((id) => !targets.includes(id)).map((id) => ({ id, reason: roles[id] ? 'admin' : 'not_found' }));
    for (let i = 0; i < targets.length; i += 50) {
      const chunk = targets.slice(i, i + 50);
      if (action === 'deactivate') {
        await env.EXAM_DB.batch([
          env.EXAM_DB.prepare(`UPDATE users SET active = 0 WHERE id IN (${ph(chunk)}) AND role IN ('student','teacher')`).bind(...chunk),
          env.EXAM_DB.prepare(`DELETE FROM sessions WHERE user_id IN (${ph(chunk)})`).bind(...chunk),
        ]);
      } else {
        await env.EXAM_DB.prepare(
          `UPDATE users SET active = 1 WHERE id IN (${ph(chunk)}) AND role IN ('student','teacher')`
        ).bind(...chunk).run();
      }
    }
    return json({ ok: true, action, done: targets.length, skipped });
  } catch (ex) {
    return error('কাজটি শেষ করা যায়নি: ' + ((ex && ex.message) || ''), 500);
  }
}
