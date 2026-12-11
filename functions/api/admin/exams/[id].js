// /api/admin/exams/:id — GET detail (+questions), PUT update, DELETE.
import { json, error, auth, body, checkOrigin, validateSyllabus, isDraftPlaceholder } from '../../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  const qs = await env.EXAM_DB.prepare(
    `SELECT * FROM questions WHERE exam_id = ? ORDER BY type, id`
  ).bind(exam.id).all();
  return json({ exam, questions: qs.results || [] });
}

export async function onRequestPut(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('কিছু দেওয়া হয়নি।', 400);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  const hasAttempts = await env.EXAM_DB.prepare(
    'SELECT COUNT(*) AS n FROM attempts WHERE exam_id = ?'
  ).bind(exam.id).first();
  const started = hasAttempts && hasAttempts.n > 0;
  const next = { ...exam };
  // Publishing a draft (a teacher's paper): the office sets the real
  // schedule and may change the marks. Validate everything up front — a
  // draft must never go live with placeholder dates or an empty title.
  // (Status can only change before anyone starts; drafts never have
  // attempts, so this is always true for them.)
  if (d.status === 'published' && exam.status !== 'published') {
    const title = typeof d.title === 'string' ? d.title.trim() : exam.title;
    const year = typeof d.year === 'string' ? d.year : exam.year;
    const start = Date.parse(d.start_at || exam.start_at || '');
    const end = Date.parse(d.end_at || exam.end_at || '');
    const dur = d.duration_min !== undefined ? Number(d.duration_min) : exam.duration_min;
    if (!title) return error('পরীক্ষার নাম দিন।', 400);
    if (!['১ম বর্ষ', '২য় বর্ষ', '৩য় বর্ষ', '৪র্থ বর্ষ', '৫ম বর্ষ'].includes(year)) return error('বর্ষ ঠিকমতো দিন।', 400);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return error('পরীক্ষার শুরু ও শেষ সময় ঠিক করে দিন — শেষ সময় শুরুর পরে হতে হবে।', 400);
    if (!Number.isFinite(dur) || dur <= 0) return error('পরীক্ষার সময় (মিনিট) ঠিক করে দিন।', 400);
    if (isDraftPlaceholder(new Date(start).toISOString()) || isDraftPlaceholder(new Date(end).toISOString())) return error('পরীক্ষার আসল তারিখ ও সময় দিন — খসড়ার তারিখ দিয়ে প্রকাশ করা যাবে না।', 400);
    next.status = 'published';
  } else if (d.status === 'draft') { // admin may hide an exam from students at any time
    next.status = 'draft';
  }
  if (typeof d.title === 'string' && d.title.trim()) next.title = d.title.slice(0, 200);
  if (d.start_at) next.start_at = new Date(Date.parse(d.start_at)).toISOString();
  if (d.end_at) next.end_at = new Date(Date.parse(d.end_at)).toISOString();
  if (typeof d.published !== 'undefined') next.published = d.published ? 1 : 0;
  if (d.publish_at !== undefined) next.publish_at = d.publish_at ? new Date(Date.parse(d.publish_at)).toISOString() : null;
  // Syllabus: admin can set/clear any exam's syllabus (any time — it is
  // visible to students before the exam, questions stay gated separately).
  if (d.syllabus !== undefined) {
    const v = validateSyllabus(d.syllabus);
    if (!v.ok) return error(v.error, 400);
    next.syllabus = v.value ? JSON.stringify(v.value) : null;
  }
  // Marks / counts / duration / subject / type / year can change only before
  // anyone starts — after that only the time (and syllabus / result publish) can change.
  if (!started) {
    if (typeof d.subject === 'string' && d.subject.trim()) next.subject = d.subject.slice(0, 100);
    if (typeof d.type === 'string' && ['মাসিক', 'প্রথম সাময়িক', 'দ্বিতীয় সাময়িক', 'বার্ষিক পরীক্ষা'].includes(d.type)) next.type = d.type;
    if (typeof d.year === 'string' && ['১ম বর্ষ', '২য় বর্ষ', '৩য় বর্ষ', '৪র্থ বর্ষ', '৫ম বর্ষ'].includes(d.year)) next.year = d.year;
    for (const k of ['duration_min', 'marks_mcq', 'marks_typed', 'marks_khata', 'req_mcq', 'req_typed', 'req_khata']) {
      if (d[k] !== undefined) {
        const n = Number(d[k]);
        if (Number.isFinite(n) && n >= 0) next[k] = n;
      }
    }
  }
  await env.EXAM_DB.prepare(
    `UPDATE exams SET title=?, subject=?, type=?, year=?, start_at=?, end_at=?, duration_min=?, marks_mcq=?, marks_typed=?, marks_khata=?,
       req_mcq=?, req_typed=?, req_khata=?, published=?, publish_at=?, syllabus=?, status=? WHERE id=?`
  ).bind(next.title, next.subject, next.type, next.year, next.start_at, next.end_at, next.duration_min, next.marks_mcq, next.marks_typed,
    next.marks_khata, next.req_mcq, next.req_typed, next.req_khata, next.published, next.publish_at, next.syllabus ?? null, next.status || 'published', exam.id).run();
  return json({ exam: next, note: started ? 'পরীক্ষা শুরু হয়ে গেছে বলে বিষয়/ধরণ/নম্বর/সংখ্যা আর বদলানো যায়নি — শুধু সময় বদলানো হয়েছে।' : '' });
}

export async function onRequestDelete(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  // Never silently delete a taken exam: if anyone has started it, refuse.
  // (The 1-year auto-purge deletes old exams directly — this endpoint is the
  // office's manual delete, and it must not wipe students' taken exams.)
  const nAttempts = await env.EXAM_DB.prepare(
    'SELECT COUNT(*) AS n FROM attempts WHERE exam_id = ?'
  ).bind(exam.id).first();
  const force = new URL(request.url).searchParams.get('force') === '1';
  if (nAttempts && nAttempts.n > 0 && !force) {
    return error('এই পরীক্ষা ইতিমধ্যে দেওয়া হয়েছে (' + nAttempts.n + 'টি জমা) — নিশ্চিত হয়ে আবার মুছুন।', 403);
  }
  // Bank questions survive (they become bank-only); exam-only questions go away.
  await env.EXAM_DB.prepare('UPDATE questions SET exam_id = NULL WHERE exam_id = ? AND bank = 1').bind(exam.id).run();
  await env.EXAM_DB.prepare('DELETE FROM questions WHERE exam_id = ?').bind(exam.id).run();
  await env.EXAM_DB.prepare('DELETE FROM answers WHERE attempt_id IN (SELECT id FROM attempts WHERE exam_id = ?)').bind(exam.id).run();
  await env.EXAM_DB.prepare('DELETE FROM attempts WHERE exam_id = ?').bind(exam.id).run();
  await env.EXAM_DB.prepare('DELETE FROM exams WHERE id = ?').bind(exam.id).run();
  return json({ ok: true });
}
