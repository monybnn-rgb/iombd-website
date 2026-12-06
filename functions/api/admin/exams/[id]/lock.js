// POST /api/admin/exams/:id/lock — lock/unlock mark editing for one exam.
// Body: { locked: true/false }. When locked, teachers can still SEE the scripts
// and the marks, but POST /api/teacher/scripts/:id/mark refuses with 403.
// Only the admin can change marks on a locked exam (and only the admin can
// lock/unlock). Lock AFTER all marking is done and the result is published.
import { json, error, auth, body, checkOrigin } from '../../../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d || typeof d.locked === 'undefined') return error('লক করা হবে কি খোলা হবে — তা দিন।', 400);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  const locked = d.locked ? 1 : 0;
  await env.EXAM_DB.prepare('UPDATE exams SET marks_locked = ? WHERE id = ?').bind(locked, exam.id).run();
  return json({ ok: true, exam_id: exam.id, marks_locked: locked });
}
