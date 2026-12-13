// POST /api/admin/salary/alim/pay — pay an Alim teacher (admin only).
// Body: { teacher_id, amount? , class_count?, method?, note? }
// Give EITHER amount (taka) OR class_count (pay that many oldest due
// classes in full). Allocation is oldest-class-first; a partial amount
// leaves the rest Due. Classes covered by an old period payment
// (teacher_payments) are already paid and never counted again.
// Creates a memo/invoice listing the classes paid + emails the teacher
// (failure never blocks the payment).
import { json, error, auth, checkOrigin, body } from '../../../_lib/util.js';
import {
  validateAmount, validateMethod, allocateOldest, salaryTablesReady,
  SALARY_MIGRATION_NOTICE, salaryDetail, createMemo,
} from '../../../_lib/salary.js';
import { sendSalaryMemoEmail } from '../../../_lib/email.js';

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
  const meth = validateMethod(d.method);
  if (!meth.ok) return error(meth.error, 400);
  const note = typeof d.note === 'string' ? d.note.trim().slice(0, 500) : '';

  const detail = await salaryDetail(db, teacherId, '0001-01-01', '9999-12-31');
  const dueClasses = detail.all_classes.filter((c) => c.remaining > 0);
  const totalDue = dueClasses.reduce((t, c) => t + c.remaining, 0);
  if (!totalDue) return error('এই শিক্ষকের আলেম ক্লাসে কোনো বকেয়া নেই।', 400);

  let amount;
  if (d.class_count !== undefined && d.class_count !== null && d.class_count !== '') {
    const n = Number(d.class_count);
    if (!Number.isInteger(n) || n <= 0) return error('কয়টি ক্লাসের বেতন দেবেন, সঠিক সংখ্যায় দিন।', 400);
    if (n > dueClasses.length) {
      return error(`বকেয়া ক্লাস মাত্র ${dueClasses.length}টি — তার বেশি দেওয়া যাবে না।`, 400);
    }
    amount = dueClasses.slice(0, n).reduce((t, c) => t + c.remaining, 0);
  } else {
    const v = validateAmount(d.amount, 'পরিশোধের টাকা');
    if (!v.ok) return error(v.error, 400);
    amount = v.value;
  }
  if (amount > totalDue) {
    return error(`বকেয়া মাত্র ${totalDue} টাকা — তার বেশি পরিশোধ করা যাবে না।`, 400);
  }
  const alloc = allocateOldest(dueClasses, amount);
  const byId = new Map(dueClasses.map((c) => [c.id, c]));
  const items = alloc.map((x) => {
    const c = byId.get(x.id);
    return {
      kind: 'alim_class', ref_id: c.id, amount: x.amount, month: c.class_date.slice(0, 7),
      label: `${c.book} · ${c.class_date}`,
      detail: c.remaining - x.amount > 0 ? `বাকি ${c.remaining - x.amount} টাকা` : null,
    };
  });
  const memo = await createMemo(db, {
    teacherId, kind: 'alim', items, dueAfter: totalDue - amount,
    paidBy: a.user.id, note, method: meth.value,
  });
  memo.teacher_name = teacher.name;
  const emailStatus = await sendSalaryMemoEmail(env, teacher, memo);
  return json({ memo, email_sent: emailStatus === 'sent', email_status: emailStatus }, 201);
}
