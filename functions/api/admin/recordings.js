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
    teacher_id: r.teacher_id || null, teacher_name: r.teacher_name || null,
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
  // teacher_id is optional (a recording may belong to no teacher); when
  // given it must be a teacher's Edufy ID — the handler checks it exists.
  const teacherId = typeof d.teacher_id === 'string' ? d.teacher_id.trim() : '';
  let sortOrder = d.sort_order === undefined || d.sort_order === '' ? 0 : Number(d.sort_order);
  if (!Number.isFinite(sortOrder)) sortOrder = 0;
  sortOrder = Math.trunc(sortOrder);
  return { ok: true, value: { book, year, class_date: classDate, youtube_link: link.slice(0, 2000), teacher_id: teacherId || null, sort_order: sortOrder } };
}

// A teacher_id, when given, must be an existing teacher's id.
async function checkTeacherId(env, teacherId) {
  if (!teacherId) return { ok: true, value: null };
  const row = await env.EXAM_DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(teacherId).first();
  if (!row || row.role !== 'teacher') return { ok: false, error: 'শিক্ষক পাওয়া যায়নি — শিক্ষকের Edufy আইডি ঠিক করে দিন।' };
  return { ok: true, value: teacherId };
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const rows = await env.EXAM_DB.prepare(
    `SELECT r.*, u.name AS teacher_name FROM recordings r LEFT JOIN users u ON u.id = r.teacher_id ORDER BY r.year, r.book, r.class_date DESC, r.sort_order`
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
  const t = await checkTeacherId(env, v.value.teacher_id);
  if (!t.ok) return error(t.error, 400);
  const id = uid();
  await env.EXAM_DB.prepare(
    `INSERT INTO recordings (id, book, year, class_date, youtube_link, teacher_id, sort_order, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, v.value.book, v.value.year, v.value.class_date, v.value.youtube_link, t.value, v.value.sort_order, a.user.id, nowIso()).run();
  const row = await env.EXAM_DB.prepare(
    'SELECT r.*, u.name AS teacher_name FROM recordings r LEFT JOIN users u ON u.id = r.teacher_id WHERE r.id = ?'
  ).bind(id).first();
  return json({ recording: publicRecording(row) }, 201);
}
