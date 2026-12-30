// /api/support — MY chat with the office (student or teacher).
// GET            -> { messages }            my newest messages
// GET ?after=<id> -> { messages }           only the newer ones (polling)
// GET ?count=1   -> { unread }              office answers I have not opened
// POST { text }  -> { message }             write to the office
// POST { action: 'seen', id }               I have read up to this message
// Every query is bound to the logged-in user's own id: no id is taken from
// the request, so nobody can read or write another person's chat.
import { json, error, auth, body, checkOrigin } from './_lib/util.js';
import { ensureSupport, cleanText, getMessages, insertMessage, toId, MAX_TEXT, NO_STORE } from './_lib/support.js';

const ROLES = ['student', 'teacher'];

export async function onRequestGet({ env, request }) {
  const a = await auth(env, request, ROLES);
  if (a.response) return a.response;
  await ensureSupport(env);
  const q = new URL(request.url).searchParams;
  if (q.get('count')) {
    const r = await env.EXAM_DB.prepare(
      `SELECT COUNT(*) AS n FROM support_messages WHERE user_id = ?1 AND from_admin = 1
       AND id > COALESCE((SELECT seen_id FROM support_threads WHERE user_id = ?1), 0)`
    ).bind(a.user.id).first();
    return json({ unread: r.n }, 200, NO_STORE);
  }
  return json({ messages: await getMessages(env, a.user.id, toId(q.get('after'))) }, 200, NO_STORE);
}

export async function onRequestPost({ env, request }) {
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ROLES);
  if (a.response) return a.response;
  const d = await body(request);
  await ensureSupport(env);
  const db = env.EXAM_DB, me = a.user;

  if (d && d.action === 'seen') {
    await db.prepare('UPDATE support_threads SET seen_id = MAX(seen_id, MIN(?, last_id)) WHERE user_id = ?').bind(toId(d.id), me.id).run();
    return json({ ok: true });
  }

  const text = cleanText(d && d.text);
  if (!text) return error(`বার্তা লিখুন (সর্বোচ্চ ${MAX_TEXT} অক্ষর)।`);
  const recent = await db.prepare('SELECT COUNT(*) AS n FROM support_messages WHERE user_id = ? AND from_admin = 0 AND created_at > ?')
    .bind(me.id, new Date(Date.now() - 10 * 60 * 1000).toISOString()).first();
  if (recent.n >= 30) return error('অল্প সময়ে অনেক বার্তা গেছে — কয়েক মিনিট পরে আবার লিখুন।', 429);

  const [ins] = await db.batch([
    insertMessage(env, me.id, text),
    db.prepare(`INSERT INTO support_threads (user_id, name, role, last_id, last_user_id, waiting)
      SELECT ?1, ?2, ?3, MAX(id), MAX(id), 1 FROM support_messages WHERE user_id = ?1
      ON CONFLICT(user_id) DO UPDATE SET name = excluded.name, role = excluded.role,
        last_id = excluded.last_id, last_user_id = excluded.last_user_id, waiting = 1`).bind(me.id, me.name, me.role),
  ]);
  return json({ message: { id: ins.meta.last_row_id, from_admin: false, text, created_at: new Date().toISOString() } });
}
