// GET /api/admin/results/sheet?year=…&type=…&period=YYYY-MM — class results sheet.
// One row per student of the year, one column per subject exam in the round,
// cells = total_marks (submitted/marked attempts only), plus a TOTAL column.
// A student who did not take an exam shows null ("—" in the UI), never 0.
// Round: same year + type + month of start_at for মাসিক (period required);
// one round per type per year for সাময়িক/final (period optional — if given,
// it filters to that month). Months never mix in one sheet.
// NO pass/fail column or status anywhere — but each exam carries pass_marks
// (100 → 33, 50 → 15) so the admin UI can colour a subject cell red when the
// mark is below the pass mark; the TOTAL column is never coloured.
import { json, error, auth, settleExpiredAttempts, examTotal, passMark } from '../../_lib/util.js';

const TYPES = ['মাসিক', 'প্রথম সাময়িক', 'দ্বিতীয় সাময়িক', 'বার্ষিক পরীক্ষা'];

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const q = new URL(request.url).searchParams;
  const year = (q.get('year') || '').trim();
  const type = (q.get('type') || '').trim();
  const period = (q.get('period') || '').trim();
  if (!year) return error('বর্ষ দিন।', 400);
  if (!TYPES.includes(type)) return error('পরীক্ষার ধরণ ঠিকমতো দিন।', 400);
  if (period && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return error('পর্ব (মাস) ঠিকমতো দিন — যেমন 2027-01।', 400);
  if (type === 'মাসিক' && !period) return error('মাসিক পরীক্ষার জন্য মাস (পর্ব) দিন।', 400);

  // Exams of this round. strftime gives the UTC month of start_at; exams are
  // scheduled at 9 PM Dhaka (= 15:00 UTC), so UTC and Dhaka months agree.
  let examsSql = `SELECT * FROM exams WHERE year = ? AND type = ? AND status = 'published'`;
  const params = [year, type];
  if (period) { examsSql += ` AND strftime('%Y-%m', start_at) = ?`; params.push(period); }
  examsSql += ` ORDER BY start_at ASC, subject ASC`;
  const examRows = await env.EXAM_DB.prepare(examsSql).bind(...params).all();
  const exams = examRows.results || [];

  // Settle expired in-progress attempts first, like the per-exam results
  // endpoint does, so their MCQ marks count in the sheet.
  for (const e of exams) await settleExpiredAttempts(env, e.id);

  const examData = [];
  for (const e of exams) {
    const qs = await env.EXAM_DB.prepare(
      `SELECT type, COUNT(*) AS n FROM questions WHERE exam_id = ? GROUP BY type`
    ).bind(e.id).all();
    const avail = { mcq: 0, typed: 0, khata: 0 };
    for (const row of qs.results || []) avail[row.type] = row.n;
    const max = examTotal(e, avail).total;
    examData.push({ id: e.id, subject: e.subject, title: e.title, max_marks: max, pass_marks: passMark(max), marks_locked: e.marks_locked ? 1 : 0 });
  }

  const students = await env.EXAM_DB.prepare(
    `SELECT id, name FROM users WHERE role = 'student' AND year = ? ORDER BY id`
  ).bind(year).all();

  const marksMap = {}; // examId -> studentId -> total_marks
  if (examData.length) {
    const placeholders = examData.map(() => '?').join(',');
    const atts = await env.EXAM_DB.prepare(
      `SELECT exam_id, student_id, total_marks FROM attempts
       WHERE exam_id IN (${placeholders}) AND status IN ('submitted','marked')`
    ).bind(...examData.map((e) => e.id)).all();
    for (const at of atts.results || []) {
      (marksMap[at.exam_id] = marksMap[at.exam_id] || {})[at.student_id] = at.total_marks;
    }
  }

  const rows = (students.results || []).map((s) => {
    const marks = examData.map((e) => {
      const m = marksMap[e.id] && marksMap[e.id][s.id];
      return m === undefined || m === null ? null : m;
    });
    const got = marks.filter((m) => m !== null);
    return { student_id: s.id, student_name: s.name, marks, total: got.length ? got.reduce((x, y) => x + y, 0) : null };
  });

  return json({
    year, type, period: period || null,
    students: (students.results || []).map((s) => ({ id: s.id, name: s.name })),
    exams: examData, rows,
  });
}
