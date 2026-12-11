// GET /api/student/results — my published results.
import { json, auth, isPublished, examTotal } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const rows = await env.EXAM_DB.prepare(
    `SELECT at.id AS attempt_id, at.status, at.total_marks, at.submitted_at,
            e.id AS exam_id, e.title, e.type, e.subject, e.published, e.publish_at,
            e.marks_mcq, e.marks_typed, e.marks_khata, e.req_mcq, e.req_typed, e.req_khata
     FROM attempts at JOIN exams e ON e.id = at.exam_id
     WHERE at.student_id = ? AND at.status IN ('submitted','marked') AND e.status = 'published'
     ORDER BY at.submitted_at DESC`
  ).bind(a.user.id).all();
  const out = [];
  for (const r of rows.results || []) {
    if (!isPublished(r)) continue;
    const qs = await env.EXAM_DB.prepare(
      `SELECT type, COUNT(*) AS n FROM questions WHERE exam_id = ? GROUP BY type`
    ).bind(r.exam_id).all();
    const avail = { mcq: 0, typed: 0, khata: 0 };
    for (const q of qs.results || []) avail[q.type] = q.n;
    out.push({
      attempt_id: r.attempt_id, exam_id: r.exam_id, title: r.title, type: r.type,
      subject: r.subject, status: r.status, total_marks: r.total_marks,
      max_marks: examTotal(r, avail).total, submitted_at: r.submitted_at,
    });
  }
  return json({ results: out });
}
