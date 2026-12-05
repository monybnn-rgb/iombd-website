// Admin recording management — edit + delete one recording.
// PUT    /api/admin/recordings/:id — update { book?, year?, class_date?,
//   youtube_link?, teacher_id?, sort_order? }. Fields not given are left
//   unchanged. teacher_id must be an existing teacher's id (or empty to
//   clear it).
// DELETE /api/admin/recordings/:id — delete the recording. (Only the link
//   row is deleted — the YouTube video itself is untouched. The recording's
//   class ratings go with it — ON DELETE CASCADE.)
import { json, error, auth, body, yearIntToText } from '../../_lib/util.js';
import { validateRecording } from '../recordings.js';

function publicRecording(r) {
  return {
    id: r.id, book: r.book, year: r.year, year_name: yearIntToText(r.year),
    class_date: r.class_date, youtube_link: r.youtube_link,
    teacher_id: r.teacher_id || null, teacher_name: r.teacher_name || null,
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
    teacher_id: d.teacher_id === undefined ? existing.teacher_id : d.teacher_id,
    sort_order: d.sort_order === undefined ? existing.sort_order : d.sort_order,
  };
  const v = validateRecording(merged);
  if (!v.ok) return error(v.error, 400);
  if (v.value.teacher_id) {
    const t = await env.EXAM_DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(v.value.teacher_id).first();
    if (!t || t.role !== 'teacher') return error('শিক্ষক পাওয়া যায়নি — শিক্ষকের Edufy আইডি ঠিক করে দিন।', 400);
  }

  await env.EXAM_DB.prepare(
    'UPDATE recordings SET book = ?, year = ?, class_date = ?, youtube_link = ?, teacher_id = ?, sort_order = ? WHERE id = ?'
  ).bind(v.value.book, v.value.year, v.value.class_date, v.value.youtube_link, v.value.teacher_id, v.value.sort_order, params.id).run();
  const row = await env.EXAM_DB.prepare(
    'SELECT r.*, u.name AS teacher_name FROM recordings r LEFT JOIN users u ON u.id = r.teacher_id WHERE r.id = ?'
  ).bind(params.id).first();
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
