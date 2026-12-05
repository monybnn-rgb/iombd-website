// PUT /api/admin/users/:id/subjects — set which subjects a teacher teaches.
// Body: { subjects: [subject strings] }. Admin only. The target user
// must exist and have role teacher (else 400 — students/admins have no
// subjects). Subjects are trimmed, deduped and stored as a JSON string
// in users.subjects, e.g. '["এসো নাহব শিখি...","আত-তামরীনুল কিতাবী"]'.
// users.subject is kept in sync as subjects[0] (or NULL when the list is
// empty) so old single-subject code keeps working. An empty array clears
// it (the teacher then sees no scripts). A teacher can NEVER set their
// own subjects — only the office can, from the admin panel.
import { json, error, auth, body, validateSubjects } from '../../../_lib/util.js';

export async function onRequestPut(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('কিছু দেওয়া হয়নি।', 400);
  const user = await env.EXAM_DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(params.id).first();
  if (!user) return error('ব্যবহারকারী পাওয়া যায়নি।', 404);
  if (user.role !== 'teacher') return error('শুধু শিক্ষকের বিষয় ঠিক করা যায়।', 400);
  const v = validateSubjects(d.subjects);
  if (!v.ok) return error(v.error, 400);
  await env.EXAM_DB.prepare('UPDATE users SET subjects = ?, subject = ? WHERE id = ?')
    .bind(JSON.stringify(v.value), v.value[0] || null, user.id).run();
  return json({ id: user.id, subjects: v.value });
}
