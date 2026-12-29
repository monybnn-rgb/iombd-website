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

// ---- salary module (2026-12-13): Quran monthly + Alim partial + memos ----
// New tables (see campus/schema.sql): quran_assignments,
// quran_monthly_dues, salary_memos, salary_memo_items. A memo item is
// also the allocation record: kind 'alim_class' (ref_id = recording id)
// or 'quran_due' (ref_id = due id), amount = taka allocated by that
// payment. Old period payments (teacher_payments) still fully cover the
// classes in their period and are never double-counted: allocations are
// only ever made on classes NOT covered by a period payment.
// Every read of the new tables is guarded: before the live migration the
// tables may not exist, and the salary tab must show a notice instead of
// crashing (salaryTablesReady / safe queries returning empty).

export function validMonth(s) {
  return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
// Inclusive list of 'YYYY-MM' from startMonth to endMonth (capped).
export function monthList(startMonth, endMonth, cap = 240) {
  const out = [];
  let cur = startMonth;
  while (cur <= endMonth && out.length < cap) { out.push(cur); cur = addMonths(cur, 1); }
  return out;
}
// Months a Quran assignment owes for: start month .. min(end month,
// throughMonth). A mid-month start still owes the start month (the
// office overrides that month's amount for part-month cases).
export function quranMonths(startDate, endDate, throughMonth) {
  const startMonth = monthOf(startDate);
  let last = throughMonth;
  if (endDate && monthOf(endDate) < last) last = monthOf(endDate);
  if (last < startMonth) return [];
  return monthList(startMonth, last);
}
export function dueStatus(amount, paidAmount) {
  if (paidAmount >= amount) return 'paid';
  if (paidAmount > 0) return 'partial';
  return 'due';
}
// Validate a positive whole-taka amount (Quran monthly / payment amount).
export function validateAmount(d, label = 'টাকার পরিমাণ') {
  const n = Number(d);
  if (d === undefined || d === null || d === '' || !Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
    return { ok: false, error: `${label} সঠিক টাকার অংকে দিন (যেমন: ১০০০)।` };
  }
  return { ok: true, value: n };
}
// Allocate `amount` taka oldest-first over items [{id, remaining}].
// Returns [{id, amount}] — the last item may be partial. Pure.
export function allocateOldest(items, amount) {
  const out = [];
  let left = amount;
  for (const it of items) {
    if (left <= 0) break;
    if (!it.remaining || it.remaining <= 0) continue;
    const take = Math.min(it.remaining, left);
    out.push({ id: it.id, amount: take });
    left -= take;
  }
  return out;
}

export async function salaryTablesReady(db) {
  try {
    await db.prepare('SELECT id FROM quran_assignments LIMIT 1').all();
    await db.prepare('SELECT id FROM salary_memos LIMIT 1').all();
    return true;
  } catch { return false; }
}
export const SALARY_MIGRATION_NOTICE = 'বেতন পরিচালনার নতুন হিসাব এখনো চালু হয়নি — অফিসকে জানান (ডাটাবেজ আপডেট বাকি)।';

// Memo items for one teacher (allocations). Empty before migration.
export async function getMemoItems(db, teacherId) {
  try {
    const rows = await db.prepare(
      'SELECT * FROM salary_memo_items WHERE teacher_id = ? ORDER BY created_at ASC'
    ).bind(teacherId).all();
    return rows.results || [];
  } catch { return []; }
}

// Compute per-class pay state. recordings sorted oldest first.
// A class covered by an old period payment is fully paid (paid_amount =
// that payment's rate); otherwise paid_amount = memo allocations and
// remaining = max(rate - paid_amount, 0) at the CURRENT rate.
export function computeClasses(recordings, payments, memoItems, rate) {
  const alloc = new Map();
  for (const it of memoItems || []) {
    if (it.kind !== 'alim_class') continue;
    alloc.set(it.ref_id, (alloc.get(it.ref_id) || 0) + Number(it.amount || 0));
  }
  return (recordings || []).map((r) => {
    const p = coveringPayment(payments, r.class_date);
    if (p) {
      return { id: r.id, book: r.book, class_date: r.class_date, year: r.year,
        paid: true, status: 'paid', payment_id: p.id,
        paid_amount: p.rate, remaining: 0, rate: p.rate };
    }
    const paidAmount = alloc.get(r.id) || 0;
    const remaining = Math.max(rate - paidAmount, 0);
    const status = remaining === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'due';
    return { id: r.id, book: r.book, class_date: r.class_date, year: r.year,
      paid: status === 'paid', status, payment_id: null,
      paid_amount: paidAmount, remaining, rate };
  });
}
export function alimTotals(classes, payments, memoItems) {
  const memoPaid = (memoItems || []).filter((i) => i.kind === 'alim_class')
    .reduce((t, i) => t + Number(i.amount || 0), 0);
  const periodPaid = (payments || []).reduce((t, p) => t + Number(p.total || 0), 0);
  return {
    total_classes: classes.length,
    paid_classes: classes.filter((c) => c.status === 'paid').length,
    partial_classes: classes.filter((c) => c.status === 'partial').length,
    due_classes: classes.filter((c) => c.remaining > 0).length,
    payable_amount: classes.reduce((t, c) => t + c.remaining, 0),
    paid_amount: periodPaid + memoPaid,
    due_amount: classes.reduce((t, c) => t + c.remaining, 0),
  };
}

// The full Alim salary picture for one teacher in one date range, plus
// all-time totals. Returns null when the teacher does not exist.
// Back-compat fields (unpaid_count/total/unpaid_by_month/unpaid_total/
// payments) keep their old meaning, now partial-aware: unpaid = not
// fully paid, amounts = remaining taka.
export async function salaryDetail(db, teacherId, from, to) {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(teacherId).first();
  if (!user || user.role !== 'teacher') return null;
  const rate = teacherRate(user);
  const payments = await getPayments(db, teacherId);
  const memoItems = await getMemoItems(db, teacherId);
  const allRecs = await db.prepare(
    'SELECT id, book, class_date, year FROM recordings WHERE teacher_id = ? ORDER BY class_date ASC, id ASC'
  ).bind(teacherId).all();
  const allClasses = computeClasses(allRecs.results || [], payments, memoItems, rate);
  const classes = allClasses.filter((c) => c.class_date >= from && c.class_date <= to);
  const dueInRange = classes.filter((c) => c.remaining > 0);
  const byMonth = new Map();
  for (const c of allClasses) {
    if (c.remaining <= 0) continue;
    const m = monthOf(c.class_date);
    const cur = byMonth.get(m) || { month: m, count: 0, amount: 0 };
    cur.count += 1; cur.amount += c.remaining;
    byMonth.set(m, cur);
  }
  const unpaidByMonth = [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
  const unpaidTotal = unpaidByMonth.reduce(
    (t, m) => ({ count: t.count + m.count, amount: t.amount + m.amount }), { count: 0, amount: 0 });
  return {
    teacher: { id: user.id, name: user.name, rate },
    from, to, classes,
    unpaid_count: dueInRange.length,
    paid_count: classes.length - dueInRange.length,
    total: dueInRange.reduce((t, c) => t + c.remaining, 0),
    unpaid_by_month: unpaidByMonth,
    unpaid_total: unpaidTotal,
    alim: alimTotals(allClasses, payments, memoItems),
    all_classes: allClasses,
    payments: payments.map((p) => publicPayment(p, user.name)),
  };
}

// ---- Quran assignments + monthly dues ----
export function assignmentAmountForMonth(a, month) {
  if (a.pending_amount && a.pending_from_month && month >= a.pending_from_month) {
    return Number(a.pending_amount);
  }
  return Number(a.monthly_amount);
}
// Materialise due rows up to throughMonth (default: current Dhaka
// month). INSERT OR IGNORE on UNIQUE(assignment_id, month) makes this
// idempotent and never rewrites an existing (possibly paid/overridden)
// month.
// Only the months that have no row yet are written (one batch), so a
// read of the salary tab no longer sends one INSERT per month.
export async function ensureQuranDues(db, assignment, throughMonth, haveMonths) {
  const through = throughMonth || currentDhakaMonth().month;
  const months = quranMonths(assignment.start_date, assignment.end_date, through);
  if (!months.length) return months;
  let have = haveMonths;
  if (!have) {
    const rows = await db.prepare('SELECT month FROM quran_monthly_dues WHERE assignment_id = ?').bind(assignment.id).all();
    have = new Set((rows.results || []).map((r) => r.month));
  }
  const missing = months.filter((m) => !have.has(m));
  if (missing.length) {
    await runBatch(db, missing.map((month) => db.prepare(
      `INSERT OR IGNORE INTO quran_monthly_dues
       (id, assignment_id, teacher_id, student_id, month, amount, paid_amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).bind(uid(), assignment.id, assignment.teacher_id, assignment.student_id,
      month, assignmentAmountForMonth(assignment, month), nowIso())));
  }
  return months;
}
// Run statements in batches of 50 (one round trip each); a plain loop
// when the database has no batch().
async function runBatch(db, stmts) {
  for (let i = 0; i < stmts.length; i += 50) {
    const part = stmts.slice(i, i + 50);
    if (typeof db.batch === 'function') await db.batch(part);
    else for (const st of part) await st.run();
  }
}
export function publicDue(d) {
  const amount = Number(d.amount), paid = Number(d.paid_amount || 0);
  return {
    id: d.id, assignment_id: d.assignment_id, teacher_id: d.teacher_id,
    student_id: d.student_id, student_name: d.student_name || null,
    month: d.month, amount, paid_amount: paid,
    remaining: Math.max(amount - paid, 0),
    status: dueStatus(amount, paid),
  };
}
export function publicAssignment(a, dues) {
  const list = (dues || []).map(publicDue);
  return {
    id: a.id, teacher_id: a.teacher_id, student_id: a.student_id,
    student_name: a.student_name || null,
    start_date: a.start_date, end_date: a.end_date || null,
    monthly_amount: Number(a.monthly_amount),
    pending_amount: a.pending_amount ? Number(a.pending_amount) : null,
    pending_from_month: a.pending_from_month || null,
    active: !a.end_date,
    dues: list,
    paid_amount: list.reduce((t, d) => t + d.paid_amount, 0),
    due_amount: list.reduce((t, d) => t + d.remaining, 0),
  };
}
// One teacher's Quran picture (assignments + dues + totals), or null
// before migration.
export async function quranForTeacher(db, teacherId) {
  if (!(await salaryTablesReady(db))) return null;
  const rows = await db.prepare(
    `SELECT a.*, u.name AS student_name FROM quran_assignments a
     LEFT JOIN users u ON u.id = a.student_id
     WHERE a.teacher_id = ? ORDER BY a.start_date ASC, a.created_at ASC`
  ).bind(teacherId).all();
  const assignments = [];
  for (const a of rows.results || []) {
    await ensureQuranDues(db, a);
    const dues = await db.prepare(
      `SELECT d.*, u.name AS student_name FROM quran_monthly_dues d
       LEFT JOIN users u ON u.id = d.student_id
       WHERE d.assignment_id = ? ORDER BY d.month ASC`
    ).bind(a.id).all();
    assignments.push(publicAssignment(a, dues.results || []));
  }
  return { assignments, totals: quranTotals(assignments) };
}
function quranTotals(assignments) {
  const allDues = assignments.flatMap((a) => a.dues);
  const thisMonth = currentDhakaMonth().month;
  return {
    students: assignments.filter((a) => a.active).length,
    paid_amount: allDues.reduce((t, d) => t + d.paid_amount, 0),
    due_amount: allDues.reduce((t, d) => t + d.remaining, 0),
    due_months: allDues.filter((d) => d.remaining > 0).length,
    this_month_amount: allDues.filter((d) => d.month === thisMonth)
      .reduce((t, d) => t + d.amount, 0),
    this_month_due: allDues.filter((d) => d.month === thisMonth)
      .reduce((t, d) => t + d.remaining, 0),
  };
}

// ---- memos ----
export function publicMemo(m, items) {
  return {
    id: m.id, memo_no: m.memo_no, teacher_id: m.teacher_id,
    teacher_name: m.teacher_name || null, kind: m.kind,
    total_amount: Number(m.total_amount), due_after: Number(m.due_after || 0), method: m.method || null,
    note: m.note || null, paid_at: m.paid_at, paid_by: m.paid_by || null,
    items: (items || []).map((i) => ({
      id: i.id, kind: i.kind, ref_id: i.ref_id, label: i.label,
      month: i.month || null, amount: Number(i.amount),
      detail: i.detail || null,
    })),
  };
}
// Create a memo + its allocation items atomically (D1 batch when
// available). memo_no: IOMBD-SAL-YYYY-NNNN, sequential per year.
export async function createMemo(db, { teacherId, kind, items, dueAfter, paidBy, note, method }) {
  const total = items.reduce((t, i) => t + i.amount, 0);
  const year = currentDhakaMonth().month.slice(0, 4);
  for (let attempt = 0; attempt < 5; attempt++) {
    const cnt = await db.prepare(
      'SELECT COUNT(*) AS n FROM salary_memos WHERE memo_no LIKE ?'
    ).bind(`IOMBD-SAL-${year}-%`).first();
    const memoNo = `IOMBD-SAL-${year}-${String(Number(cnt?.n || 0) + 1 + attempt).padStart(4, '0')}`;
    const id = uid();
    const paidAt = nowIso();
    const stmts = [
      db.prepare(
        `INSERT INTO salary_memos (id, memo_no, teacher_id, kind, total_amount, due_after, method, note, paid_at, paid_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(id, memoNo, teacherId, kind, total, dueAfter || 0, method || null, note || null, paidAt, paidBy || null),
      ...items.map((i) => db.prepare(
        `INSERT INTO salary_memo_items (id, memo_id, teacher_id, kind, ref_id, label, month, amount, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(uid(), id, teacherId, i.kind, i.ref_id, i.label, i.month || null,
        i.amount, i.detail || null, paidAt)),
    ];
    try {
      if (typeof db.batch === 'function') await db.batch(stmts);
      else for (const st of stmts) await st.run();
    } catch (e) {
      if (/unique|constraint/i.test(String(e && e.message)) && attempt < 4) continue;
      throw e;
    }
    const row = await db.prepare('SELECT * FROM salary_memos WHERE id = ?').bind(id).first();
    const itemRows = await db.prepare(
      'SELECT * FROM salary_memo_items WHERE memo_id = ? ORDER BY created_at ASC, label ASC'
    ).bind(id).all();
    return publicMemo(row, itemRows.results || []);
  }
  throw new Error('memo number conflict');
}
export async function getMemos(db, teacherId) {
  try {
    const rows = teacherId
      ? await db.prepare(
          `SELECT m.*, u.name AS teacher_name FROM salary_memos m
           LEFT JOIN users u ON u.id = m.teacher_id
           WHERE m.teacher_id = ? ORDER BY m.paid_at DESC`).bind(teacherId).all()
      : await db.prepare(
          `SELECT m.*, u.name AS teacher_name FROM salary_memos m
           LEFT JOIN users u ON u.id = m.teacher_id
           ORDER BY m.paid_at DESC LIMIT 200`).all();
    const memos = [];
    for (const m of rows.results || []) {
      const items = await db.prepare(
        'SELECT * FROM salary_memo_items WHERE memo_id = ? ORDER BY label ASC'
      ).bind(m.id).all();
      memos.push(publicMemo(m, items.results || []));
    }
    return memos;
  } catch { return []; }
}
export async function getMemo(db, memoId) {
  try {
    const m = await db.prepare(
      `SELECT m.*, u.name AS teacher_name FROM salary_memos m
       LEFT JOIN users u ON u.id = m.teacher_id WHERE m.id = ?`
    ).bind(memoId).first();
    if (!m) return null;
    const items = await db.prepare(
      'SELECT * FROM salary_memo_items WHERE memo_id = ? ORDER BY label ASC'
    ).bind(memoId).all();
    return publicMemo(m, items.results || []);
  } catch { return null; }
}

// Admin overview: every teacher, Quran + Alim paid/due, grand totals.
// Same figures as salaryDetail + quranForTeacher per teacher, but read
// with a few whole-table queries (it used to send several queries — and
// one INSERT per Quran month — for every teacher, one after another,
// which kept the salary tab blank for 10 s to 2 min).
const groupBy = (rows, key) => {
  const m = new Map();
  for (const r of rows) { const k = r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
};
export async function salaryOverview(db) {
  const ready = await salaryTablesReady(db);
  const safeAll = async (sql) => { try { return (await db.prepare(sql).all()).results || []; } catch { return []; } };
  const [teacherRows, payRows, memoRows, recRows] = await Promise.all([
    db.prepare("SELECT * FROM users WHERE role = 'teacher' ORDER BY name ASC").all().then((r) => r.results || []),
    db.prepare('SELECT * FROM teacher_payments ORDER BY period_start DESC').all().then((r) => r.results || []),
    safeAll('SELECT * FROM salary_memo_items ORDER BY created_at ASC'),
    db.prepare('SELECT id, book, class_date, year, teacher_id FROM recordings WHERE teacher_id IS NOT NULL ORDER BY class_date ASC, id ASC').all().then((r) => r.results || []),
  ]);
  const pays = groupBy(payRows, 'teacher_id');
  const memos = groupBy(memoRows, 'teacher_id');
  const recs = groupBy(recRows, 'teacher_id');
  let assignsBy = new Map();
  if (ready) {
    const teacherIds = new Set(teacherRows.map((t) => t.id));
    const assigns = (await db.prepare(
      'SELECT * FROM quran_assignments ORDER BY start_date ASC, created_at ASC'
    ).all()).results || [];
    const mine = assigns.filter((x) => teacherIds.has(x.teacher_id));
    const dueSql = 'SELECT assignment_id, month, amount, paid_amount FROM quran_monthly_dues';
    let dues = (await db.prepare(dueSql).all()).results || [];
    let duesBy = groupBy(dues, 'assignment_id');
    const through = currentDhakaMonth().month;
    let wrote = false;
    for (const x of mine) {
      const have = new Set((duesBy.get(x.id) || []).map((d) => d.month));
      const months = quranMonths(x.start_date, x.end_date, through);
      if (months.some((m) => !have.has(m))) { await ensureQuranDues(db, x, through, have); wrote = true; }
    }
    if (wrote) { dues = (await db.prepare(dueSql).all()).results || []; duesBy = groupBy(dues, 'assignment_id'); }
    for (const d of dues) d.month = String(d.month);
    const byMonth = (p, q) => p.month.localeCompare(q.month);
    assignsBy = groupBy(mine.map((x) => publicAssignment(x, (duesBy.get(x.id) || []).sort(byMonth))), 'teacher_id');
  }
  const out = [];
  for (const t of teacherRows) {
    const rate = teacherRate(t);
    const payments = pays.get(t.id) || [];
    const memoItems = memos.get(t.id) || [];
    const alim = alimTotals(computeClasses((recs.get(t.id) || []).map(({ teacher_id, ...r }) => r), payments, memoItems, rate), payments, memoItems);
    const quran = ready ? { totals: quranTotals(assignsBy.get(t.id) || []) } : null;
    const qPaid = quran ? quran.totals.paid_amount : 0;
    const qDue = quran ? quran.totals.due_amount : 0;
    out.push({
      id: t.id, name: t.name, rate,
      alim,
      quran: quran ? quran.totals : { students: 0, paid_amount: 0, due_amount: 0, due_months: 0 },
      paid_amount: alim.paid_amount + qPaid,
      due_amount: alim.due_amount + qDue,
    });
  }
  return {
    ready,
    notice: ready ? null : SALARY_MIGRATION_NOTICE,
    teachers: out,
    totals: {
      paid_amount: out.reduce((s, t) => s + t.paid_amount, 0),
      due_amount: out.reduce((s, t) => s + t.due_amount, 0),
      quran_paid: out.reduce((s, t) => s + t.quran.paid_amount, 0),
      quran_due: out.reduce((s, t) => s + t.quran.due_amount, 0),
      alim_paid: out.reduce((s, t) => s + t.alim.paid_amount, 0),
      alim_due: out.reduce((s, t) => s + t.alim.due_amount, 0),
    },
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

// ---- payment method ----
export const PAYMENT_METHODS = ['বিকাশ', 'নগদ', 'ব্যাংক', 'রকেট', 'PhonePe', 'নগদ টাকা', 'অন্যান্য'];
export function validateMethod(raw) {
  const m = String(raw || '').trim();
  if (!m) return { ok: true, value: null };
  if (!PAYMENT_METHODS.includes(m)) return { ok: false, error: 'পরিশোধের মাধ্যম ঠিকমতো বেছে নিন।' };
  return { ok: true, value: m };
}

// ---- Quran weekly routine ----
// day 0..6 = শনিবার..শুক্রবার. Time ONLY from dropdowns: hour 12,1..11,
// minute in 5-minute steps, AM/PM (Nazrin, 2026-12-13 — never free text).
export const DAY_NAMES_BN = ['শনিবার', 'রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার'];
export function formatRoutineTime(hour, minute, ampm) {
  return `${hour}:${String(minute).padStart(2, '0')} ${ampm}`;
}
// A day may have a SECOND class (d.second = {hour, minute, ampm}), e.g.
// শনিবার 5:15 AM and 7:30 PM. It is stored in the same row (hour2, minute2,
// ampm2); reading returns it as its own entry with second: true.
// The live table only accepts 0/15/30/45 in `minute`, so any other minute is
// kept in minute_exact and `minute` holds the quarter before it.
export const quarterMinute = (m) => m - (m % 15);
export const exactMinute = (m) => (m % 15 ? m : null);
const okMinute = (m) => Number.isInteger(m) && m >= 0 && m < 60 && m % 5 === 0;
const minutesOf = (h, m, ap) => (h % 12) * 60 + m + (ap === 'PM' ? 720 : 0);
let secondTimeReady = false;
export async function ensureSecondTimeColumns(db) {
  if (secondTimeReady) return;
  for (const col of ['hour2 INTEGER', 'minute2 INTEGER', 'ampm2 TEXT', 'minute_exact INTEGER']) {
    try {
      await db.prepare(`SELECT ${col.split(' ')[0]} FROM quran_routine LIMIT 1`).first();
    } catch {
      try {
        await db.prepare(`ALTER TABLE quran_routine ADD COLUMN ${col}`).run();
      } catch (ex) {
        if (!/duplicate column/i.test(String((ex && ex.message) || ''))) throw ex;
      }
    }
  }
  secondTimeReady = true;
}
export function validateRoutine(days) {
  if (!Array.isArray(days)) return { ok: false, error: 'রুটিন ঠিকমতো দিন।' };
  const seen = new Set();
  const out = [];
  for (const d of days) {
    if (!d || d.on === false) continue;
    const day = Number(d.day), hour = Number(d.hour), minute = Number(d.minute);
    const ampm = String(d.ampm || '').trim().toUpperCase();
    if (!Number.isInteger(day) || day < 0 || day > 6) return { ok: false, error: 'সপ্তাহের দিন ঠিকমতো বেছে নিন।' };
    if (seen.has(day)) return { ok: false, error: 'একই দিন দুবার দেওয়া যাবে না।' };
    seen.add(day);
    if (!Number.isInteger(hour) || hour < 1 || hour > 12) return { ok: false, error: 'ক্লাসের ঘণ্টা select করুন (12, 1, 2 … 11)।' };
    if (!okMinute(minute)) return { ok: false, error: 'ক্লাসের মিনিট select করুন (:00, :05, :10 ... :55)।' };
    if (ampm !== 'AM' && ampm !== 'PM') return { ok: false, error: 'AM বা PM select করুন।' };
    let first = { hour, minute, ampm }, second = null;
    if (d.second) {
      const h = Number(d.second.hour), m = Number(d.second.minute), ap = String(d.second.ampm || '').trim().toUpperCase();
      if (!Number.isInteger(h) || h < 1 || h > 12 || !okMinute(m) || (ap !== 'AM' && ap !== 'PM')) {
        return { ok: false, error: 'দ্বিতীয় ক্লাসের সময় ঠিকমতো select করুন।' };
      }
      second = { hour: h, minute: m, ampm: ap };
      const t1 = minutesOf(hour, minute, ampm), t2 = minutesOf(h, m, ap);
      if (t1 === t2) return { ok: false, error: 'একই দিনের দুটি ক্লাসের সময় আলাদা হতে হবে।' };
      if (t2 < t1) [first, second] = [second, first];
    }
    out.push({ day, ...first, second });
  }
  out.sort((a, b) => a.day - b.day);
  return { ok: true, value: out };
}
export function publicRoutineRow(r) {
  return {
    day: Number(r.day), day_name: DAY_NAMES_BN[Number(r.day)] || '',
    hour: Number(r.hour), minute: Number(r.minute), ampm: r.ampm,
    time: formatRoutineTime(Number(r.hour), Number(r.minute), r.ampm),
    student_id: r.student_id, teacher_id: r.teacher_id,
    student_name: r.student_name || null, teacher_name: r.teacher_name || null,
  };
}
// Rows -> entries: a second class becomes its own entry; by day, then time.
function routineEntries(rows) {
  const out = [];
  for (const r of rows) {
    out.push(publicRoutineRow({ ...r, minute: r.minute_exact ?? r.minute }));
    if (r.hour2) out.push({ ...publicRoutineRow({ ...r, hour: r.hour2, minute: r.minute2, ampm: r.ampm2 }), second: true });
  }
  return out.sort((a, b) => a.day - b.day || minutesOf(a.hour, a.minute, a.ampm) - minutesOf(b.hour, b.minute, b.ampm));
}
export async function getRoutineForStudent(db, studentId) {
  try {
    const rows = await db.prepare(
      `SELECT r.*, u.name AS teacher_name FROM quran_routine r
       LEFT JOIN users u ON u.id = r.teacher_id
       WHERE r.student_id = ? ORDER BY r.day ASC`).bind(studentId).all();
    return routineEntries(rows.results || []);
  } catch { return []; }
}
// Only students still with this teacher (an ended assignment's old times
// must not stay in the weekly routine).
export async function getRoutineForTeacher(db, teacherId) {
  try {
    const rows = await db.prepare(
      `SELECT r.*, u.name AS student_name FROM quran_routine r
       LEFT JOIN users u ON u.id = r.student_id
       WHERE r.teacher_id = ? AND EXISTS (SELECT 1 FROM quran_assignments a
         WHERE a.student_id = r.student_id AND a.teacher_id = r.teacher_id AND a.end_date IS NULL)
       ORDER BY r.day ASC, u.name ASC`).bind(teacherId).all();
    return routineEntries(rows.results || []);
  } catch { return []; }
}

// ---- Quran books (Drive links only) ----
export async function getQuranBooks(db) {
  try {
    const rows = await db.prepare(
      'SELECT * FROM quran_books ORDER BY sort_order ASC, title ASC').all();
    return (rows.results || []).map((b) => ({
      id: b.id, title: b.title, download_url: b.drive_link,
      drive_link: b.drive_link, sort_order: b.sort_order,
    }));
  } catch { return []; }
}
