// PUT /api/admin/salary/quran/:id — edit a Quran assignment (admin).
// Body may carry:
//   monthly_amount — new monthly pay from NEXT month (pending); paid
//     and already-created months are never rewritten. Use the due
//     override for a single month (part-month etc.).
//   end_date (YYYY-MM-DD or null to reopen) — ending stops new dues
//     after the end month; unpaid dues after it are removed, paid
//     ones stay as history.
//   start_date — corrected start; dues are (re)materialised from it.
import { json, error, auth, checkOrigin, body, nowIso } from '../../../_lib/util.js';
import {
  validDate, validateAmount, salaryTablesReady, SALARY_MIGRATION_NOTICE,
  ensureQuranDues, publicAssignment, addMonths, currentDhakaMonth, monthOf,
} from '../../../_lib/salary.js';

export async function onRequestPut(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  if (!(await salaryTablesReady(db))) return error(SALARY_MIGRATION_NOTICE, 503);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const row = await db.prepare('SELECT * FROM quran_assignments WHERE id = ?').bind(params.id).first();
  if (!row) return error('দায়িত্বটি পাওয়া যায়নি।', 404);

  let { start_date, end_date, monthly_amount, pending_amount, pending_from_month } = row;
  if (d.start_date !== undefined) {
    if (!validDate(String(d.start_date).trim())) return error('ক্লাস শুরুর তারিখ ঠিকমতো দিন।', 400);
    start_date = String(d.start_date).trim();
  }
  if (d.end_date !== undefined) {
    if (d.end_date === null || d.end_date === '') end_date = null;
    else if (validDate(String(d.end_date).trim())) end_date = String(d.end_date).trim();
    else return error('শেষের তারিখ ঠিকমতো দিন।', 400);
    if (end_date && end_date < start_date) return error('শেষের তারিখ শুরুর তারিখের আগে হতে পারে না।', 400);
  }
  if (d.monthly_amount !== undefined) {
    const v = validateAmount(d.monthly_amount, 'মাসিক বেতন');
    if (!v.ok) return error(v.error, 400);
    // Going forward only: from next month. If the assignment has not
    // started yet, the new amount is simply the amount.
    if (monthOf(start_date) > currentDhakaMonth().month) {
      monthly_amount = v.value; pending_amount = null; pending_from_month = null;
    } else {
      pending_amount = v.value;
      pending_from_month = addMonths(currentDhakaMonth().month, 1);
    }
  }
  await db.prepare(
    `UPDATE quran_assignments SET start_date = ?, end_date = ?, monthly_amount = ?,
     pending_amount = ?, pending_from_month = ?, updated_at = ? WHERE id = ?`
  ).bind(start_date, end_date, monthly_amount, pending_amount, pending_from_month, nowIso(), row.id).run();

  if (end_date) {
    // Remove unpaid dues after the end month (paid history stays).
    await db.prepare(
      'DELETE FROM quran_monthly_dues WHERE assignment_id = ? AND month > ? AND paid_amount = 0'
    ).bind(row.id, monthOf(end_date)).run();
  }
  const fresh = await db.prepare(
    'SELECT a.*, u.name AS student_name FROM quran_assignments a LEFT JOIN users u ON u.id = a.student_id WHERE a.id = ?'
  ).bind(row.id).first();
  await ensureQuranDues(db, fresh);
  const dues = await db.prepare(
    'SELECT * FROM quran_monthly_dues WHERE assignment_id = ? ORDER BY month ASC'
  ).bind(row.id).all();
  return json({ assignment: publicAssignment(fresh, dues.results || []) });
}
