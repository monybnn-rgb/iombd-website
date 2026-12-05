// GET /api/student/results/:id — one published result in detail (marks + teacher comments).
import { json, error, auth, isPublished } from '../../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const attempt = await env.EXAM_DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(params.id).first();
  if (!attempt || attempt.student_id !== a.user.id) return error('ফলাফল পাওয়া যায়নি।', 404);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(attempt.exam_id).first();
  if (!isPublished(exam)) return error('এই পরীক্ষার ফলাফল এখনো প্রকাশ হয়নি।', 403);
  const rows = await env.EXAM_DB.prepare(
    `SELECT q.id AS qid, q.type, q.question, q.options_json, q.correct_answer,
            an.answer_text, an.photo_key, an.auto_marks, an.marks, an.comment
     FROM answers an JOIN questions q ON q.id = an.question_id
     WHERE an.attempt_id = ?`
  ).bind(attempt.id).all();
  const order = JSON.parse(attempt.order_json);
  const byId = {};
  for (const r of rows.results || []) byId[r.qid] = r;
  const marks = { mcq: exam.marks_mcq, typed: exam.marks_typed, khata: exam.marks_khata };
  const shape = (qid, type) => {
    const r = byId[qid];
    if (!r) return null;
    const item = { question: r.question, type, max_marks: marks[type], comment: r.comment || '' };
    if (type === 'mcq') {
      const opts = JSON.parse(r.options_json || '{}');
      item.my_answer = r.answer_text ? opts[r.answer_text] || '' : '';
      item.correct_answer = opts[r.correct_answer] || '';
      item.got = r.auto_marks || 0;
      item.is_correct = (r.auto_marks || 0) > 0;
    } else if (type === 'typed') {
      item.my_answer = r.answer_text || '';
      item.got = r.marks === null || r.marks === undefined ? null : r.marks;
    } else {
      item.photo_url = r.photo_key ? `/api/photos/${r.photo_key}` : '';
      item.got = r.marks === null || r.marks === undefined ? null : r.marks;
    }
    return item;
  };
  const detail = [
    ...order.mcq.map((m) => shape(m.qid, 'mcq')),
    ...order.typed.map((id) => shape(id, 'typed')),
    ...order.khata.map((id) => shape(id, 'khata')),
  ].filter(Boolean);
  return json({
    exam: { title: exam.title, type: exam.type, subject: exam.subject },
    total_marks: attempt.total_marks, status: attempt.status,
    submitted_at: attempt.submitted_at, detail,
  });
}
