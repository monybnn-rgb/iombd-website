// /api/admin/bank — GET list bank questions (?subject=&type=), DELETE ?qid= unbank.
import { json, error, auth, checkOrigin } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const url = new URL(request.url);
  const subject = url.searchParams.get('subject') || '';
  const type = url.searchParams.get('type') || '';
  let sql = `SELECT * FROM questions WHERE bank = 1`;
  const binds = [];
  if (subject) { sql += ' AND subject = ?'; binds.push(subject); }
  if (type) { sql += ' AND type = ?'; binds.push(type); }
  sql += ' ORDER BY subject, type, id';
  const rows = await env.EXAM_DB.prepare(sql).bind(...binds).all();
  return json({ questions: rows.results || [] });
}

export async function onRequestDelete(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const qid = new URL(request.url).searchParams.get('qid');
  if (!qid) return error('প্রশ্ন ঠিক করা হয়নি।', 400);
  const q = await env.EXAM_DB.prepare('SELECT * FROM questions WHERE id = ?').bind(qid).first();
  if (!q) return error('প্রশ্ন পাওয়া যায়নি।', 404);
  if (q.exam_id) {
    await env.EXAM_DB.prepare('UPDATE questions SET bank = 0 WHERE id = ?').bind(qid).run();
    return json({ ok: true, note: 'প্রশ্ন পরীক্ষায় রয়ে গেছে, শুধু ব্যাংক থেকে সরানো হয়েছে।' });
  }
  await env.EXAM_DB.prepare('DELETE FROM questions WHERE id = ?').bind(qid).run();
  return json({ ok: true });
}
