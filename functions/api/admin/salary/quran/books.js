// /api/admin/salary/quran/books — Quran class book downloads (admin).
// GET list; POST { title, drive_link, sort_order? } add. Drive links
// only (normalised to direct-download) — no PDF is stored in campus.
// Shown only to কোরআন ক্লাস students (GET /api/student/quran).
import { json, error, auth, checkOrigin, body, uid, nowIso, normalizeDriveLink } from '../../../_lib/util.js';
import { getQuranBooks, salaryTablesReady, SALARY_MIGRATION_NOTICE } from '../../../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const ready = await salaryTablesReady(env.EXAM_DB);
  return json({ ready, notice: ready ? null : SALARY_MIGRATION_NOTICE, books: await getQuranBooks(env.EXAM_DB) });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  if (!(await salaryTablesReady(db))) return error(SALARY_MIGRATION_NOTICE, 503);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const title = String(d.title || '').trim();
  if (!title) return error('বইয়ের নাম লিখুন।', 400);
  if (title.length > 200) return error('বইয়ের নাম ২০০ অক্ষরের বেশি হতে পারবে না।', 400);
  const link = String(d.drive_link || '').trim();
  if (!link) return error('Google Drive-এর লিংক দিন।', 400);
  let sortOrder = d.sort_order === undefined || d.sort_order === '' ? 0 : Number(d.sort_order);
  if (!Number.isFinite(sortOrder)) sortOrder = 0;
  const id = uid();
  await db.prepare(
    `INSERT INTO quran_books (id, title, drive_link, sort_order, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(id, title, normalizeDriveLink(link), Math.trunc(sortOrder), a.user.id, nowIso()).run();
  return json({ books: await getQuranBooks(db) }, 201);
}
