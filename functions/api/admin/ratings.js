// GET /api/admin/ratings — ALL class ratings (admin only).
// Response:
//   { total, average, best, per_teacher, comments }
//   best: the teacher with the highest average rating
//     { teacher_id, teacher_name, book, average, count } — book is the
//     book of that teacher's most-rated class. null when no ratings.
//   per_teacher: [{ teacher_id, teacher_name, classes, average, count }]
//     one row per teacher with ratings (plus one row for recordings with
//     no teacher, teacher_id null, teacher_name null), sorted by average
//     DESC, then count DESC. classes = number of distinct classes rated.
//   comments: recent ratings WITH a comment (newest first, latest 50):
//     [{ id, student_id, student_name, teacher_id, teacher_name, stars,
//        comment, created_at, recording_id, book, class_date }]
import { json, auth } from '../_lib/util.js';

function round1(n) {
  return Math.round(n * 10) / 10;
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const rows = await env.EXAM_DB.prepare(
    `SELECT cr.id AS rating_id, cr.stars, cr.comment, cr.created_at,
            r.id AS recording_id, r.book, r.class_date, r.year, r.teacher_id,
            u.id AS student_id, u.name AS student_name,
            t.name AS teacher_name
     FROM class_ratings cr
     JOIN recordings r ON r.id = cr.recording_id
     JOIN users u ON u.id = cr.student_id
     LEFT JOIN users t ON t.id = r.teacher_id
     ORDER BY cr.created_at DESC`
  ).all();
  const list = rows.results || [];
  const total = list.length;
  const average = total ? round1(list.reduce((t, r) => t + r.stars, 0) / total) : null;
  // Per-teacher aggregates (key '' = recordings with no teacher).
  const byTeacher = new Map();
  for (const r of list) {
    const key = r.teacher_id || '';
    let t = byTeacher.get(key);
    if (!t) {
      t = { teacher_id: r.teacher_id || null, teacher_name: r.teacher_name || null, total: 0, count: 0, classes: new Set(), books: new Map() };
      byTeacher.set(key, t);
    }
    t.total += r.stars;
    t.count += 1;
    t.classes.add(r.recording_id);
    t.books.set(r.book, (t.books.get(r.book) || 0) + 1);
  }
  const perTeacher = [...byTeacher.values()]
    .map((t) => ({
      teacher_id: t.teacher_id,
      teacher_name: t.teacher_name,
      classes: t.classes.size,
      average: round1(t.total / t.count),
      count: t.count,
    }))
    .sort((x, y) => y.average - x.average || y.count - x.count);
  let best = null;
  const withTeacher = perTeacher.filter((t) => t.teacher_id);
  if (withTeacher.length) {
    const b = withTeacher[0];
    const agg = byTeacher.get(b.teacher_id);
    const book = [...agg.books.entries()].sort((x, y) => y[1] - x[1])[0][0];
    best = { teacher_id: b.teacher_id, teacher_name: b.teacher_name, book, average: b.average, count: b.count };
  }
  const comments = list
    .filter((r) => (r.comment || '').trim())
    .slice(0, 50)
    .map((r) => ({
      id: r.rating_id, student_id: r.student_id, student_name: r.student_name,
      teacher_id: r.teacher_id || null, teacher_name: r.teacher_name || null,
      stars: r.stars, comment: r.comment, created_at: r.created_at,
      recording_id: r.recording_id, book: r.book, class_date: r.class_date,
    }));
  return json({ total, average, best, per_teacher: perTeacher, comments });
}
