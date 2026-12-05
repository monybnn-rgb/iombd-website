// POST /api/admin/recordings/import — upload an .xlsx file of recordings
// (কিতাব, বর্ষ, তারিখ, YouTube লিংক) and upsert them by
// (book, year, class_date).
// - New recording: created with the YouTube link as-is.
// - Existing recording (same book + same year + same date): its YouTube
//   link (and sort order) are updated — the row is not duplicated.
// Returns { added, updated, skipped, errors } — one error string per bad row.
//
// Writes are BATCHED (one SELECT to find the existing rows, then
// D1 batch() calls of 50 statements), not one SELECT + one INSERT/UPDATE
// per row. The per-row version made ~406 sequential D1 round-trips for a
// 203-row file; on live D1 that outlasted the Function request and the
// browser saw "Failed to fetch" with only part of the file imported
// (173/203 — it died mid-file). Batching is ~6 round-trips total, so a
// 203-row import finishes in well under a second. A chunk that fails
// stops the import but the summary still returns (added/updated so far +
// an error line), and re-running the import is safe (upsert).
import { json, error, auth, checkOrigin, uid, nowIso } from '../../_lib/util.js';
import { parseRecordingXlsx } from '../../_lib/xlsx.js';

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
  const { recordings, errors } = await parseRecordingXlsx(await file.arrayBuffer());
  let added = 0, updated = 0;
  // One SELECT for the existing rows in the file's years, so the upsert
  // decision is made in memory instead of one SELECT per row.
  const years = [...new Set(recordings.map((r) => r.year))].sort((x, y) => x - y);
  const existing = new Map();
  if (years.length) {
    const placeholders = years.map(() => '?').join(',');
    const rows = await env.EXAM_DB.prepare(
      `SELECT id, book, year, class_date FROM recordings WHERE year IN (${placeholders})`
    ).bind(...years).all();
    for (const row of rows.results || []) {
      existing.set(`${row.year}|${row.book}|${row.class_date}`, row.id);
    }
  }
  // Build all statements first (sort_order keeps the file's order
  // 1, 2, 3 … within each book+year), then run them in batches.
  const stmts = [];
  const kinds = [];
  const orderByKey = {};
  for (const r of recordings) {
    const key = `${r.year}|${r.book}`;
    orderByKey[key] = (orderByKey[key] || 0) + 1;
    const sortOrder = orderByKey[key];
    const id = existing.get(`${r.year}|${r.book}|${r.class_date}`);
    if (id) {
      stmts.push(env.EXAM_DB.prepare(
        'UPDATE recordings SET youtube_link = ?, sort_order = ? WHERE id = ?'
      ).bind(r.youtube_link, sortOrder, id));
      kinds.push('updated');
    } else {
      stmts.push(env.EXAM_DB.prepare(
        `INSERT INTO recordings (id, book, year, class_date, youtube_link, sort_order, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(uid(), r.book, r.year, r.class_date, r.youtube_link, sortOrder, a.user.id, nowIso()));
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
