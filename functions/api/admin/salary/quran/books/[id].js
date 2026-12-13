// PUT/DELETE /api/admin/salary/quran/books/:id — edit/remove a Quran
// class book link (admin only).
import { json, error, auth, checkOrigin, body, normalizeDriveLink } from '../../../../_lib/util.js';
import { getQuranBooks, salaryTablesReady, SALARY_MIGRATION_NOTICE } from '../../../../_lib/salary.js';

export async function onRequestPut(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  if (!(await salaryTablesReady(db))) return error(SALARY_MIGRATION_NOTICE, 503);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const row = await db.prepare('SELECT * FROM quran_books WHERE id = ?').bind(params.id).first();
  if (!row) return error('বইটি পাওয়া যায়নি।', 404);
  const title = d.title !== undefined ? String(d.title).trim() : row.title;
  if (!title || title.length > 200) return error('বইয়ের নাম ঠিকমতো লিখুন।', 400);
  const link = d.drive_link !== undefined ? String(d.drive_link).trim() : row.drive_link;
  if (!link) return error('Google Drive-এর লিংক দিন।', 400);
  let sortOrder = d.sort_order === undefined ? row.sort_order : Number(d.sort_order);
  if (!Number.isFinite(sortOrder)) sortOrder = 0;
  await db.prepare(
    'UPDATE quran_books SET title = ?, drive_link = ?, sort_order = ? WHERE id = ?'
  ).bind(title, normalizeDriveLink(link), Math.trunc(sortOrder), params.id).run();
  return json({ books: await getQuranBooks(db) });
}

export async function onRequestDelete(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  if (!(await salaryTablesReady(db))) return error(SALARY_MIGRATION_NOTICE, 503);
  await db.prepare('DELETE FROM quran_books WHERE id = ?').bind(params.id).run();
  return json({ books: await getQuranBooks(db) });
}
