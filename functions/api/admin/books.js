// Admin book management — list + add.
// GET  /api/admin/books — all books, sorted by year, sort_order, title.
// POST /api/admin/books — add a book: { title, year (1–5), drive_link,
//   sort_order? }. The Drive link may be any share/open/uc link or a bare
//   file ID — it is normalised to the direct-download form
//   (uc?export=download&id=...). Non-Drive links are stored as-is.
import { json, error, auth, body, uid, nowIso, normalizeDriveLink, yearIntToText, bookDownloadUrl } from '../_lib/util.js';

function publicBook(b) {
  return {
    id: b.id, title: b.title, year: b.year, year_name: yearIntToText(b.year),
    drive_link: b.drive_link, download_url: bookDownloadUrl(b), sort_order: b.sort_order,
    created_at: b.created_at,
  };
}

function validateBook(d) {
  const title = typeof d.title === 'string' ? d.title.trim() : '';
  if (!title) return { ok: false, error: 'বইয়ের নাম লিখুন।' };
  if (title.length > 200) return { ok: false, error: 'বইয়ের নাম ২০০ অক্ষরের বেশি হতে পারবে না।' };
  const year = Number(d.year);
  if (!Number.isInteger(year) || year < 1 || year > 5) {
    return { ok: false, error: 'বর্ষ ১ম–৫ম-এর মধ্যে দিন।' };
  }
  const link = typeof d.drive_link === 'string' ? d.drive_link.trim() : '';
  if (!link) return { ok: false, error: 'Google Drive-এর লিংক দিন।' };
  let sortOrder = d.sort_order === undefined || d.sort_order === '' ? 0 : Number(d.sort_order);
  if (!Number.isFinite(sortOrder)) sortOrder = 0;
  sortOrder = Math.trunc(sortOrder);
  return { ok: true, value: { title, year, drive_link: normalizeDriveLink(link), sort_order: sortOrder } };
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const rows = await env.EXAM_DB.prepare(
    'SELECT * FROM books ORDER BY year, sort_order, title'
  ).all();
  return json({ books: (rows.results || []).map(publicBook) });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const v = validateBook(d);
  if (!v.ok) return error(v.error, 400);
  const id = uid();
  await env.EXAM_DB.prepare(
    `INSERT INTO books (id, title, year, drive_link, sort_order, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, v.value.title, v.value.year, v.value.drive_link, v.value.sort_order, a.user.id, nowIso()).run();
  const row = await env.EXAM_DB.prepare('SELECT * FROM books WHERE id = ?').bind(id).first();
  return json({ book: publicBook(row) }, 201);
}
