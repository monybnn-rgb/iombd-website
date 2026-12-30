// GET /api/admin/summary — user counts for the admin panel's first page
// (সারসংক্ষেপ). Read only, admin only, numbers only: no names or IDs.
//   students / teachers : { total, active, online }
//   total               : students + teachers (admin accounts are not counted)
//   active              : the account is Active (the office has not closed it)
//   online              : has a login that is still valid. A login lasts 7 days
//                         (SESSION_DAYS) unless the person logs out, so this
//                         is "logged in", not "on the site this minute".
// One person on two devices has two sessions and is counted once.
import { json, auth, nowIso, ensureActiveColumn } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  await ensureActiveColumn(env);
  const rows = (await env.EXAM_DB.prepare(
    `SELECT u.role AS role, COUNT(*) AS total,
       SUM(CASE WHEN u.active = 0 THEN 0 ELSE 1 END) AS active,
       SUM(CASE WHEN u.active != 0 AND s.user_id IS NOT NULL THEN 1 ELSE 0 END) AS online
     FROM users u
     LEFT JOIN (SELECT DISTINCT user_id FROM sessions WHERE expires_at >= ?) s ON s.user_id = u.id
     WHERE u.role IN ('student', 'teacher') GROUP BY u.role`
  ).bind(nowIso()).all()).results || [];
  const of = (role) => {
    const r = rows.find((x) => x.role === role) || {};
    return { total: Number(r.total) || 0, active: Number(r.active) || 0, online: Number(r.online) || 0 };
  };
  const students = of('student'), teachers = of('teacher');
  return json({
    students, teachers,
    total: students.total + teachers.total,
    online: students.online + teachers.online,
  });
}
