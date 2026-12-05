// GET /api/teacher/questions — my subjects' bank questions.
// POST /api/teacher/questions — create a bank question for one of MY subjects.
// The subject in the body must be one of the teacher's subjects (403
// otherwise); with no subject in the body, the first subject is used.
// Questions go to the question bank (exam_id NULL, bank = 1) so the office
// can copy them into an exam. Marks are reference only (scoring uses the
// exam's marks — see exam/README.md decision 1).
import { json, error, auth, body, uid, checkOrigin, teacherSubjects } from '../_lib/util.js';

const REF_MARKS = { mcq: 4, typed: 5, khata: 10 };

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const subjects = teacherSubjects(a.user);
  if (!subjects.length) return json({ questions: [], subject: null, subjects: [], note: 'আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।' });
  const type = new URL(request.url).searchParams.get('type') || '';
  const ph = subjects.map(() => '?').join(',');
  let sql = `SELECT * FROM questions WHERE bank = 1 AND subject IN (${ph})`;
  const binds = [...subjects];
  if (type) { sql += ' AND type = ?'; binds.push(type); }
  sql += ' ORDER BY type, id';
  const rows = await env.EXAM_DB.prepare(sql).bind(...binds).all();
  return json({ questions: rows.results || [], subject: subjects[0], subjects });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const subjects = teacherSubjects(a.user);
  if (!subjects.length) return error('আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।', 400);
  const d = await body(request);
  // Server-side subject enforcement: a teacher may only create questions
  // for one of their own subjects — never for another subject.
  const subject = d && d.subject ? String(d.subject).trim() : subjects[0];
  if (!subjects.includes(subject)) {
    return error('আপনি শুধু নিজের বিষয়ের (' + subjects.join(', ') + ') প্রশ্ন তৈরি করতে পারবেন।', 403);
  }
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
  const id = uid();
  await env.EXAM_DB.prepare(
    `INSERT INTO questions (id, exam_id, subject, type, question, options_json, correct_answer, marks, bank)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 1)`
  ).bind(id, subject, d.type, String(d.question).trim(), options, correct, REF_MARKS[d.type]).run();
  return json({ ok: true, id, subject }, 201);
}
