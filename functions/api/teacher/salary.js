// GET /api/teacher/salary?from=...&to=... — MY salary (teacher only).
// A teacher sees ONLY their own salary — never another teacher's.
// Response:
//   { teacher: { id, name, rate },
//     current_month: { month: 'YYYY-MM', class_count, unpaid_count,
//       paid_count, total, paid, payment } — the RUNNING month, unpaid
//       only. paid is true when every class this month is already paid;
//       payment is that month's payment record then (null otherwise).
//     range: { from, to, classes: [{ id, book, class_date, year, paid,
//       payment_id }], unpaid_count, paid_count, total, paid } — the
//       requested period (defaults to the current Dhaka month).
//     unpaid_by_month: [{ month: 'YYYY-MM', count, amount }] — every
//       unpaid month, oldest first, so two unpaid months show together.
//     unpaid_total: { count, amount } — everything still owed, all months.
//     payments: [{ id, teacher_id, teacher_name, period_start, period_end,
//       class_count, rate, total, paid_at, paid_by, note }] — the paid
//       history (the report of what was paid before), newest first. Paid
//       months do NOT appear in the unpaid views — only here. }
// Dates are YYYY-MM-DD. from/to default to the current Dhaka month.
import { json, error, auth } from '../_lib/util.js';
import { validDate, salaryDetail, currentDhakaMonth, quranForTeacher, getMemos, getRoutineForTeacher, salaryTablesReady, SALARY_MIGRATION_NOTICE } from '../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const url = new URL(request.url);
  const cur = currentDhakaMonth();
  const from = (url.searchParams.get('from') || cur.start).trim();
  const to = (url.searchParams.get('to') || cur.end).trim();
  if (!validDate(from) || !validDate(to)) return error('তারিখ ঠিকমতো দিন (বছর-মাস-দিন)।', 400);
  if (from > to) return error('শুরুর তারিখ শেষের তারিখের পরে হতে পারে না।', 400);
  const me = a.user.id;
  const range = await salaryDetail(env.EXAM_DB, me, from, to);
  if (!range) return error('শিক্ষক পাওয়া যায়নি।', 404);
  // The running month: if the requested range IS the current month, reuse
  // it; otherwise compute it separately.
  const curDetail = (from === cur.start && to === cur.end)
    ? range
    : await salaryDetail(env.EXAM_DB, me, cur.start, cur.end);
  const curClasses = curDetail.classes;
  const curUnpaid = curDetail.unpaid_count;
  const curPaid = curClasses.length > 0 && curUnpaid === 0;
  const curPayment = curPaid
    ? (curDetail.payments.find((p) => p.period_start <= cur.start && cur.end <= p.period_end) || null)
    : null;
  const ready = await salaryTablesReady(env.EXAM_DB);
  const quran = ready ? await quranForTeacher(env.EXAM_DB, me) : null;
  const memos = ready ? await getMemos(env.EXAM_DB, me) : [];
  const routine = ready ? await getRoutineForTeacher(env.EXAM_DB, me) : [];
  return json({
    ready, notice: ready ? null : SALARY_MIGRATION_NOTICE,
    quran, memos, routine, alim: range.alim,
    profile: {
      this_month_payable: (quran ? quran.totals.this_month_amount : 0) + curDetail.total + (curPaid ? (curPayment ? curPayment.total : 0) : 0),
      total_due: range.unpaid_total.amount + (quran ? quran.totals.due_amount : 0),
      quran_due: quran ? quran.totals.due_amount : 0,
      alim_due: range.unpaid_total.amount,
    },
    teacher: range.teacher,
    current_month: {
      month: cur.month, class_count: curClasses.length,
      unpaid_count: curUnpaid, paid_count: curDetail.paid_count,
      total: curDetail.total, paid: curPaid, payment: curPayment,
    },
    range: {
      from, to, classes: range.classes,
      unpaid_count: range.unpaid_count, paid_count: range.paid_count,
      total: range.total, paid: range.classes.length > 0 && range.unpaid_count === 0,
    },
    unpaid_by_month: range.unpaid_by_month,
    unpaid_total: range.unpaid_total,
    payments: range.payments,
  });
}
