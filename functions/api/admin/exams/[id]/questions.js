// /api/admin/exams/:id/questions — GET list, POST add one question manually.
// Manual questions also go to the question bank.
import { json, error, auth, body, uid, checkOrigin } from '../../../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const qs = await env.EXAM_DB.prepare(
    `SELECT * FROM questions WHERE exam_id = ? ORDER BY type, id`
  ).bind(params.id).all();
  return json({ questions: qs.results || [] });
}

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  const d = await body(request);
  if (!d || !['mcq', 'typed', 'khata'].includes(d.type) || !String(d.question || '').trim()) {
    return error('ধরণ ও প্রশ্ন — দুটোই দিন।', 400);
  }
  let options = null, correct = 'শিক্ষক দেখবেন';
  if (d.type === 'mcq') {
    const o = d.options || {};
    // কমপক্ষে ২টা অপশন (ক, খ) লাগবে; গ/ঘ খালি থাকলে সত্য/মিথ্যা প্রশ্ন।
    // খালি অপশন জমা হয় না, যাতে পরীক্ষার পাতায় ঠিক ততগুলোই দেখায়।
    const clean = {};
    for (const k of ['ক', 'খ', 'গ', 'ঘ']) {
      const v = String(o[k] ?? '').trim();
      if (v) clean[k] = v;
    }
    if (!clean['ক'] || !clean['খ']) return error('টিক-মার্ক প্রশ্নে কমপক্ষে দুইটা অপশন (ক, খ) দিন।', 400);
    if (!clean[d.correct_answer]) return error('সঠিক উত্তরে দেওয়া অপশনগুলোর একটা দিন — খালি অপশন সঠিক উত্তর হতে পারে না।', 400);
    options = JSON.stringify(clean);
    correct = d.correct_answer;
  }
  const marks = Number(d.marks);
  const id = uid();
  await env.EXAM_DB.prepare(
    `INSERT INTO questions (id, exam_id, subject, type, question, options_json, correct_answer, marks, bank)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).bind(id, exam.id, exam.subject, d.type, String(d.question).trim(), options, correct,
    Number.isFinite(marks) && marks > 0 ? marks : 0).run();
  return json({ ok: true, id }, 201);
}
