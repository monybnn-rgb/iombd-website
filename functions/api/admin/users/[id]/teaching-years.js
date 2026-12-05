// PUT /api/admin/users/:id/teaching-years — set which years a teacher teaches.
// Body: { teaching_years: [year ints 1..5] }. Admin only. The target user
// must exist and have role teacher (else 400 — students/admins have no
// teaching years). Years are deduped + sorted and stored as a JSON string
// in users.teaching_years, e.g. '[2,3]'. An empty array clears it (the
// teacher then sees no live-class links). A teacher can NEVER set their
// own teaching years — only the office can, from the admin panel.
import { json, error, auth, body, validateTeachingYears } from '../../../_lib/util.js';

export async function onRequestPut(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('কিছু দেওয়া হয়নি।', 400);
  const user = await env.EXAM_DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(params.id).first();
  if (!user) return error('ব্যবহারকারী পাওয়া যায়নি।', 404);
  if (user.role !== 'teacher') return error('শুধু শিক্ষকের পড়ানোর বর্ষ ঠিক করা যায়।', 400);
  const v = validateTeachingYears(d.teaching_years);
  if (!v.ok) return error(v.error, 400);
  await env.EXAM_DB.prepare('UPDATE users SET teaching_years = ? WHERE id = ?')
    .bind(JSON.stringify(v.value), user.id).run();
  return json({ id: user.id, teaching_years: v.value });
}
