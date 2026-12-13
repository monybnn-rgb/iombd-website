// /api/admin/salary/quran — Quran-class teacher salary assignments.
// GET  ?teacher_id=...  one teacher's assignments + monthly dues;
//      without it: Quran students list (for the pickers) + assignments
//      of all teachers (summary).
// POST { teacher_id, student_id?, new_student?: {id, name}, start_date,
//        monthly_amount } — assign a Quran student to a teacher. The
//        student is an existing কোরআন ক্লাস account or created inline
//        (passwordless — first login sets the password, like other
//        students). Monthly dues start from the start month.
// NO student-fee data anywhere here — only the teacher's monthly pay.
import { json, error, auth, checkOrigin, body, uid, nowIso, QURAN_CLASS, isQuranClass } from '../../_lib/util.js';
import {
  validDate, validateAmount, salaryTablesReady, SALARY_MIGRATION_NOTICE,
  ensureQuranDues, quranForTeacher, publicAssignment, getRoutineForTeacher,
} from '../../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  const ready = await salaryTablesReady(db);
  const students = await db.prepare(
    "SELECT id, name, year FROM users WHERE role = 'student' AND year = ? ORDER BY name ASC"
  ).bind(QURAN_CLASS).all();
  const teacherId = (new URL(request.url).searchParams.get('teacher_id') || '').trim();
  let quran = null;
  let routine = [];
  if (teacherId && ready) {
    quran = await quranForTeacher(db, teacherId);
    routine = await getRoutineForTeacher(db, teacherId);
  }
  return json({
    ready, notice: ready ? null : SALARY_MIGRATION_NOTICE,
    students: students.results || [], quran, routine,
  });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const db = env.EXAM_DB;
  if (!(await salaryTablesReady(db))) return error(SALARY_MIGRATION_NOTICE, 503);
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const teacherId = String(d.teacher_id || '').trim();
  if (!teacherId) return error('শিক্ষক বেছে নিন।', 400);
  const teacher = await db.prepare('SELECT * FROM users WHERE id = ?').bind(teacherId).first();
  if (!teacher || teacher.role !== 'teacher') return error('শিক্ষক পাওয়া যায়নি।', 404);
  const startDate = String(d.start_date || '').trim();
  if (!validDate(startDate)) return error('ক্লাস শুরুর তারিখ ঠিকমতো দিন।', 400);
  const amt = validateAmount(d.monthly_amount, 'মাসিক বেতন');
  if (!amt.ok) return error(amt.error, 400);

  // Student: existing কোরআন ক্লাস account, or create inline.
  let student = null;
  const studentId = String(d.student_id || '').trim();
  if (studentId) {
    student = await db.prepare('SELECT * FROM users WHERE id = ?').bind(studentId).first();
    if (!student || student.role !== 'student') return error('শিক্ষার্থী পাওয়া যায়নি।', 404);
    if (!isQuranClass(student.year)) {
      return error('এই শিক্ষার্থী কোরআন ক্লাসের নয় — আগে ব্যবহারকারী ট্যাব থেকে তাঁর শ্রেণী “কোরআন ক্লাস” করুন।', 400);
    }
  } else if (d.new_student && typeof d.new_student === 'object') {
    const nid = String(d.new_student.id || '').trim();
    const nname = String(d.new_student.name || '').trim();
    if (!nid || !nname) return error('নতুন শিক্ষার্থীর আইডি ও নাম দিন।', 400);
    const exists = await db.prepare('SELECT id FROM users WHERE id = ?').bind(nid).first();
    if (exists) return error('এই আইডি ইতিমধ্যে আছে — তালিকা থেকে শিক্ষার্থী বেছে নিন।', 400);
    await db.prepare(
      `INSERT INTO users (id, name, role, year, subject, subjects, per_class_rate, email, password_hash, salt)
       VALUES (?, ?, 'student', ?, NULL, NULL, 200, NULL, '', '')`
    ).bind(nid, nname.slice(0, 100), QURAN_CLASS).run();
    student = await db.prepare('SELECT * FROM users WHERE id = ?').bind(nid).first();
  } else {
    return error('শিক্ষার্থী বেছে নিন, অথবা নতুন শিক্ষার্থীর আইডি ও নাম দিন।', 400);
  }

  // One active assignment per student (a second would double the pay).
  const active = await db.prepare(
    'SELECT a.*, u.name AS teacher_name FROM quran_assignments a LEFT JOIN users u ON u.id = a.teacher_id WHERE a.student_id = ? AND a.end_date IS NULL'
  ).bind(student.id).first();
  if (active) {
    return error(`এই শিক্ষার্থী ইতিমধ্যে ${active.teacher_name || active.teacher_id}-এর দায়িত্বে আছেন — আগে সেই দায়িত্ব শেষ করুন।`, 400);
  }

  const id = uid();
  await db.prepare(
    `INSERT INTO quran_assignments
     (id, teacher_id, student_id, start_date, end_date, monthly_amount, pending_amount, pending_from_month, created_by, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, NULL, NULL, ?, ?)`
  ).bind(id, teacherId, student.id, startDate, amt.value, a.user.id, nowIso()).run();
  const row = await db.prepare(
    'SELECT a.*, u.name AS student_name FROM quran_assignments a LEFT JOIN users u ON u.id = a.student_id WHERE a.id = ?'
  ).bind(id).first();
  await ensureQuranDues(db, row);
  const dues = await db.prepare(
    'SELECT * FROM quran_monthly_dues WHERE assignment_id = ? ORDER BY month ASC'
  ).bind(id).all();
  return json({ assignment: publicAssignment(row, dues.results || []) }, 201);
}
