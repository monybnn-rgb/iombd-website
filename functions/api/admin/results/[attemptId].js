// GET /api/admin/results/:attemptId — one student's full script for the admin (read-only).
// Shows every answer: MCQ choice vs correct answer, typed text, khata photo,
// plus the marks and comments the teacher gave. The admin results table only
// shows totals, so this is how the admin checks what the student actually wrote.
import { json, error, auth } from '../../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const attempt = await env.EXAM_DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(params.attemptId).first();
  if (!attempt) return error('খাতা পাওয়া যায়নি।', 404);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(attempt.exam_id).first();
  if (attempt.status === 'in_progress') return error('শিক্ষার্থী এখনো পরীক্ষা দিচ্ছে।', 403);
  const student = await env.EXAM_DB.prepare('SELECT id, name FROM users WHERE id = ?').bind(attempt.student_id).first();
  const rows = await env.EXAM_DB.prepare(
    `SELECT q.id AS qid, q.type, q.question, q.options_json, q.correct_answer,
            an.id AS answer_id, an.answer_text, an.photo_key, an.auto_marks, an.marks, an.comment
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
    const item = { answer_id: r.answer_id, question: r.question, type, max_marks: marks[type], comment: r.comment || '' };
    if (type === 'mcq') {
      const opts = JSON.parse(r.options_json || '{}');
      item.my_answer = r.answer_text ? opts[r.answer_text] || '' : '(উত্তর দেয়নি)';
      item.correct_answer = opts[r.correct_answer] || '';
      item.got = r.auto_marks || 0;
    } else if (type === 'typed') {
      item.my_answer = r.answer_text || '(উত্তর দেয়নি)';
      item.got = r.marks;
    } else {
      item.photo_url = r.photo_key ? `/api/photos/${r.photo_key}` : '';
      item.got = r.marks;
    }
    return item;
  };
  const detail = [
    ...order.mcq.map((m) => shape(m.qid, 'mcq')),
    ...order.typed.map((id) => shape(id, 'typed')),
    ...order.khata.map((id) => shape(id, 'khata')),
  ].filter(Boolean);
  return json({
    attempt: { id: attempt.id, status: attempt.status, total_marks: attempt.total_marks, submitted_at: attempt.submitted_at },
    exam: { id: exam.id, title: exam.title, type: exam.type, subject: exam.subject, marks_locked: exam.marks_locked ? 1 : 0 },
    student: { id: student.id, name: student.name },
    detail,
  });
}
