// /api/admin/notices — the office's notice board (admin only).
// GET    -> { notices }   every notice, newest first, with how many
//                          people have read each one
// POST { title, body, audience:[...], urgent, website }   give a new notice
// POST { action:'toggle', id, active }           show / hide a notice
// POST { action:'website', id, website }         on / off the public website
// POST { action:'delete', id }                   remove it for good
// audience tokens: 'teachers' | 'y1'..'y4' | 'quran' | 'all' (see
// _lib/notices.js). Hiding keeps the notice and its read marks; the
// bell and the সারসংক্ষেপ card only ever show active notices.
import { json, error, auth, body, checkOrigin, nowIso } from '../_lib/util.js';
import { ensureNotices, validateNotice, parseAudience, NO_STORE } from '../_lib/notices.js';

export async function onRequestGet({ env, request }) {
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  await ensureNotices(env);
  const rows = (await env.EXAM_DB.prepare(
    `SELECT n.id, n.title, n.body, n.audience, n.urgent, n.active, n.website, n.created_at,
       (SELECT COUNT(*) FROM notice_reads r WHERE r.notice_id = n.id) AS read_count
     FROM notices n ORDER BY n.id DESC LIMIT 200`
  ).all()).results || [];
  return json({
    notices: rows.map((n) => ({
      ...n, audience: parseAudience(n.audience),
      urgent: !!n.urgent, active: !!n.active, website: !!n.website,
    })),
  }, 200, NO_STORE);
}

export async function onRequestPost({ env, request }) {
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = (await body(request)) || {};
  await ensureNotices(env);
  const db = env.EXAM_DB;

  if (d.action === 'toggle' || d.action === 'website' || d.action === 'delete') {
    const id = Number(d.id);
    if (!Number.isInteger(id) || id <= 0) return error('নোটিশটি পাওয়া যায়নি।', 404);
    const found = await db.prepare('SELECT id FROM notices WHERE id = ?').bind(id).first();
    if (!found) return error('নোটিশটি পাওয়া যায়নি।', 404);
    if (d.action === 'delete') {
      await db.batch([
        db.prepare('DELETE FROM notice_reads WHERE notice_id = ?').bind(id),
        db.prepare('DELETE FROM notices WHERE id = ?').bind(id),
      ]);
    } else if (d.action === 'website') {
      await db.prepare('UPDATE notices SET website = ? WHERE id = ?').bind(d.website ? 1 : 0, id).run();
    } else {
      await db.prepare('UPDATE notices SET active = ? WHERE id = ?').bind(d.active ? 1 : 0, id).run();
    }
    return json({ ok: true });
  }

  const v = validateNotice(d);
  if (!v.ok) return error(v.error);
  const ins = await db.prepare(
    `INSERT INTO notices (title, body, audience, urgent, website, active, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
  ).bind(v.value.title, v.value.body, JSON.stringify(v.value.audience),
    v.value.urgent ? 1 : 0, v.value.website ? 1 : 0, a.user.id, nowIso()).run();
  return json({ ok: true, id: ins.meta.last_row_id });
}
