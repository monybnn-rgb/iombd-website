// GET /api/admin/results?examId=... — full mark sheet for one exam.
// ?format=csv returns a CSV download (for the office / Edufy entry).
import { json, error, auth, settleExpiredAttempts, examTotal } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const examId = new URL(request.url).searchParams.get('examId');
  if (!examId) return error('পরীক্ষা ঠিক করা হয়নি।', 400);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(examId).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  await settleExpiredAttempts(env, examId);
  const rows = await env.EXAM_DB.prepare(
    `SELECT at.id AS attempt_id, at.status, at.total_marks, at.submitted_at,
            u.id AS student_id, u.name AS student_name,
            (SELECT COALESCE(SUM(COALESCE(an.auto_marks,0)),0) FROM answers an
              JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type = 'mcq') AS mcq_got,
            (SELECT COALESCE(SUM(COALESCE(an.marks,0)),0) FROM answers an
              JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type = 'typed') AS typed_got,
            (SELECT COALESCE(SUM(COALESCE(an.marks,0)),0) FROM answers an
              JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type = 'khata') AS khata_got
     FROM attempts at JOIN users u ON u.id = at.student_id
     WHERE at.exam_id = ? ORDER BY u.id`
  ).bind(examId).all();
  const qs = await env.EXAM_DB.prepare(
    `SELECT type, COUNT(*) AS n FROM questions WHERE exam_id = ? GROUP BY type`
  ).bind(examId).all();
  const avail = { mcq: 0, typed: 0, khata: 0 };
  for (const q of qs.results || []) avail[q.type] = q.n;
  const max = examTotal(exam, avail).total;
  const sheet = (rows.results || []).map((r) => ({
    attempt_id: r.attempt_id, student_id: r.student_id, student_name: r.student_name,
    status: r.status, mcq_got: r.mcq_got, typed_got: r.typed_got, khata_got: r.khata_got,
    total_marks: r.total_marks, max_marks: max, submitted_at: r.submitted_at,
  }));
  const format = new URL(request.url).searchParams.get('format');
  if (format === 'csv') {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['শিক্ষার্থী আইডি', 'নাম', 'অবস্থা', 'টিক-মার্ক', 'টাইপ', 'খাতা', 'মোট', 'সর্বোচ্চ', 'জমার সময়'].map(esc).join(',')];
    for (const r of sheet) {
      lines.push([r.student_id, r.student_name, r.status, r.mcq_got, r.typed_got, r.khata_got, r.total_marks, r.max_marks, r.submitted_at || ''].map(esc).join(','));
    }
    return new Response('\ufeff' + lines.join('\r\n'), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="result-${examId}.csv"`,
      },
    });
  }
  return json({ exam: { id: exam.id, title: exam.title, type: exam.type, subject: exam.subject, published: exam.published, publish_at: exam.publish_at, marks_locked: exam.marks_locked ? 1 : 0, max_marks: max }, sheet });
}
