// PUT /api/admin/salary/quran/due — override ONE month's amount
// (admin only), e.g. a part-month. Body: { due_id, amount }.
// The amount may not go below what is already paid for that month.
import { json, error, auth, checkOrigin, body } from '../../../_lib/util.js';
import { salaryTablesReady, SALARY_MIGRATION_NOTICE, publicDue } from '../../../_lib/salary.js';

export async function onRequestPut(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  if (!(await salaryTablesReady(db))) return error(SALARY_MIGRATION_NOTICE, 503);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const dueId = String(d.due_id || '').trim();
  const amount = Number(d.amount);
  if (!dueId) return error('মাস বেছে নিন।', 400);
  if (!Number.isInteger(amount) || amount < 0) return error('টাকার পরিমাণ সঠিক অংকে দিন।', 400);
  const due = await db.prepare('SELECT * FROM quran_monthly_dues WHERE id = ?').bind(dueId).first();
  if (!due) return error('এই মাসের হিসাব পাওয়া যায়নি।', 404);
  if (amount < Number(due.paid_amount || 0)) {
    return error(`এই মাসে ইতিমধ্যে ${due.paid_amount} টাকা পরিশোধ হয়েছে — তার কম করা যাবে না।`, 400);
  }
  await db.prepare('UPDATE quran_monthly_dues SET amount = ? WHERE id = ?').bind(amount, dueId).run();
  const fresh = await db.prepare(
    `SELECT d.*, u.name AS student_name FROM quran_monthly_dues d
     LEFT JOIN users u ON u.id = d.student_id WHERE d.id = ?`).bind(dueId).first();
  return json({ due: publicDue(fresh) });
}
