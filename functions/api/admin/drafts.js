// GET /api/admin/drafts — question papers teachers sent to the office,
// waiting to be reviewed and published. One row per draft: subject, type,
// year, the teacher who sent it, when it was sent, and question counts.
// Drafts never appear in any student/teacher list — only here.
import { json, auth } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  // Only a teacher's unpublished paper is a review draft: status='draft'
  // AND the 2099 placeholder dates. A real exam the office hid from
  // students also carries status='draft' but keeps its real dates — it
  // must NOT appear here, or it could be force-deleted from this list
  // without the taken-exam double warning.
  const rows = await env.EXAM_DB.prepare(
    `SELECT * FROM exams WHERE status = 'draft' AND start_at LIKE '2099-01-01%' ORDER BY created_at DESC`
  ).all();
  const drafts = [];
  for (const e of rows.results || []) {
    const teacher = e.created_by
      ? await env.EXAM_DB.prepare('SELECT id, name FROM users WHERE id = ?').bind(e.created_by).first()
      : null;
    const qs = await env.EXAM_DB.prepare(
      `SELECT type, COUNT(*) AS n FROM questions WHERE exam_id = ? GROUP BY type`
    ).bind(e.id).all();
    const counts = { mcq: 0, typed: 0, khata: 0 };
    for (const r of qs.results || []) counts[r.type] = r.n;
    drafts.push({
      id: e.id, title: e.title, type: e.type, subject: e.subject, year: e.year,
      status: e.status, created_by: e.created_by,
      teacher_name: teacher ? teacher.name : null,
      duration_min: e.duration_min,
      marks_mcq: e.marks_mcq, marks_typed: e.marks_typed, marks_khata: e.marks_khata,
      req_mcq: e.req_mcq, req_typed: e.req_typed, req_khata: e.req_khata,
      counts, created_at: e.created_at,
    });
  }
  return json({ drafts });
}
