// POST /api/student/exams/:id/start — start (or resume) my one attempt.
// Shuffles the questions and the MCQ option order for this student only.
import { json, error, auth, uid, shuffle, isExamOpen, publicQuestion, attemptDeadline, nowIso, checkOrigin, parseSyllabus } from '../../../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const user = a.user;
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  // A draft (a teacher's paper the office has not published yet) can never
  // be started — even by guessing its id.
  if (exam.status === 'draft') return error('এই পরীক্ষা এখনো প্রকাশ হয়নি — অফিস প্রকাশ করলে আসবে।', 403);
  if (!isExamOpen(exam)) return error('এই পরীক্ষার সময় এখন নয়। সময় দেখে আবার আসুন।', 403);

  // One attempt only — resume if it exists.
  let attempt = await env.EXAM_DB.prepare(
    'SELECT * FROM attempts WHERE exam_id = ? AND student_id = ?'
  ).bind(exam.id, user.id).first();
  if (attempt && attempt.status !== 'in_progress') {
    return error('এই পরীক্ষা আপনি ইতিমধ্যে জমা দিয়েছেন।', 403);
  }
  if (!attempt) {
    const qs = await env.EXAM_DB.prepare(
      `SELECT * FROM questions WHERE exam_id = ? ORDER BY type, id`
    ).bind(exam.id).all();
    const byType = { mcq: [], typed: [], khata: [] };
    for (const q of qs.results || []) byType[q.type].push(q);
    const pick = (list, n) => shuffle(list).slice(0, Math.min(n, list.length));
    const order = {
      mcq: pick(byType.mcq, exam.req_mcq).map((q) => ({
        qid: q.id,
        options: shuffle(['ক', 'খ', 'গ', 'ঘ']),
      })),
      typed: pick(byType.typed, exam.req_typed).map((q) => q.id),
      khata: pick(byType.khata, exam.req_khata).map((q) => q.id),
    };
    attempt = { id: uid(), exam_id: exam.id, student_id: user.id, status: 'in_progress', started_at: nowIso(), order_json: JSON.stringify(order) };
    await env.EXAM_DB.prepare(
      `INSERT INTO attempts (id, exam_id, student_id, status, started_at, order_json) VALUES (?, ?, ?, 'in_progress', ?, ?)`
    ).bind(attempt.id, exam.id, user.id, attempt.started_at, attempt.order_json).run();
  }

  const order = JSON.parse(attempt.order_json);
  const qids = [...order.mcq.map((m) => m.qid), ...order.typed, ...order.khata];
  const qmap = {};
  if (qids.length) {
    const placeholders = qids.map(() => '?').join(',');
    const rows = await env.EXAM_DB.prepare(`SELECT * FROM questions WHERE id IN (${placeholders})`).bind(...qids).all();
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
