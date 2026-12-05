// POST /api/admin/recordings/import — upload an .xlsx file of recordings
// (কিতাব, বর্ষ, তারিখ, YouTube লিংক) and upsert them by
// (book, year, class_date).
// - New recording: created with the YouTube link as-is.
// - Existing recording (same book + same year + same date): its YouTube
//   link (and sort order) are updated — the row is not duplicated.
// Returns { added, updated, skipped, errors } — one error string per bad row.
import { json, error, auth, checkOrigin, uid, nowIso } from '../../_lib/util.js';
import { parseRecordingXlsx } from '../../_lib/xlsx.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  let form;
  try {
    form = await request.formData();
  } catch {
    return error('ফাইল পাঠানো যায়নি।', 400);
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') return error('Excel (.xlsx) ফাইল দিন।', 400);
  if (!/\.xlsx$/i.test(file.name || '')) return error('শুধু .xlsx ফাইল দেওয়া যাবে।', 400);
  if (file.size > 5 * 1024 * 1024) return error('ফাইল ৫ MB-এর বেশি হতে পারবে না।', 400);
  const { recordings, errors } = await parseRecordingXlsx(await file.arrayBuffer());
  let added = 0, updated = 0;
  // sort_order keeps the file's order (1, 2, 3 …) within each book+year.
  const orderByKey = {};
  for (const r of recordings) {
    const key = `${r.year}|${r.book}`;
    orderByKey[key] = (orderByKey[key] || 0) + 1;
    const sortOrder = orderByKey[key];
    const existing = await env.EXAM_DB.prepare(
      'SELECT id FROM recordings WHERE book = ? AND year = ? AND class_date = ?'
    ).bind(r.book, r.year, r.class_date).first();
    if (existing) {
      await env.EXAM_DB.prepare(
        'UPDATE recordings SET youtube_link = ?, sort_order = ? WHERE id = ?'
      ).bind(r.youtube_link, sortOrder, existing.id).run();
      updated++;
    } else {
      await env.EXAM_DB.prepare(
        `INSERT INTO recordings (id, book, year, class_date, youtube_link, sort_order, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(uid(), r.book, r.year, r.class_date, r.youtube_link, sortOrder, a.user.id, nowIso()).run();
      added++;
    }
  }
  return json({ added, updated, skipped: errors.length, errors });
}
