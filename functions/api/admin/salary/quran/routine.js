// /api/admin/salary/quran/routine — Quran class weekly routine (admin).
// GET ?student_id=...  the student's routine rows.
// PUT { student_id, teacher_id, days: [{day, on, hour, minute, ampm, second?}] }
//   second: {hour, minute, ampm} — optional second class on the same day.
//   Replaces the student's routine. day 0..6 = শনিবার..শুক্রবার; time is
//   ONLY hour (12,1..11) + minute (5-minute steps) + AM/PM dropdown
//   values — free text is rejected (Nazrin, 2026-12-13). The pair must
//   have an active assignment (assign the student first).
import { json, error, auth, checkOrigin, body, uid, nowIso } from '../../../_lib/util.js';
import {
  validateRoutine, ensureSecondTimeColumns, quarterMinute, exactMinute, getRoutineForStudent, salaryTablesReady, SALARY_MIGRATION_NOTICE,
} from '../../../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const studentId = (new URL(request.url).searchParams.get('student_id') || '').trim();
  if (!studentId) return error('শিক্ষার্থী বেছে নিন।', 400);
  return json({ routine: await getRoutineForStudent(env.EXAM_DB, studentId) });
}

export async function onRequestPut(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  if (!(await salaryTablesReady(db))) return error(SALARY_MIGRATION_NOTICE, 503);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const studentId = String(d.student_id || '').trim();
  const teacherId = String(d.teacher_id || '').trim();
  if (!studentId || !teacherId) return error('শিক্ষার্থী ও শিক্ষক বেছে নিন।', 400);
  const v = validateRoutine(d.days);
  if (!v.ok) return error(v.error, 400);
  const assignment = await db.prepare(
    'SELECT id FROM quran_assignments WHERE student_id = ? AND teacher_id = ? AND end_date IS NULL'
  ).bind(studentId, teacherId).first();
  if (!assignment) {
    return error('আগে এই শিক্ষার্থীকে এই শিক্ষকের দায়িত্বে যোগ করুন, তারপর রুটিন দিন।', 400);
  }
  await ensureSecondTimeColumns(db);
  const stmts = [db.prepare('DELETE FROM quran_routine WHERE student_id = ?').bind(studentId)];
  for (const r of v.value) {
    stmts.push(db.prepare(
      `INSERT INTO quran_routine (id, student_id, teacher_id, day, hour, minute, ampm, hour2, minute2, ampm2, minute_exact, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(uid(), studentId, teacherId, r.day, r.hour, quarterMinute(r.minute), r.ampm,
      r.second ? r.second.hour : null, r.second ? r.second.minute : null, r.second ? r.second.ampm : null, exactMinute(r.minute), a.user.id, nowIso(), nowIso()));
  }
  if (typeof db.batch === 'function') await db.batch(stmts);
  else for (const st of stmts) await st.run();
  return json({ routine: await getRoutineForStudent(db, studentId) });
}
