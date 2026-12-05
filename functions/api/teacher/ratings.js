// GET /api/teacher/ratings — MY classes' ratings (my classes only).
// A teacher sees ONLY the classes they taught (recordings.teacher_id =
// my id). Ratings for another teacher's classes — or for a recording
// with no teacher — never appear here.
// Response:
//   { average, count, classes_count,
//     classes: [{ recording_id, book, class_date, year, average, count }],
//     comments: [{ id, student_id, student_name, stars, comment,
//                  created_at, recording_id, book, class_date }] }
// average is the mean stars (1 decimal) over all my ratings, or null
// when there are none. classes lists only classes that have >= 1 rating
// (newest first). comments lists only ratings WITH a comment (newest
// first, latest 100).
import { json, auth } from '../_lib/util.js';

function round1(n) {
  return Math.round(n * 10) / 10;
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const rows = await env.EXAM_DB.prepare(
    `SELECT cr.id AS rating_id, cr.stars, cr.comment, cr.created_at,
            r.id AS recording_id, r.book, r.class_date, r.year,
            u.id AS student_id, u.name AS student_name
     FROM class_ratings cr
     JOIN recordings r ON r.id = cr.recording_id
     JOIN users u ON u.id = cr.student_id
     WHERE r.teacher_id = ?
     ORDER BY cr.created_at DESC`
  ).bind(a.user.id).all();
  const list = rows.results || [];
  const count = list.length;
  const average = count ? round1(list.reduce((t, r) => t + r.stars, 0) / count) : null;
  const byClass = new Map();
  for (const r of list) {
    let c = byClass.get(r.recording_id);
    if (!c) {
      c = { recording_id: r.recording_id, book: r.book, class_date: r.class_date, year: r.year, total: 0, count: 0 };
      byClass.set(r.recording_id, c);
    }
    c.total += r.stars;
    c.count += 1;
  }
  const classes = [...byClass.values()]
    .map((c) => ({ recording_id: c.recording_id, book: c.book, class_date: c.class_date, year: c.year, average: round1(c.total / c.count), count: c.count }))
    .sort((x, y) => String(y.class_date).localeCompare(String(x.class_date)));
  const comments = list
    .filter((r) => (r.comment || '').trim())
    .slice(0, 100)
    .map((r) => ({
      id: r.rating_id, student_id: r.student_id, student_name: r.student_name,
      stars: r.stars, comment: r.comment, created_at: r.created_at,
      recording_id: r.recording_id, book: r.book, class_date: r.class_date,
    }));
  return json({ average, count, classes_count: classes.length, classes, comments });
}
