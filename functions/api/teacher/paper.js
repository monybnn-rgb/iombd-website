// POST /api/teacher/paper — submit a FULL question paper (not one bank
// question). The teacher picks the exam type, year and one of their own
// subjects, and fills the whole pattern form on one page. The paper becomes
// a DRAFT exam (status='draft', placeholder dates) with its questions
// attached (exam_id = draft id, bank=0). Students never see a draft — only
// the office can publish it (PUT /api/admin/exams/:id with status).
//
// Pattern (fixed — the teacher cannot change counts or marks):
//   মাসিক: MCQ 10 × 3 (answer 8), Typed 3 × 6 (answer 2), Khata 2 × 14
//     (answer 1) — 50 marks, 60 min.
//   প্রথম/দ্বিতীয় সাময়িক, বার্ষিক পরীক্ষা: MCQ 15 × 4 (answer 10),
//     Typed 6 × 5 (answer 4), Khata 6 × 10 (answer 4) — 100 marks, 120 min.
// Marks / required counts / duration come from EXAM_DEFAULTS
// (functions/api/admin/exams.js) — the same numbers the office uses.
// MCQ validation is the same as the bank endpoint: at least 2 options
// (ক, খ), the correct answer must be one of the given options; empty
// options are dropped, so 2-option (true/false) MCQ works.
import { json, error, auth, body, uid, checkOrigin, teacherSubjects, DRAFT_START_AT, DRAFT_END_AT } from '../_lib/util.js';
import { EXAM_DEFAULTS } from '../admin/exams.js';

const TYPES = ['মাসিক', 'প্রথম সাময়িক', 'দ্বিতীয় সাময়িক', 'বার্ষিক পরীক্ষা'];
const YEARS = ['১ম বর্ষ', '২য় বর্ষ', '৩য় বর্ষ', '৪র্থ বর্ষ', '৫ম বর্ষ'];
// How many questions of each type the teacher must write for each exam type.
export const PAPER_COUNTS = {
  'মাসিক': { mcq: 10, typed: 3, khata: 2 },
  'প্রথম সাময়িক': { mcq: 15, typed: 6, khata: 6 },
  'দ্বিতীয় সাময়িক': { mcq: 15, typed: 6, khata: 6 },
  'বার্ষিক পরীক্ষা': { mcq: 15, typed: 6, khata: 6 },
};
// Reference marks per question (scoring always uses the EXAM's marks_*).
const REF_MARKS = { mcq: 4, typed: 5, khata: 10 };

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['teacher']);
  if (a.response) return a.response;
  const subjects = teacherSubjects(a.user);
  if (!subjects.length) return error('আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।', 400);
  const d = await body(request);
  if (!d || !TYPES.includes(d.type)) return error('পরীক্ষার ধরণ ঠিকমতো দিন।', 400);
  if (!YEARS.includes(d.year)) return error('বর্ষ ঠিকমতো দিন।', 400);
  const subject = String(d.subject || '').trim();
  // Server-side subject enforcement: a teacher may only write a paper for
  // one of their own subjects — never another subject's.
  if (!subjects.includes(subject)) {
    return error('আপনি শুধু নিজের বিষয়ের (' + subjects.join(', ') + ') প্রশ্নপত্র তৈরি করতে পারবেন।', 403);
  }
  const want = PAPER_COUNTS[d.type];
  const qs = d.questions || {};
  for (const t of ['mcq', 'typed', 'khata']) {
    if (!Array.isArray(qs[t]) || qs[t].length !== want[t]) {
      return error(`এই ধরণের পরীক্ষায় ${t === 'mcq' ? 'টিক-মার্ক' : t === 'typed' ? 'টাইপ' : 'খাতা'} প্রশ্ন ${want[t]}টি লাগবে — ${Array.isArray(qs[t]) ? qs[t].length : 0}টি দেওয়া হয়েছে।`, 400);
    }
  }
  // Validate + clean every question before inserting anything.
  const cleaned = { mcq: [], typed: [], khata: [] };
  for (const t of ['mcq', 'typed', 'khata']) {
    for (let i = 0; i < qs[t].length; i++) {
      const item = qs[t][i] || {};
      const text = String(item.question || '').trim();
      if (!text) return error(`প্রশ্ন ${i + 1} (${t === 'mcq' ? 'টিক-মার্ক' : t === 'typed' ? 'টাইপ' : 'খাতা'}) খালি — প্রশ্ন লিখুন।`, 400);
      if (t === 'mcq') {
        const o = item.options || {};
        const clean = {};
        for (const k of ['ক', 'খ', 'গ', 'ঘ']) {
          const v = String(o[k] ?? '').trim();
          if (v) clean[k] = v;
        }
        if (!clean['ক'] || !clean['খ']) return error(`টিক-মার্ক প্রশ্ন ${i + 1}-এ কমপক্ষে দুইটা অপশন (ক, খ) দিন।`, 400);
        if (!clean[item.correct_answer]) return error(`টিক-মার্ক প্রশ্ন ${i + 1}-এর সঠিক উত্তরে দেওয়া অপশনগুলোর একটা দিন — খালি অপশন সঠিক উত্তর হতে পারে না।`, 400);
        cleaned.mcq.push({ question: text, options_json: JSON.stringify(clean), correct_answer: item.correct_answer });
      } else {
        cleaned[t].push({ question: text, options_json: null, correct_answer: 'শিক্ষক দেখবেন' });
      }
    }
  }
  const def = EXAM_DEFAULTS[d.type];
  const examId = uid();
  // Auto title — the office finalises the full formatted title at publish
  // ("<subject> - <type> <year>" / "<subject> <month> <year>").
  const title = `${subject} - ${d.type}`;
  await env.EXAM_DB.prepare(
    `INSERT INTO exams (id,title,type,subject,year,start_at,end_at,duration_min,marks_mcq,marks_typed,marks_khata,req_mcq,req_typed,req_khata,created_by,status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(examId, title, d.type, subject, d.year, DRAFT_START_AT, DRAFT_END_AT,
    def.duration_min, def.marks_mcq, def.marks_typed, def.marks_khata,
    def.req_mcq, def.req_typed, def.req_khata, a.user.id, 'draft').run();
  for (const t of ['mcq', 'typed', 'khata']) {
    for (const q of cleaned[t]) {
      await env.EXAM_DB.prepare(
        `INSERT INTO questions (id, exam_id, subject, type, question, options_json, correct_answer, marks, bank)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
      ).bind(uid(), examId, subject, t, q.question, q.options_json, q.correct_answer, REF_MARKS[t]).run();
    }
  }
  return json({ ok: true, examId, title, counts: { ...want } }, 201);
}
