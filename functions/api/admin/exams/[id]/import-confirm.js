// POST /api/admin/exams/:id/import-confirm — save the previewed questions
// into the exam AND the question bank. Body: { questions: [...] }
import { json, error, auth, body, uid, checkOrigin } from '../../../_lib/util.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  const d = await body(request);
  if (!d || !Array.isArray(d.questions)) return error('প্রশ্ন দেওয়া হয়নি।', 400);
  let inserted = 0, skipped = 0;
  for (const q of d.questions) {
    if (!q || q.subject !== exam.subject || !['mcq', 'typed', 'khata'].includes(q.type) || !q.question) { skipped++; continue; }
    if (q.type === 'mcq') {
      const o = q.options || {};
      // কমপক্ষে ২টা অপশন (ক, খ) লাগবে; সঠিক উত্তর দেওয়া অপশনগুলোর একটা
      // হতে হবে। খালি অপশন বাদ দিয়ে জমা হয়, যাতে পরীক্ষার পাতায় ঠিক
      // ততগুলোই অপশন দেখায়।
      const clean = {};
      for (const k of ['ক', 'খ', 'গ', 'ঘ']) {
        const v = typeof o[k] === 'string' ? o[k].trim() : o[k];
        if (v) clean[k] = v;
      }
      if (!clean['ক'] || !clean['খ'] || !clean[q.correct_answer]) { skipped++; continue; }
      q.options = clean;
    }
    const dup = await env.EXAM_DB.prepare(
      'SELECT id FROM questions WHERE exam_id = ? AND question = ?'
    ).bind(exam.id, q.question).first();
    if (dup) { skipped++; continue; }
    await env.EXAM_DB.prepare(
      `INSERT INTO questions (id, exam_id, subject, type, question, options_json, correct_answer, marks, bank)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).bind(uid(), exam.id, q.subject, q.type, q.question,
      q.type === 'mcq' ? JSON.stringify(q.options) : null,
      q.type === 'mcq' ? q.correct_answer : 'শিক্ষক দেখবেন',
      Number(q.marks) || 0).run();
    inserted++;
  }
  return json({ ok: true, inserted, skipped });
}
