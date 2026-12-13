// GET /api/admin/salary?teacher_id=...&from=...&to=... — ONE teacher's
// salary for a date range (admin only).
// Response:
//   { teacher: { id, name, rate }, from, to,
//     classes: [{ id, book, class_date, year, paid, payment_id }],
//     unpaid_count, paid_count, total (unpaid x rate),
//     unpaid_by_month: [{ month: 'YYYY-MM', count, amount }],
//     unpaid_total: { count, amount },
//     payments: [{ id, teacher_id, teacher_name, period_start, period_end,
//                  class_count, rate, total, paid_at, paid_by, note }] }
// classes is the teacher's recordings in the range, each marked paid
// (its class_date falls inside one of their payment periods) or unpaid.
// total counts ONLY the unpaid classes — that is what "pay now" would pay.
// unpaid_by_month / unpaid_total cover ALL unpaid classes for the
// teacher, not just this range, so the office sees e.g. November: 8
// classes + December: 3 classes at once. Dates are YYYY-MM-DD; from/to
// default to the current Dhaka month when omitted.
import { json, error, auth } from '../_lib/util.js';
import { validDate, salaryDetail, currentDhakaMonth, quranForTeacher, getMemos, getRoutineForTeacher, salaryTablesReady, SALARY_MIGRATION_NOTICE } from '../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const url = new URL(request.url);
  const teacherId = (url.searchParams.get('teacher_id') || '').trim();
  if (!teacherId) return error('শিক্ষক বেছে নিন।', 400);
  const cur = currentDhakaMonth();
  const from = (url.searchParams.get('from') || cur.start).trim();
  const to = (url.searchParams.get('to') || cur.end).trim();
  if (!validDate(from) || !validDate(to)) return error('তারিখ ঠিকমতো দিন (বছর-মাস-দিন)।', 400);
  if (from > to) return error('শুরুর তারিখ শেষের তারিখের পরে হতে পারে না।', 400);
  const d = await salaryDetail(env.EXAM_DB, teacherId, from, to);
  if (!d) return error('শিক্ষক পাওয়া যায়নি।', 404);
  const ready = await salaryTablesReady(env.EXAM_DB);
  d.ready = ready;
  d.notice = ready ? null : SALARY_MIGRATION_NOTICE;
  d.quran = ready ? await quranForTeacher(env.EXAM_DB, teacherId) : null;
  d.memos = ready ? await getMemos(env.EXAM_DB, teacherId) : [];
  d.routine = ready ? await getRoutineForTeacher(env.EXAM_DB, teacherId) : [];
  return json(d);
}
