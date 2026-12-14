// GET /api/teacher/quran — MY Quran class (teacher only).
// Returns the teacher's own কোরআন ক্লাস students (name, ID, class start),
// the weekly routine and the Quran-class book links. No money here — the
// salary stays in /api/teacher/salary.
// quran_only: true when every subject of this teacher is a Quran subject
// (কোরআন / হিফজ / নাজেরা / নূরানী / তাজবীদ …) and no Alim year is set.
// The panel then hides the Alim-only tabs (scripts, exams, questions…).
import { json, auth } from '../_lib/util.js';
import { salaryTablesReady, SALARY_MIGRATION_NOTICE, getRoutineForTeacher, getQuranBooks } from '../_lib/salary.js';

const QURAN_SUBJECT = /কোরআন|কুরআন|কোরান|কুরান|quran|qur'?an|koran|হিফজ|হিফয|হেফজ|নাজেরা|নাযেরা|নূরানী|নুরানী|তাজবীদ|তাজভীদ|tajweed|hifz|nazera|noorani|nurani/i;

function parseList(v) {
  try { const a = JSON.parse(v || 'null'); return Array.isArray(a) ? a : []; } catch { return []; }
}

function isQuranOnlyTeacher(user) {
  let subjects = parseList(user.subjects).map((s) => String(s || '').trim()).filter(Boolean);
  if (!subjects.length && user.subject) subjects = [String(user.subject).trim()];
  if (!subjects.length) return false;
  if (parseList(user.teaching_years).length) return false;
  return subjects.every((s) => QURAN_SUBJECT.test(s.normalize('NFC')));
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  const user = await db.prepare('SELECT id, name, subject, subjects, teaching_years FROM users WHERE id = ?').bind(a.user.id).first();
  const quranOnly = user ? isQuranOnlyTeacher(user) : false;
  const ready = await salaryTablesReady(db);
  let students = [];
  if (ready) {
    const rows = await db.prepare(
      `SELECT a.student_id, u.name AS student_name, a.start_date, a.end_date
       FROM quran_assignments a LEFT JOIN users u ON u.id = a.student_id
       WHERE a.teacher_id = ? ORDER BY (a.end_date IS NOT NULL), u.name ASC`
    ).bind(a.user.id).all();
    students = (rows.results || []).map((r) => ({
      id: r.student_id, name: r.student_name || r.student_id,
      start_date: r.start_date, end_date: r.end_date || null, active: !r.end_date,
    }));
  }
  return json({
    quran_only: quranOnly, ready, notice: ready ? null : SALARY_MIGRATION_NOTICE,
    students,
    routine: ready ? await getRoutineForTeacher(db, a.user.id) : [],
    books: ready ? await getQuranBooks(db) : [],
  });
}
