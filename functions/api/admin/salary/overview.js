// GET /api/admin/salary/overview — শিক্ষকের বেতন পরিচালনা dashboard:
// every teacher's Quran + Alim paid/due and grand totals (admin only).
// Before the live migration, ready=false + a Bengali notice; Alim
// figures (existing tables) still show.
import { json, auth } from '../../_lib/util.js';
import { salaryOverview } from '../../_lib/salary.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  return json(await salaryOverview(env.EXAM_DB));
}
