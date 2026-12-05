// POST /api/admin/bank/:id/copy — copy a bank question into an exam. Body: { examId }.
import { json, error, auth, body, uid, checkOrigin } from '../../../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d || !d.examId) return error('পরীক্ষা ঠিক করা হয়নি।', 400);
  const q = await env.EXAM_DB.prepare('SELECT * FROM questions WHERE id = ? AND bank = 1').bind(params.id).first();
  if (!q) return error('ব্যাংকে প্রশ্ন পাওয়া যায়নি।', 404);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(d.examId).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  if (q.subject !== exam.subject) return error('প্রশ্নের বিষয় আর পরীক্ষার বিষয় মিলছে না।', 400);
  const dup = await env.EXAM_DB.prepare(
    'SELECT id FROM questions WHERE exam_id = ? AND question = ?'
  ).bind(exam.id, q.question).first();
  if (dup) return error('এই প্রশ্ন পরীক্ষায় ইতিমধ্যে আছে।', 400);
  const id = uid();
  await env.EXAM_DB.prepare(
    `INSERT INTO questions (id, exam_id, subject, type, question, options_json, correct_answer, marks, bank)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).bind(id, exam.id, q.subject, q.type, q.question, q.options_json, q.correct_answer, q.marks).run();
  return json({ ok: true, id }, 201);
}
