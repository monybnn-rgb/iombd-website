// Admin recording management — edit + delete one recording.
// PUT    /api/admin/recordings/:id — update { book?, year?, class_date?,
//   youtube_link?, sort_order? }. Fields not given are left unchanged.
// DELETE /api/admin/recordings/:id — delete the recording. (Only the link
//   row is deleted — the YouTube video itself is untouched.)
import { json, error, auth, body, yearIntToText } from '../../_lib/util.js';
import { validateRecording } from '../recordings.js';

function publicRecording(r) {
  return {
    id: r.id, book: r.book, year: r.year, year_name: yearIntToText(r.year),
    class_date: r.class_date, youtube_link: r.youtube_link,
    sort_order: r.sort_order, created_at: r.created_at,
  };
}

export async function onRequestPut(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const existing = await env.EXAM_DB.prepare('SELECT * FROM recordings WHERE id = ?').bind(params.id).first();
  if (!existing) return error('রেকর্ড পাওয়া যায়নি।', 404);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);

  const merged = {
    book: d.book === undefined ? existing.book : d.book,
    year: d.year === undefined ? existing.year : d.year,
    class_date: d.class_date === undefined ? existing.class_date : d.class_date,
    youtube_link: d.youtube_link === undefined ? existing.youtube_link : d.youtube_link,
    sort_order: d.sort_order === undefined ? existing.sort_order : d.sort_order,
  };
  const v = validateRecording(merged);
  if (!v.ok) return error(v.error, 400);

  await env.EXAM_DB.prepare(
    'UPDATE recordings SET book = ?, year = ?, class_date = ?, youtube_link = ?, sort_order = ? WHERE id = ?'
  ).bind(v.value.book, v.value.year, v.value.class_date, v.value.youtube_link, v.value.sort_order, params.id).run();
  const row = await env.EXAM_DB.prepare('SELECT * FROM recordings WHERE id = ?').bind(params.id).first();
  return json({ recording: publicRecording(row) });
}

export async function onRequestDelete(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const existing = await env.EXAM_DB.prepare('SELECT id FROM recordings WHERE id = ?').bind(params.id).first();
  if (!existing) return error('রেকর্ড পাওয়া যায়নি।', 404);
  await env.EXAM_DB.prepare('DELETE FROM recordings WHERE id = ?').bind(params.id).run();
  return json({ deleted: true });
}
