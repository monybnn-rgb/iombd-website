// /api/admin/support — the office's side of the support chat (admin only).
// GET              -> { threads }        everybody who wrote, with real names
// GET ?count=1     -> { waiting }        how many still need an answer
// GET ?user=<id>   -> { messages }       one person's chat
// POST { action: 'reply', user_id, text, seen_id }
// POST { action: 'done', user_id, seen_id }   no answer needed
// seen_id = the newest message the admin had on screen: when the person has
// written again meanwhile, the chat stays in the "waiting" list.
import { json, error, auth, body, checkOrigin } from '../_lib/util.js';
import { ensureSupport, cleanText, getMessages, insertMessage, toId, MAX_TEXT, NO_STORE } from '../_lib/support.js';

export async function onRequestGet({ env, request }) {
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  await ensureSupport(env);
  const db = env.EXAM_DB;
  const q = new URL(request.url).searchParams;
  if (q.get('count')) {
    const r = await db.prepare('SELECT COUNT(*) AS n FROM support_threads WHERE waiting = 1').first();
    return json({ waiting: r.n }, 200, NO_STORE);
  }
  if (q.get('user')) return json({ messages: await getMessages(env, q.get('user')) }, 200, NO_STORE);
  const rows = (await db.prepare(
    `SELECT t.user_id AS id, COALESCE(u.name, t.name) AS name, t.role, t.waiting, t.last_id,
       u.year, u.subject, m.text AS last_text, m.from_admin AS last_from_admin, m.created_at AS last_at
     FROM support_threads t JOIN support_messages m ON m.id = t.last_id LEFT JOIN users u ON u.id = t.user_id
     ORDER BY t.waiting DESC, t.last_id DESC LIMIT 500`
  ).all()).results || [];
  return json({
    threads: rows.map(({ year, subject, ...t }) => ({
      ...t, waiting: !!t.waiting, last_from_admin: !!t.last_from_admin,
      last_text: t.last_text.slice(0, 160), info: (t.role === 'teacher' ? subject : year) || '',
    })),
  }, 200, NO_STORE);
}

export async function onRequestPost({ env, request }) {
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = (await body(request)) || {};
  await ensureSupport(env);
  const db = env.EXAM_DB, id = String(d.user_id || ''), seen = toId(d.seen_id);
  const t = id && await db.prepare('SELECT user_id FROM support_threads WHERE user_id = ?').bind(id).first();
  if (!t) return error('এই কথোপকথনটি পাওয়া যায়নি।', 404);

  if (d.action === 'done') {
    const r = await db.prepare('UPDATE support_threads SET waiting = 0 WHERE user_id = ? AND last_user_id <= ?').bind(id, seen).run();
    if (!r.meta.changes) return error('এর মধ্যে নতুন বার্তা এসেছে — আগে দেখে নিন।', 409);
    return json({ ok: true });
  }
  if (d.action !== 'reply') return error('কাজটি ঠিকমতো বলা হয়নি।');
  const text = cleanText(d.text);
  if (!text) return error(`উত্তর লিখুন (সর্বোচ্চ ${MAX_TEXT} অক্ষর)।`);
  const [ins] = await db.batch([
    insertMessage(env, id, text, a.user.id),
    db.prepare(`UPDATE support_threads SET last_id = (SELECT MAX(id) FROM support_messages WHERE user_id = ?1),
      waiting = CASE WHEN last_user_id > ?2 THEN waiting ELSE 0 END WHERE user_id = ?1`).bind(id, seen),
  ]);
  return json({ ok: true, id: ins.meta.last_row_id });
}
