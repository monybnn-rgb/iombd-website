// POST /api/admin/books/import — upload an .xlsx file of books
// (বইয়ের নাম, বর্ষ, Drive লিংক) and upsert them by (title, year).
// - New book: created with the normalised direct-download Drive link.
// - Existing book (same title + same year): its Drive link (and sort order)
//   are updated — the row is not duplicated.
// Returns { added, updated, skipped, errors } — one error string per bad row.
import { json, error, auth, checkOrigin, uid, nowIso } from '../../_lib/util.js';
import { parseBookXlsx } from '../../_lib/xlsx.js';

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
  const { books, errors } = await parseBookXlsx(await file.arrayBuffer());
  let added = 0, updated = 0;
  // sort_order keeps the file's order (1, 2, 3 …) within each year.
  const orderByYear = {};
  for (const b of books) {
    orderByYear[b.year] = (orderByYear[b.year] || 0) + 1;
    const sortOrder = orderByYear[b.year];
    const existing = await env.EXAM_DB.prepare(
      'SELECT id FROM books WHERE title = ? AND year = ?'
    ).bind(b.title, b.year).first();
    if (existing) {
      await env.EXAM_DB.prepare(
        'UPDATE books SET drive_link = ?, sort_order = ? WHERE id = ?'
      ).bind(b.drive_link, sortOrder, existing.id).run();
      updated++;
    } else {
      await env.EXAM_DB.prepare(
        `INSERT INTO books (id, title, year, drive_link, sort_order, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(uid(), b.title, b.year, b.drive_link, sortOrder, a.user.id, nowIso()).run();
      added++;
    }
  }
  return json({ added, updated, skipped: errors.length, errors });
}
