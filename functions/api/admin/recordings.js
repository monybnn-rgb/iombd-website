// Admin recording management — list + add.
// GET  /api/admin/recordings — all recordings, sorted by year, book,
//      class_date DESC.
// POST /api/admin/recordings — add a recording: { book, year (1–5),
//   class_date (YYYY-MM-DD), youtube_link, sort_order? }.
//   The YouTube link is stored as-is (a watch URL). The office picks the
//   book and the date, then pastes that day's YouTube link (Nazrin,
//   2026-12-05).
import { json, error, auth, body, uid, nowIso, yearIntToText } from '../_lib/util.js';
import { normalizeRecordingDate } from '../_lib/xlsx.js';

function publicRecording(r) {
  return {
    id: r.id, book: r.book, year: r.year, year_name: yearIntToText(r.year),
    class_date: r.class_date, youtube_link: r.youtube_link,
    sort_order: r.sort_order, created_at: r.created_at,
  };
}

export function validateRecording(d) {
  const book = typeof d.book === 'string' ? d.book.trim() : '';
  if (!book) return { ok: false, error: 'কিতাবের নাম লিখুন।' };
  if (book.length > 200) return { ok: false, error: 'কিতাবের নাম ২০০ অক্ষরের বেশি হতে পারবে না।' };
  const year = Number(d.year);
  if (!Number.isInteger(year) || year < 1 || year > 5) {
    return { ok: false, error: 'বর্ষ ১ম–৫ম-এর মধ্যে দিন।' };
  }
  const classDate = normalizeRecordingDate(d.class_date);
  if (!classDate) return { ok: false, error: 'ক্লাসের তারিখ ঠিক নয় — YYYY-MM-DD আকারে দিন (যেমন: 2026-01-10)।' };
  const link = typeof d.youtube_link === 'string' ? d.youtube_link.trim() : '';
  if (!link) return { ok: false, error: 'YouTube-এর লিংক দিন।' };
  if (!/youtube\.com\/|youtu\.be\//i.test(link)) {
    return { ok: false, error: 'YouTube-এর লিংক দিন (youtube.com বা youtu.be)।' };
  }
  let sortOrder = d.sort_order === undefined || d.sort_order === '' ? 0 : Number(d.sort_order);
  if (!Number.isFinite(sortOrder)) sortOrder = 0;
  sortOrder = Math.trunc(sortOrder);
  return { ok: true, value: { book, year, class_date: classDate, youtube_link: link.slice(0, 2000), sort_order: sortOrder } };
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const rows = await env.EXAM_DB.prepare(
    'SELECT * FROM recordings ORDER BY year, book, class_date DESC, sort_order'
  ).all();
  return json({ recordings: (rows.results || []).map(publicRecording) });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const v = validateRecording(d);
  if (!v.ok) return error(v.error, 400);
  const id = uid();
  await env.EXAM_DB.prepare(
    `INSERT INTO recordings (id, book, year, class_date, youtube_link, sort_order, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, v.value.book, v.value.year, v.value.class_date, v.value.youtube_link, v.value.sort_order, a.user.id, nowIso()).run();
  const row = await env.EXAM_DB.prepare('SELECT * FROM recordings WHERE id = ?').bind(id).first();
  return json({ recording: publicRecording(row) }, 201);
}
