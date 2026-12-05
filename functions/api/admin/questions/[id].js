// DELETE /api/admin/questions/:id — remove a question from its exam.
// Bank questions survive as bank-only (exam_id -> NULL); others are deleted.
import { json, error, auth, checkOrigin } from '../../_lib/util.js';

export async function onRequestDelete(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const q = await env.EXAM_DB.prepare('SELECT * FROM questions WHERE id = ?').bind(params.id).first();
  if (!q) return error('প্রশ্ন পাওয়া যায়নি।', 404);
  const used = await env.EXAM_DB.prepare('SELECT COUNT(*) AS n FROM answers WHERE question_id = ?').bind(q.id).first();
  if (used && used.n > 0) return error('এই প্রশ্নে ইতিমধ্যে উত্তর জমা পড়েছে — মোছা যাবে না।', 400);
  if (q.bank === 1) {
    await env.EXAM_DB.prepare('UPDATE questions SET exam_id = NULL WHERE id = ?').bind(q.id).run();
    return json({ ok: true, note: 'প্রশ্ন ব্যাংকে রয়ে গেছে।' });
  }
  await env.EXAM_DB.prepare('DELETE FROM questions WHERE id = ?').bind(q.id).run();
  return json({ ok: true });
}
