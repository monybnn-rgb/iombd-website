// POST /api/admin/salary/quran/pay — pay a Quran teacher (admin only).
// Body: { teacher_id, amount, method?, note?, due_ids? }
// Allocates the taka oldest-due-first (month, then student) over the
// teacher's unpaid monthly dues — or only over due_ids when given.
// Partial payment leaves the remainder Due. Creates a memo/invoice
// (IOMBD-SAL-YYYY-NNNN) whose lines are the student-months paid, and
// emails it to the teacher (failure never blocks the payment).
import { json, error, auth, checkOrigin, body } from '../../../_lib/util.js';
import {
  validateAmount, validateMethod, allocateOldest, salaryTablesReady,
  SALARY_MIGRATION_NOTICE, quranForTeacher, createMemo,
} from '../../../_lib/salary.js';
import { sendSalaryMemoEmail, bnMonthLabel } from '../../../_lib/email.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  if (!(await salaryTablesReady(db))) return error(SALARY_MIGRATION_NOTICE, 503);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const teacherId = String(d.teacher_id || '').trim();
  if (!teacherId) return error('শিক্ষক বেছে নিন।', 400);
  const teacher = await db.prepare('SELECT * FROM users WHERE id = ?').bind(teacherId).first();
  if (!teacher || teacher.role !== 'teacher') return error('শিক্ষক পাওয়া যায়নি।', 404);
  const amt = validateAmount(d.amount, 'পরিশোধের টাকা');
  if (!amt.ok) return error(amt.error, 400);
  const meth = validateMethod(d.method);
  if (!meth.ok) return error(meth.error, 400);
  const note = typeof d.note === 'string' ? d.note.trim().slice(0, 500) : '';

  const quran = await quranForTeacher(db, teacherId);
  let dues = quran.assignments.flatMap((x) => x.dues)
    .filter((x) => x.remaining > 0)
    .sort((x, y) => x.month.localeCompare(y.month) || String(x.student_name).localeCompare(String(y.student_name)));
  if (Array.isArray(d.due_ids) && d.due_ids.length) {
    const wanted = new Set(d.due_ids.map(String));
    dues = dues.filter((x) => wanted.has(x.id));
    if (!dues.length) return error('বেছে নেওয়া মাসগুলোতে কোনো বকেয়া নেই।', 400);
  }
  const totalDue = dues.reduce((t, x) => t + x.remaining, 0);
  if (!totalDue) return error('এই শিক্ষকের কোরআন ক্লাসে কোনো বকেয়া নেই।', 400);
  if (amt.value > totalDue) {
    return error(`বকেয়া মাত্র ${totalDue} টাকা — তার বেশি পরিশোধ করা যাবে না।`, 400);
  }
  const alloc = allocateOldest(dues, amt.value);
  const byId = new Map(dues.map((x) => [x.id, x]));
  const items = alloc.map((x) => {
    const due = byId.get(x.id);
    return {
      kind: 'quran_due', ref_id: due.id, amount: x.amount, month: due.month,
      label: `${due.student_name || due.student_id} · ${bnMonthLabel(due.month)}`,
      detail: due.remaining - x.amount > 0 ? `বাকি ${due.remaining - x.amount} টাকা` : null,
    };
  });
  const dueAfter = quran.totals.due_amount - amt.value;
  const memo = await createMemo(db, {
    teacherId, kind: 'quran', items, dueAfter, paidBy: a.user.id, note, method: meth.value,
  });
  for (const x of alloc) {
    await db.prepare(
      'UPDATE quran_monthly_dues SET paid_amount = paid_amount + ? WHERE id = ?'
    ).bind(x.amount, x.id).run();
  }
  memo.teacher_name = teacher.name;
  const emailStatus = await sendSalaryMemoEmail(env, teacher, memo);
  return json({ memo, email_sent: emailStatus === 'sent', email_status: emailStatus }, 201);
}
