// GET /api/books — book downloads (Google Drive links only).
// STUDENTS and ADMIN only — teachers are NOT allowed (403). Nazrin's rule
// (2026-12-05): book downloads are for students and the office only.
// - Student: only THEIR OWN year's books (from their account's year).
//   If a student has no year set, they see all years, grouped by year.
// - Admin: all books; optional ?year=1..5 filters to one year. Students
//   cannot use ?year= to see another year's books.
// Response: { year: <int|null — the student's own year, or the ?year filter
// for admin>, books: [{ id, title, year, year_name, download_url }] }
// sorted by year, sort_order, title. No cover image, no description —
// book name + download link only. The download URL is the direct-download
// form (uc?export=download&id=...) stored at write time, so clicking it
// starts the download at once. A book in the private R2 bucket gets
// /api/books/:id/file instead (login checked there).
import { json, error, auth, yearTextToInt, yearIntToText, isQuranClass, bookDownloadUrl } from './_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student', 'admin']);
  if (a.response) return a.response;
  const user = a.user;
  const url = new URL(request.url);
  const qYear = url.searchParams.get('year');

  let year = null;
  let where = '';
  const binds = [];
  if (user.role === 'student' && isQuranClass(user.year)) {
    // Quran-class students get Quran books via /api/student/quran only.
    return json({ year: null, quran: true, books: [] });
  }
  if (user.role === 'student') {
    // Students see only their own year (the ?year filter is ignored).
    year = yearTextToInt(user.year);
    if (year) {
      where = 'WHERE year = ?';
      binds.push(year);
    }
  } else if (qYear) {
    const n = Number(qYear);
    if (!Number.isInteger(n) || n < 1 || n > 5) return error('বর্ষ ঠিক নয় — ১–৫-এর মধ্যে দিন।', 400);
    year = n;
    where = 'WHERE year = ?';
    binds.push(n);
  }

  const rows = await env.EXAM_DB.prepare(
    `SELECT id, title, year, drive_link FROM books ${where} ORDER BY year, sort_order, title`
  ).bind(...binds).all();
  const books = (rows.results || []).map((b) => ({
    id: b.id,
    title: b.title,
    year: b.year,
    year_name: yearIntToText(b.year),
    download_url: bookDownloadUrl(b),
  }));
  return json({ year, books });
}
