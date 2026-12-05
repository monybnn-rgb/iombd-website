// POST /api/admin/photos/purge — delete khata photos older than 30 days.
// Admin only. Body (optional): { days } — default 30, 0–365.
// Only the photo FILES are deleted; marks, comments and results are untouched.
import { json, error, auth, checkOrigin, body } from '../../_lib/util.js';
import { purgeOldPhotos } from '../../_lib/purge.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const data = await body(request);
  const days = data && data.days !== undefined ? data.days : 30;
  try {
    const r = await purgeOldPhotos(env, days);
    return json({ ok: true, deleted: r.deleted, days: r.days, cutoff: r.cutoff });
  } catch (ex) {
    return error(ex.message || 'মোছা যায়নি।', 500);
  }
}
