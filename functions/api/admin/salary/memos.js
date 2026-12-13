// GET /api/admin/salary/memos?teacher_id=... — memo/invoice history
// (admin only). Without teacher_id: latest memos of all teachers.
import { json, auth } from '../../_lib/util.js';
import { getMemos, salaryTablesReady, SALARY_MIGRATION_NOTICE } from '../../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const teacherId = (new URL(request.url).searchParams.get('teacher_id') || '').trim();
  const ready = await salaryTablesReady(env.EXAM_DB);
  return json({ ready, notice: ready ? null : SALARY_MIGRATION_NOTICE, memos: await getMemos(env.EXAM_DB, teacherId || null) });
}
