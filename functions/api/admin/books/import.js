// POST /api/admin/books/import — upload an .xlsx file of books
// (বইয়ের নাম, বর্ষ, Drive লিংক) and upsert them by (title, year).
// - New book: created with the normalised direct-download Drive link.
// - Existing book (same title + same year): its Drive link (and sort order)
//   are updated — the row is not duplicated.
// Returns { added, updated, skipped, errors } — one error string per bad row.
//
// Writes are BATCHED (one SELECT to find the existing rows, then
// D1 batch() calls of 50 statements), not one SELECT + one INSERT/UPDATE
// per row. The per-row version made two sequential D1 round-trips per row;
// a large file outlasts the Function request on live D1 and the browser
// sees "Failed to fetch" with only part of the file imported (the same
// failure the recordings import hit at 173/203). Batching is a handful of
// round-trips total. A chunk that fails stops the import but the summary
// still returns (added/updated so far + an error line), and re-running
// the import is safe (upsert).
import { json, error, auth, checkOrigin, uid, nowIso } from '../../_lib/util.js';
import { parseBookXlsx } from '../../_lib/xlsx.js';

const BATCH_SIZE = 50;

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
  // One SELECT for the existing rows in the file's years, so the upsert
  // decision is made in memory instead of one SELECT per row.
  const years = [...new Set(books.map((b) => b.year))].sort((x, y) => x - y);
  const existing = new Map();
  if (years.length) {
    const placeholders = years.map(() => '?').join(',');
    const rows = await env.EXAM_DB.prepare(
      `SELECT id, title, year FROM books WHERE year IN (${placeholders})`
    ).bind(...years).all();
    for (const row of rows.results || []) {
      existing.set(`${row.year}|${row.title}`, row.id);
    }
  }
  // Build all statements first (sort_order keeps the file's order
  // 1, 2, 3 … within each year), then run them in batches.
  const stmts = [];
  const kinds = [];
  const orderByYear = {};
  for (const b of books) {
    orderByYear[b.year] = (orderByYear[b.year] || 0) + 1;
    const sortOrder = orderByYear[b.year];
    const id = existing.get(`${b.year}|${b.title}`);
    if (id) {
      stmts.push(env.EXAM_DB.prepare(
        'UPDATE books SET drive_link = ?, sort_order = ? WHERE id = ?'
      ).bind(b.drive_link, sortOrder, id));
      kinds.push('updated');
    } else {
      stmts.push(env.EXAM_DB.prepare(
        `INSERT INTO books (id, title, year, drive_link, sort_order, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(uid(), b.title, b.year, b.drive_link, sortOrder, a.user.id, nowIso()));
      kinds.push('added');
    }
  }
  // Run the batches. If a batch fails, stop and return the summary of
  // what did land (the import is idempotent — re-running it upserts the
  // rest) instead of dying with no response at all.
  for (let i = 0; i < stmts.length; i += BATCH_SIZE) {
    const chunk = stmts.slice(i, i + BATCH_SIZE);
    const chunkKinds = kinds.slice(i, i + BATCH_SIZE);
    try {
      await env.EXAM_DB.batch(chunk);
    } catch (e) {
      return json({
        added, updated, skipped: errors.length,
        errors: [...errors, `আমদানি মাঝপথে থেমে গেছে (${added + updated}টি বসেছে) — আবার আপলোড করুন, বাকিগুলো বসে যাবে।`],
      });
    }
    for (const k of chunkKinds) { if (k === 'added') added++; else updated++; }
  }
  return json({ added, updated, skipped: errors.length, errors });
}
