// GET /api/teacher/papers — my submitted question papers (drafts I sent to
// the office, and the ones the office has published), with question counts
// and status. A teacher sees ONLY their own papers — never another
// teacher's, and never the office's direct exams.
import { json, auth } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const rows = await env.EXAM_DB.prepare(
    `SELECT * FROM exams WHERE created_by = ? ORDER BY created_at DESC`
  ).bind(a.user.id).all();
  const papers = [];
  for (const e of rows.results || []) {
    const qs = await env.EXAM_DB.prepare(
      `SELECT type, COUNT(*) AS n FROM questions WHERE exam_id = ? GROUP BY type`
    ).bind(e.id).all();
    const counts = { mcq: 0, typed: 0, khata: 0 };
    for (const r of qs.results || []) counts[r.type] = r.n;
    papers.push({
      id: e.id, title: e.title, type: e.type, subject: e.subject, year: e.year,
      status: e.status || 'published', start_at: e.start_at, end_at: e.end_at,
      duration_min: e.duration_min, counts, created_at: e.created_at,
    });
  }
  return json({ papers });
}
