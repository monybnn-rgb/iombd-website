// POST /api/student/attempts/:id/submit — submit the attempt (also used by auto-submit).
// Auto-marks the MCQ part immediately; typed/khata wait for the teacher.
import { json, error, auth, autoMarkAttempt, checkOrigin } from '../../../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const attempt = await env.EXAM_DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(params.id).first();
  if (!attempt || attempt.student_id !== a.user.id) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  if (attempt.status !== 'in_progress') return error('এই পরীক্ষা ইতিমধ্যে জমা দেওয়া হয়েছে।', 403);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(attempt.exam_id).first();
  await env.EXAM_DB.prepare(
    `UPDATE attempts SET status = 'submitted', submitted_at = ? WHERE id = ?`
  ).bind(new Date().toISOString(), attempt.id).run();
  const total = await autoMarkAttempt(env, attempt, exam);
  return json({ ok: true, status: 'submitted', total_marks: total, note: 'টিক-মার্কের নম্বর এখনই হিসাব হয়েছে; লিখিত উত্তরের নম্বর শিক্ষক দেবেন।' });
}
