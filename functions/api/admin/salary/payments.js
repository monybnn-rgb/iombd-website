// GET /api/admin/salary/payments?teacher_id=... — paid history (admin
// only). With ?teacher_id=...: that teacher's payments, newest period
// first. Without it: every teacher's payments, newest period first, with
// the teacher's name on each row. A payment is the record of what was
// paid before: period, classes, rate, total, paid date.
// Response: { payments: [{ id, teacher_id, teacher_name, period_start,
//   period_end, class_count, rate, total, paid_at, paid_by, note }] }
import { json, auth } from '../../_lib/util.js';
import { getPayments, getAllPayments, publicPayment } from '../../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const teacherId = (new URL(request.url).searchParams.get('teacher_id') || '').trim();
  if (teacherId) {
    const user = await env.EXAM_DB.prepare('SELECT id, name FROM users WHERE id = ?').bind(teacherId).first();
    const payments = await getPayments(env.EXAM_DB, teacherId);
    return json({ payments: payments.map((p) => publicPayment(p, user ? user.name : null)) });
  }
  const payments = await getAllPayments(env.EXAM_DB);
  return json({ payments: payments.map((p) => publicPayment(p, p.teacher_name)) });
}
