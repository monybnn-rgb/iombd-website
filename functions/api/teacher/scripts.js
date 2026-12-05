// GET /api/teacher/scripts — submitted/marked scripts for MY subject only.
import { json, auth, settleExpiredAttempts } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const subject = a.user.subject;
  if (!subject) return json({ scripts: [], note: 'আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।' });
  const exams = await env.EXAM_DB.prepare('SELECT id FROM exams WHERE subject = ?').bind(subject).all();
  for (const e of exams.results || []) await settleExpiredAttempts(env, e.id);
  const rows = await env.EXAM_DB.prepare(
    `SELECT at.id AS attempt_id, at.status, at.total_marks, at.submitted_at,
            u.id AS student_id, u.name AS student_name,
            e.id AS exam_id, e.title AS exam_title, e.type AS exam_type,
            e.marks_typed, e.marks_khata,
            (SELECT COUNT(*) FROM answers an JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type IN ('typed','khata')) AS written_total,
            (SELECT COUNT(*) FROM answers an JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type IN ('typed','khata') AND an.marks IS NOT NULL) AS written_marked
     FROM attempts at
     JOIN users u ON u.id = at.student_id
     JOIN exams e ON e.id = at.exam_id
     WHERE e.subject = ? AND at.status IN ('submitted','marked')
     ORDER BY at.submitted_at DESC`
  ).bind(subject).all();
  return json({ scripts: rows.results || [] });
}
