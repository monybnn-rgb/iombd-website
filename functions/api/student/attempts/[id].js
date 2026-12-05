// GET /api/student/attempts/:id — resume an in-progress attempt (questions + saved answers).
import { json, error, auth, publicQuestion, attemptDeadline, parseSyllabus } from '../../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const attempt = await env.EXAM_DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(params.id).first();
  if (!attempt || attempt.student_id !== a.user.id) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  if (attempt.status !== 'in_progress') return error('এই পরীক্ষা ইতিমধ্যে জমা দেওয়া হয়েছে।', 403);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(attempt.exam_id).first();
  const order = JSON.parse(attempt.order_json);
  const qids = [...order.mcq.map((m) => m.qid), ...order.typed, ...order.khata];
  const qmap = {};
  if (qids.length) {
    const ph = qids.map(() => '?').join(',');
    const rows = await env.EXAM_DB.prepare(`SELECT * FROM questions WHERE id IN (${ph})`).bind(...qids).all();
    for (const q of rows.results || []) qmap[q.id] = q;
  }
  const marks = { mcq: exam.marks_mcq, typed: exam.marks_typed, khata: exam.marks_khata };
  const questions = [
    ...order.mcq.map((m) => ({ ...publicQuestion(qmap[m.qid], m), marks: marks.mcq })),
    ...order.typed.map((id) => ({ ...publicQuestion(qmap[id]), marks: marks.typed })),
    ...order.khata.map((id) => ({ ...publicQuestion(qmap[id]), marks: marks.khata })),
  ].filter((q) => q.question);
  const ansRows = await env.EXAM_DB.prepare(
    'SELECT question_id, answer_text, photo_key FROM answers WHERE attempt_id = ?'
  ).bind(attempt.id).all();
  const answers = {};
  for (const r of ansRows.results || []) answers[r.question_id] = { answer_text: r.answer_text, photo_key: r.photo_key };
  return json({
    attempt: { id: attempt.id, started_at: attempt.started_at, deadline: new Date(attemptDeadline(attempt, exam)).toISOString() },
    exam: { id: exam.id, title: exam.title, type: exam.type, subject: exam.subject, duration_min: exam.duration_min, end_at: exam.end_at, syllabus: parseSyllabus(exam.syllabus) },
    questions,
    answers,
  });
}
