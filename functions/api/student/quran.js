// GET /api/student/quran — MY Quran class (student only).
// For a কোরআন ক্লাস student: own teacher, own weekly routine, and the
// Quran-class book downloads. No fee/salary data ever. For an Alim
// student: { quran: false }. Before the live migration the lists are
// empty with a notice instead of an error.
import { json, auth, isQuranClass } from '../_lib/util.js';
import {
  salaryTablesReady, SALARY_MIGRATION_NOTICE, getRoutineForStudent, getQuranBooks,
} from '../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const user = a.user;
  if (!isQuranClass(user.year)) return json({ quran: false });
  const db = env.EXAM_DB;
  const ready = await salaryTablesReady(db);
  let teacher = null;
  let startDate = null;
  if (ready) {
    const row = await db.prepare(
      `SELECT a.start_date, u.id AS teacher_id, u.name AS teacher_name
       FROM quran_assignments a LEFT JOIN users u ON u.id = a.teacher_id
       WHERE a.student_id = ? AND a.end_date IS NULL
       ORDER BY a.start_date DESC LIMIT 1`).bind(user.id).first();
    if (row) {
      teacher = { id: row.teacher_id, name: row.teacher_name };
      startDate = row.start_date;
    }
  }
  return json({
    quran: true, ready, notice: ready ? null : SALARY_MIGRATION_NOTICE,
    student: { id: user.id, name: user.name },
    teacher, start_date: startDate,
    routine: ready ? await getRoutineForStudent(db, user.id) : [],
    books: ready ? await getQuranBooks(db) : [],
  });
}
