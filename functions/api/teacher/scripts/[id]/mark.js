// POST /api/teacher/scripts/:id/mark — save marks + comments for typed/khata answers.
// Body: { marks: [{ answerId, marks, comment }] }. Partial marking is allowed;
// the script becomes 'marked' when every written answer has marks.
import { json, error, auth, body, autoMarkAttempt, nowIso, checkOrigin, teacherSubjects } from '../../../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const data = await body(request);
  if (!data || !Array.isArray(data.marks)) return error('নম্বর দেওয়া হয়নি।', 400);
  const attempt = await env.EXAM_DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(params.id).first();
  if (!attempt) return error('খাতা পাওয়া যায়নি।', 404);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(attempt.exam_id).first();
  if (exam.marks_locked) return error('এই পরীক্ষার নম্বর পরিবর্তন বন্ধ (লক) করা আছে — শুধু অফিস বদলাতে পারবে।', 403);
  if (!teacherSubjects(a.user).includes(exam.subject)) return error('এই খাতা আপনার বিষয়ের নয়।', 403);
  if (attempt.status === 'in_progress') return error('শিক্ষার্থী এখনো পরীক্ষা দিচ্ছে।', 403);
  const maxByType = { typed: exam.marks_typed, khata: exam.marks_khata };
  let saved = 0;
  for (const m of data.marks) {
    if (!m.answerId) continue;
    const row = await env.EXAM_DB.prepare(
      `SELECT an.id, q.type FROM answers an JOIN questions q ON q.id = an.question_id
       WHERE an.id = ? AND an.attempt_id = ?`
    ).bind(m.answerId, attempt.id).first();
    if (!row || (row.type !== 'typed' && row.type !== 'khata')) continue;
    const max = maxByType[row.type];
    let marks = Number(m.marks);
    if (!Number.isFinite(marks) || marks < 0) marks = 0;
    if (marks > max) marks = max;
    const comment = typeof m.comment === 'string' ? m.comment.slice(0, 1000) : '';
    await env.EXAM_DB.prepare(
      'UPDATE answers SET marks = ?, comment = ?, updated_at = ? WHERE id = ?'
    ).bind(marks, comment, nowIso(), m.answerId).run();
    saved++;
  }
  const total = await autoMarkAttempt(env, attempt, exam);
  const pending = await env.EXAM_DB.prepare(
    `SELECT COUNT(*) AS n FROM answers an JOIN questions q ON q.id = an.question_id
     WHERE an.attempt_id = ? AND q.type IN ('typed','khata') AND an.marks IS NULL`
  ).bind(attempt.id).first();
  if (pending && pending.n === 0 && attempt.status === 'submitted') {
    await env.EXAM_DB.prepare(`UPDATE attempts SET status = 'marked' WHERE id = ?`).bind(attempt.id).run();
  }
  return json({ ok: true, saved, total_marks: total, status: pending && pending.n === 0 ? 'marked' : attempt.status });
}
