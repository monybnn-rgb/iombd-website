// Admin book management — edit + delete one book.
// PUT    /api/admin/books/:id — update { title?, year?, drive_link?,
//   sort_order? }. The Drive link is re-normalised to the direct-download
//   form whenever it is given. Fields not given are left unchanged.
// DELETE /api/admin/books/:id — delete the book. (Only the link row is
//   deleted — the PDF itself lives in Google Drive and is untouched.)
import { json, error, auth, body, normalizeDriveLink, yearIntToText } from '../../_lib/util.js';

function publicBook(b) {
  return {
    id: b.id, title: b.title, year: b.year, year_name: yearIntToText(b.year),
    drive_link: b.drive_link, sort_order: b.sort_order,
    created_at: b.created_at,
  };
}

export async function onRequestPut(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const existing = await env.EXAM_DB.prepare('SELECT * FROM books WHERE id = ?').bind(params.id).first();
  if (!existing) return error('বই পাওয়া যায়নি।', 404);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);

  const title = d.title === undefined ? existing.title : String(d.title).trim();
  if (!title) return error('বইয়ের নাম লিখুন।', 400);
  if (title.length > 200) return error('বইয়ের নাম ২০০ অক্ষরের বেশি হতে পারবে না।', 400);
  const year = d.year === undefined ? existing.year : Number(d.year);
  if (!Number.isInteger(year) || year < 1 || year > 5) {
    return error('বর্ষ ১ম–৫ম-এর মধ্যে দিন।', 400);
  }
  const drive_link = d.drive_link === undefined ? existing.drive_link : normalizeDriveLink(String(d.drive_link).trim());
  if (!drive_link) return error('Google Drive-এর লিংক দিন।', 400);
  let sortOrder = d.sort_order === undefined ? existing.sort_order : Number(d.sort_order);
  if (!Number.isFinite(sortOrder)) sortOrder = 0;
  sortOrder = Math.trunc(sortOrder);

  await env.EXAM_DB.prepare(
    'UPDATE books SET title = ?, year = ?, drive_link = ?, sort_order = ? WHERE id = ?'
  ).bind(title, year, drive_link, sortOrder, params.id).run();
  const row = await env.EXAM_DB.prepare('SELECT * FROM books WHERE id = ?').bind(params.id).first();
  return json({ book: publicBook(row) });
}

export async function onRequestDelete(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const existing = await env.EXAM_DB.prepare('SELECT id FROM books WHERE id = ?').bind(params.id).first();
  if (!existing) return error('বই পাওয়া যায়নি।', 404);
  await env.EXAM_DB.prepare('DELETE FROM books WHERE id = ?').bind(params.id).run();
  return json({ deleted: true });
}
