// GET /api/teacher/syllabus — my subject's exams (upcoming + recent) with their syllabus.
// POST /api/teacher/syllabus — set the syllabus of an exam of MY subject only.
// Subject is taken from the teacher's own account; an exam of another
// subject is rejected with 403 (server-side enforcement). The syllabus is
// visible to students BEFORE the exam; the questions stay gated by the exam
// window (start_at/end_at) — this endpoint never touches questions.
// Syllabus JSON: {from_chapter, to_chapter, chapter_names?, pages_from?, pages_to?, advice?}
// POST with syllabus null/empty clears it.
import { json, error, auth, body, checkOrigin, parseSyllabus, validateSyllabus } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const subject = a.user.subject;
  if (!subject) return json({ exams: [], subject: null, note: 'আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।' });
  const rows = await env.EXAM_DB.prepare(
    `SELECT id, title, type, subject, start_at, end_at, published, publish_at, syllabus
     FROM exams WHERE subject = ? ORDER BY start_at DESC LIMIT 30`
  ).bind(subject).all();
  const exams = (rows.results || []).map((e) => ({
    id: e.id, title: e.title, type: e.type, subject: e.subject,
    start_at: e.start_at, end_at: e.end_at,
    published: e.published === 1, publish_at: e.publish_at,
    syllabus: parseSyllabus(e.syllabus),
  }));
  return json({ exams, subject });
}

export async function onRequestPost(context) {
  const env = context.env, request = context.request;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const subject = a.user.subject;
  if (!subject) return error('আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।', 400);
  const d = await body(request);
  if (!d || !d.examId) return error('পরীক্ষা ঠিক করা হয়নি।', 400);
  const exam = await env.EXAM_DB.prepare('SELECT id, subject FROM exams WHERE id = ?').bind(d.examId).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  // Server-side subject enforcement: a teacher may only set the syllabus
  // of their own subject's exam — never another subject's.
  if (exam.subject !== subject) {
    return error('আপনি শুধু নিজের বিষয়ের (' + subject + ') পরীক্ষার সিলেবাস দিতে পারবেন।', 403);
  }
  const v = validateSyllabus(d.syllabus);
  if (!v.ok) return error(v.error, 400);
  await env.EXAM_DB.prepare('UPDATE exams SET syllabus = ? WHERE id = ?')
    .bind(v.value ? JSON.stringify(v.value) : null, exam.id).run();
  return json({ ok: true, examId: exam.id, syllabus: v.value });
}
