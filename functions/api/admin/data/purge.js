// POST /api/admin/data/purge — delete exam data older than 1 year (365 days).
// Admin only. Body (optional): { days } — default 365, 0–3650.
// Deletes: old exams (by exam date = start_at) + their questions + attempts
// + answers + R2 khata photos; bank questions older than 365 days;
// orphan/old attempts; old sessions. NEVER deletes user accounts.
// Marks/results live inside attempts/answers, so they go with the old exam
// — that is intended (results are published in Edufy).
import { json, error, auth, checkOrigin, body } from '../../_lib/util.js';
import { purgeOldExamData } from '../../_lib/purge.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const data = await body(request);
  const days = data && data.days !== undefined ? data.days : 365;
  try {
    const r = await purgeOldExamData(env, days);
    return json({ ok: true, ...r });
  } catch (ex) {
    return error(ex.message || 'মোছা যায়নি।', 500);
  }
}
