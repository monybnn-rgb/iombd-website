// IOMBD Exam App — teacher salary helpers (shared by the admin + teacher
// salary endpoints). All dates are plain YYYY-MM-DD strings (the class
// date of a recording, the start/end of a payment period) — compare them
// as strings, never as timestamps: 'YYYY-MM-DD' sorts lexicographically.
//
// Salary rule (Nazrin, 2026-12-06): a teacher is paid per class, counted
// from the class recordings. Pay = (number of recordings where that
// teacher is recorded as the teacher) x (that teacher's per_class_rate).
// A recording is "paid" for a teacher when its class_date falls inside one
// of that teacher's payment periods; it is "unpaid" when it falls in NO
// payment period for that teacher. There is no paid flag on recordings —
// the payment periods decide it. A payment stores class_count, rate and
// total AT THE TIME of payment, so a later rate change never rewrites an
// old payment. Recordings with no teacher (teacher_id NULL) count for
// nobody.
import { uid, nowIso } from './util.js';

// Strict YYYY-MM-DD: the regex alone would accept 2026-02-30, so the
// round-trip through Date must give the same string back.
export function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// 'YYYY-MM' of a YYYY-MM-DD date (the month a class / payment belongs to).
export function monthOf(dateStr) {
  return String(dateStr || '').slice(0, 7);
}

// Do two closed date ranges overlap? (YYYY-MM-DD strings compare
// lexicographically, so plain string comparison is exact.)
export function periodsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart <= bEnd && aEnd >= bStart;
}

// The payment covering a class date, or null (the class is unpaid).
export function coveringPayment(payments, classDate) {
  return (payments || []).find((p) => p.period_start <= classDate && classDate <= p.period_end) || null;
}

// Validate a per-class rate (BDT): a whole number, 0 or more. 0 means the
// teacher is unpaid/volunteer for now — it is a valid rate, not an error.
export function validateRate(d) {
  const n = Number(d);
  if (d === undefined || d === null || d === '' || !Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
    return { ok: false, error: 'প্রতি ক্লাসের বেতন সঠিক টাকার অংকে দিন (যেমন: ২০০)।' };
  }
  return { ok: true, value: n };
}

// The teacher's stored rate (users.per_class_rate), defaulting to 200
// when the column is NULL (accounts created before the rate existed).
export function teacherRate(user) {
  const n = Number(user && user.per_class_rate);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 200;
}

// One payment row as the API returns it.
export function publicPayment(p, teacherName) {
  return {
    id: p.id, teacher_id: p.teacher_id,
    teacher_name: teacherName || p.teacher_name || null,
    period_start: p.period_start, period_end: p.period_end,
    class_count: p.class_count, rate: p.rate, total: p.total,
    paid_at: p.paid_at, paid_by: p.paid_by || null, note: p.note || null,
  };
}

// All payment periods for one teacher, newest period first.
export async function getPayments(db, teacherId) {
  const rows = await db.prepare(
    'SELECT * FROM teacher_payments WHERE teacher_id = ? ORDER BY period_start DESC'
  ).bind(teacherId).all();
  return rows.results || [];
}

// All payment periods for every teacher, newest period first, with the
// teacher's name (for the admin's paid-history list).
export async function getAllPayments(db) {
  const rows = await db.prepare(
    `SELECT p.*, u.name AS teacher_name FROM teacher_payments p
     LEFT JOIN users u ON u.id = p.teacher_id ORDER BY p.period_start DESC`
  ).all();
  return rows.results || [];
}

// The full salary picture for one teacher in one date range.
// Returns null when the teacher does not exist (or is not a teacher).
//   { teacher: { id, name, rate }, from, to,
//     classes: [{ id, book, class_date, year, paid, payment_id }],
//     unpaid_count, paid_count, total (unpaid x rate),
//     unpaid_by_month: [{ month: 'YYYY-MM', count, amount }] — ALL unpaid
//       classes for this teacher, not just the range, oldest month first.
//     unpaid_total: { count, amount },
//     payments: [publicPayment...] (this teacher's, newest first) }
// paid_count counts the classes in the range already covered by a payment.
// unpaid_by_month is what the "বকেয়া" (still owed) summary shows: if two
// months are unpaid, both appear here with their own counts and amounts.
export async function salaryDetail(db, teacherId, from, to) {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(teacherId).first();
  if (!user || user.role !== 'teacher') return null;
  const rate = teacherRate(user);
  const payments = await getPayments(db, teacherId);
  const inRange = await db.prepare(
    `SELECT id, book, class_date, year FROM recordings
     WHERE teacher_id = ? AND class_date >= ? AND class_date <= ? ORDER BY class_date ASC`
  ).bind(teacherId, from, to).all();
  const classes = (inRange.results || []).map((r) => {
    const p = coveringPayment(payments, r.class_date);
    return { id: r.id, book: r.book, class_date: r.class_date, year: r.year, paid: !!p, payment_id: p ? p.id : null };
  });
  const unpaidInRange = classes.filter((c) => !c.paid);
  // All unpaid classes (every period, not just the range) for the summary.
  const allRecs = await db.prepare(
    'SELECT id, book, class_date, year FROM recordings WHERE teacher_id = ? ORDER BY class_date ASC'
  ).bind(teacherId).all();
  const byMonth = new Map();
  for (const r of (allRecs.results || [])) {
    if (coveringPayment(payments, r.class_date)) continue;
    const m = monthOf(r.class_date);
    byMonth.set(m, (byMonth.get(m) || 0) + 1);
  }
  const unpaidByMonth = [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, count]) => ({ month, count, amount: count * rate }));
  const unpaidTotal = unpaidByMonth.reduce((t, m) => ({ count: t.count + m.count, amount: t.amount + m.amount }), { count: 0, amount: 0 });
  return {
    teacher: { id: user.id, name: user.name, rate },
    from, to, classes,
    unpaid_count: unpaidInRange.length,
    paid_count: classes.length - unpaidInRange.length,
    total: unpaidInRange.length * rate,
    unpaid_by_month: unpaidByMonth,
    unpaid_total: unpaidTotal,
    payments: payments.map((p) => publicPayment(p, user.name)),
  };
}

// The current month in Dhaka (Asia/Dhaka) as { month: 'YYYY-MM', start:
// 'YYYY-MM-01', end: 'YYYY-MM-DD' }. The class dates are Dhaka dates, so
// the "running month" must be the Dhaka month, not the server's UTC month.
export function currentDhakaMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const g = (t) => parts.find((x) => x.type === t).value;
  const y = Number(g('year')), m = Number(g('month'));
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { month: `${y}-${mm}`, start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

// Create a payment record for one teacher + one period. The caller must
// already have checked the overlap and counted the unpaid classes.
// Stores the rate and total AT THE TIME of payment.
export async function insertPayment(db, { teacherId, periodStart, periodEnd, classCount, rate, paidBy, note }) {
  const id = uid();
  const total = classCount * rate;
  await db.prepare(
    `INSERT INTO teacher_payments (id, teacher_id, period_start, period_end, class_count, rate, total, paid_at, paid_by, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, teacherId, periodStart, periodEnd, classCount, rate, total, nowIso(), paidBy || null, note || null).run();
  const row = await db.prepare('SELECT * FROM teacher_payments WHERE id = ?').bind(id).first();
  return row;
}
