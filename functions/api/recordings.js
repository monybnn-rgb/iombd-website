// GET /api/recordings — class recordings (YouTube links only).
// STUDENTS and ADMIN only — teachers are NOT allowed (403). Nazrin's rule
// (2026-12-05): recordings are for students and the office only.
// - Student: only THEIR OWN year's recordings (from their account's year).
//   If a student has no year set, they see all years, grouped by book.
// - Admin: all recordings; optional ?year=1..5 and ?book=<exact book name>
//   filters. Students cannot use ?year= to see another year's recordings.
// Response: { year: <int|null — the student's own year, or the ?year filter
// for admin>, books: [<book names in this result, in display order>],
// recordings: [{ id, book, year, year_name, class_date, youtube_link }] }
// sorted by book, class_date DESC (newest first). No thumbnail, no image —
// a recording is a date + a "রেকর্ড দেখুন" button that opens YouTube.
import { json, error, auth, yearTextToInt, yearIntToText, isQuranClass } from './_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student', 'admin']);
  if (a.response) return a.response;
  const user = a.user;
  const url = new URL(request.url);
  const qYear = url.searchParams.get('year');
  const qBook = (url.searchParams.get('book') || '').trim();

  let year = null;
  const where = [];
  const binds = [];
  if (user.role === 'student' && isQuranClass(user.year)) {
    return json({ year: null, quran: true, books: [], recordings: [] });
  }
  if (user.role === 'student') {
    // Students see only their own year (the ?year filter is ignored).
    year = yearTextToInt(user.year);
    if (year) {
      where.push('r.year = ?');
      binds.push(year);
    }
  } else if (qYear) {
    const n = Number(qYear);
    if (!Number.isInteger(n) || n < 1 || n > 5) return error('বর্ষ ঠিক নয় — ১–৫-এর মধ্যে দিন।', 400);
    year = n;
    where.push('r.year = ?');
    binds.push(n);
  }
  if (qBook) {
    where.push('r.book = ?');
    binds.push(qBook);
  }

  const rows = await env.EXAM_DB.prepare(
    `SELECT r.id, r.book, r.year, r.class_date, r.youtube_link, r.teacher_id, u.name AS teacher_name
     FROM recordings r LEFT JOIN users u ON u.id = r.teacher_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY r.book, r.class_date DESC, r.sort_order`
  ).bind(...binds).all();
  const recordings = (rows.results || []).map((r) => ({
    id: r.id,
    book: r.book,
    year: r.year,
    year_name: yearIntToText(r.year),
    class_date: r.class_date,
    youtube_link: r.youtube_link,
    teacher_id: r.teacher_id || null,
    teacher_name: r.teacher_name || null,
  }));
  const books = [...new Set(recordings.map((r) => r.book))];
  return json({ year, books, recordings });
}
