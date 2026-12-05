// POST /api/student/attempts/:id/answers — autosave one answer (MCQ choice or typed text).
import { json, error, auth, body, uid, attemptDeadline, nowIso, checkOrigin } from '../../../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const data = await body(request);
  if (!data || !data.questionId) return error('প্রশ্ন দেওয়া হয়নি।', 400);
  const attempt = await env.EXAM_DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(params.id).first();
  if (!attempt || attempt.student_id !== a.user.id) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  if (attempt.status !== 'in_progress') return error('এই পরীক্ষা ইতিমধ্যে জমা দেওয়া হয়েছে।', 403);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(attempt.exam_id).first();
  // 60 seconds grace for the final save.
  if (Date.now() > attemptDeadline(attempt, exam) + 60000) return error('সময় শেষ হয়ে গেছে।', 403);
  const order = JSON.parse(attempt.order_json);
  const inAttempt = order.mcq.some((m) => m.qid === data.questionId)
    || order.typed.includes(data.questionId) || order.khata.includes(data.questionId);
  if (!inAttempt) return error('এই প্রশ্ন আপনার পরীক্ষায় নেই।', 400);
  const q = await env.EXAM_DB.prepare('SELECT * FROM questions WHERE id = ?').bind(data.questionId).first();
  if (!q) return error('প্রশ্ন পাওয়া যায়নি।', 404);
  let answerText = data.answer === undefined || data.answer === null ? null : String(data.answer);
  if (q.type === 'mcq') {
    if (!['ক', 'খ', 'গ', 'ঘ'].includes(answerText)) return error('সঠিক অপশন বেছে নিন।', 400);
  }
  if (q.type === 'typed' && answerText !== null && answerText.length > 5000) {
    return error('উত্তর অনেক বড় হয়ে গেছে।', 400);
  }
  await env.EXAM_DB.prepare(
    `INSERT INTO answers (id, attempt_id, question_id, answer_text, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(attempt_id, question_id) DO UPDATE SET answer_text = excluded.answer_text, updated_at = excluded.updated_at`
  ).bind(uid(), attempt.id, q.id, answerText, nowIso()).run();
  return json({ ok: true });
}
