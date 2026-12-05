// POST /api/admin/exams/:id/publish — publish results now, or schedule a publish time.
// Body: { published: true } or { publish_at: "2027-01-15T10:00:00Z" } or { published: false } to hide.
import { json, error, auth, body, checkOrigin } from '../../../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('কিছু দেওয়া হয়নি।', 400);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  let published = exam.published, publishAt = exam.publish_at;
  if (d.published === true) { published = 1; publishAt = null; }
  if (d.published === false) { published = 0; publishAt = null; }
  if (d.publish_at) {
    const t = Date.parse(d.publish_at);
    if (!Number.isFinite(t)) return error('প্রকাশের সময় ঠিক নয়।', 400);
    publishAt = new Date(t).toISOString();
    published = 0;
  }
  await env.EXAM_DB.prepare('UPDATE exams SET published = ?, publish_at = ? WHERE id = ?')
    .bind(published, publishAt, exam.id).run();
  return json({ ok: true, published, publish_at: publishAt });
}
