// GET /api/student/exams — my exams (1st year) with attempt status.
import { json, auth, isExamOpen, isPublished, examTotal, settleExpiredAttempts, parseSyllabus } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const user = a.user;
  const now = new Date();
  // Teacher per subject, for the routine view (subject -> teacher name).
  const teachers = await env.EXAM_DB.prepare(
    `SELECT name, subject FROM users WHERE role = 'teacher' AND subject IS NOT NULL`
  ).all();
  const teacherBySubject = {};
  for (const t of teachers.results || []) {
    if (!teacherBySubject[t.subject]) teacherBySubject[t.subject] = t.name;
  }
  const rows = await env.EXAM_DB.prepare(
    `SELECT e.*, at.id AS attempt_id, at.status AS attempt_status, at.total_marks AS attempt_total
     FROM exams e
     LEFT JOIN attempts at ON at.exam_id = e.id AND at.student_id = ?
     WHERE e.year = ? ORDER BY e.start_at DESC`
  ).bind(user.id, user.year || '১ম বর্ষ').all();
  const out = [];
  for (const e of rows.results || []) {
    await settleExpiredAttempts(env, e.id);
    const qs = await env.EXAM_DB.prepare(
      `SELECT type, COUNT(*) AS n FROM questions WHERE exam_id = ? GROUP BY type`
    ).bind(e.id).all();
    const avail = { mcq: 0, typed: 0, khata: 0 };
    for (const r of qs.results || []) avail[r.type] = r.n;
    const t = examTotal(e, avail);
    out.push({
      id: e.id, title: e.title, type: e.type, subject: e.subject,
      teacher: teacherBySubject[e.subject] || null,
      start_at: e.start_at, end_at: e.end_at, duration_min: e.duration_min,
      total_marks: t.total, counts: t.counts,
      status: now < new Date(e.start_at) ? 'upcoming' : isExamOpen(e, now) ? 'open' : 'closed',
      result_published: isPublished(e, now),
      syllabus: parseSyllabus(e.syllabus),
      attempt: e.attempt_id ? { id: e.attempt_id, status: e.attempt_status, total_marks: e.attempt_total } : null,
    });
  }
  return json({ exams: out });
}
