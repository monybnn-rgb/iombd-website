// POST /api/admin/salary/pay — mark a teacher's classes in a date range
// as PAID (admin only). Body:
//   { teacher_id, period_start, period_end, rate?, note? }
// Creates ONE teacher_payments record for that teacher + period, storing
// class_count (the teacher's recordings in the range that are NOT already
// covered by a payment), the rate used, and total = count x rate. The rate
// defaults to the teacher's stored per_class_rate; a rate given here is
// used ONLY for this payment — it does not change the teacher's stored
// rate (that is set in the users tab). A later rate change never rewrites
// this payment: the record keeps the rate and total from payment time.
// After the payment is recorded, the teacher gets a Bengali email about it
// automatically (Resend, from noreply@iombd.com) — but a failed send
// NEVER fails the payment: the payment stays recorded and the response
// says email_sent=false. No email set for the teacher -> sending is
// skipped (email_status 'no-email').
// Rejected (400): unknown teacher, bad dates, start after end, a period
// that OVERLAPS an existing payment for this teacher (a class can never
// be paid twice), or a period with no (unpaid) classes for this teacher.
// Response: 201 { payment: {...}, email_sent: true/false,
//   email_status: 'sent' | 'failed' | 'no-email' }.
import { json, error, auth, checkOrigin, body } from '../../_lib/util.js';
import { validDate, periodsOverlap, coveringPayment, validateRate, teacherRate, getPayments, publicPayment, insertPayment, getMemoItems } from '../../_lib/salary.js';
import { sendEmail, buildSalaryPaymentEmail } from '../../_lib/email.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const teacherId = typeof d.teacher_id === 'string' ? d.teacher_id.trim() : '';
  if (!teacherId) return error('শিক্ষক বেছে নিন।', 400);
  const periodStart = typeof d.period_start === 'string' ? d.period_start.trim() : '';
  const periodEnd = typeof d.period_end === 'string' ? d.period_end.trim() : '';
  if (!validDate(periodStart) || !validDate(periodEnd)) return error('তারিখ ঠিকমতো দিন (বছর-মাস-দিন)।', 400);
  if (periodStart > periodEnd) return error('শুরুর তারিখ শেষের তারিখের পরে হতে পারে না।', 400);
  const user = await env.EXAM_DB.prepare('SELECT * FROM users WHERE id = ?').bind(teacherId).first();
  if (!user || user.role !== 'teacher') return error('শিক্ষক পাওয়া যায়নি।', 404);
  // Rate: the one given for this payment, or the teacher's stored rate.
  let rate = teacherRate(user);
  if (d.rate !== undefined && d.rate !== null && d.rate !== '') {
    const v = validateRate(d.rate);
    if (!v.ok) return error(v.error, 400);
    rate = v.value;
  }
  const note = typeof d.note === 'string' ? d.note.trim().slice(0, 500) : '';
  // Overlap: a class can never be paid twice — a period that touches any
  // existing payment for this teacher is refused outright.
  const payments = await getPayments(env.EXAM_DB, teacherId);
  const clash = payments.find((p) => periodsOverlap(periodStart, periodEnd, p.period_start, p.period_end));
  if (clash) {
    return error(`এই সময়ের একটি অংশ আগেই পরিশোধ করা হয়েছে (${clash.period_start} থেকে ${clash.period_end} — ${clash.class_count}টি ক্লাস, ${clash.total} টাকা)।`, 400);
  }
  // Count the teacher's recordings in the range that are not already
  // covered by a payment (with no overlap there can be none, but count
  // only the unpaid ones regardless — never pay for a class twice).
  const recs = await env.EXAM_DB.prepare(
    `SELECT id, class_date FROM recordings
     WHERE teacher_id = ? AND class_date >= ? AND class_date <= ? ORDER BY class_date ASC`
  ).bind(teacherId, periodStart, periodEnd).all();
  const memoItems = await getMemoItems(env.EXAM_DB, teacherId);
  const allocated = new Set(memoItems.filter((i) => i.kind === 'alim_class').map((i) => i.ref_id));
  if ((recs.results || []).some((r) => allocated.has(r.id))) {
    return error('এই সময়ের কিছু ক্লাসের টাকা memo দিয়ে আগেই দেওয়া হয়েছে — বাকিটা বেতন পরিচালনা থেকে ক্লাস/টাকা অনুযায়ী পরিশোধ করুন।', 400);
  }
  const unpaid = (recs.results || []).filter((r) => !coveringPayment(payments, r.class_date));
  if (!unpaid.length) return error('এই সময়ে এই শিক্ষকের কোনো বকেয়া ক্লাস নেই — পরিশোধ করার মতো কিছু নেই।', 400);
  const row = await insertPayment(env.EXAM_DB, {
    teacherId, periodStart, periodEnd, classCount: unpaid.length, rate,
    paidBy: a.user.id, note,
  });
  // The payment is recorded — now tell the teacher by email. A failed
  // send must never undo or fail the payment: it is only reported.
  let emailSent = false;
  let emailStatus = 'no-email';
  const teacherEmail = String(user.email || '').trim();
  if (teacherEmail) {
    emailStatus = 'failed';
    try {
      const mail = buildSalaryPaymentEmail({
        teacherName: user.name, periodStart, periodEnd,
        classCount: unpaid.length, total: row.total,
      });
      const sent = await sendEmail({ to: teacherEmail, toName: user.name, subject: mail.subject, text: mail.text, env });
      emailSent = !!sent.ok;
      emailStatus = sent.ok ? 'sent' : 'failed';
    } catch {
      emailSent = false;
      emailStatus = 'failed';
    }
  }
  return json({ payment: publicPayment(row, user.name), email_sent: emailSent, email_status: emailStatus }, 201);
}
