// IOMBD Exam App — AI সহকারী (তলাবা ক্যাম্পাসের ভেতরের চ্যাট সহকারী).
// ChatGPT/Edufy-র মতো: ব্যবহারকারী নিজের প্যানেলে প্রশ্ন লেখে, সহকারী
// ডাটাবেজ থেকে শুধু তার দেখার মতো তথ্য পড়ে বাংলায় উত্তর দেয়।
//
// নিরাপত্তার নকশা (ইচ্ছে করেই):
// - AI কখনো SQL বানায় না, পুরো ডাটাবেজও দেখে না — কোডে আগে থেকে লেখা
//   নিরাপদ প্রশ্নগুলোই শুধু চলে (fetchContext), আর AI শুধু সেই তথ্যগুলো
//   পায়। তাই এক রোলের তথ্য অন্য রোলে যাওয়ার পথ নেই।
// - ফি / ছাড় / পরিশোধের হিসাব আর ক্লাস রুটিনের প্রশ্নে AI-কে ডাকাই হয়
//   না — সরাসরি Edufy-তে পাঠিয়ে দেওয়ার লেখাটা ফেরত যায় (নাজরিন,
//   ২০২৬-১২-০৭)। ফি-র তথ্য আমাদের অ্যাপে নেই-ই, তাই আন্দাজে বলার
//   সুযোগ নেই।
// - না-জানা প্রশ্নে সরাসরি "এটার উত্তর আমি পারছি না।" ফেরত যায় —
//   AI-কে ডাকাই হয় না, তাই আন্দাজে উত্তর আসার সুযোগ নেই।
// - শুধু পড়ে, কিছু বদলায় না — কোনো INSERT/UPDATE/DELETE এখানে নেই।
// - চ্যাটের ইতিহাস সংরক্ষণ করা হয় না (v1 stateless) — প্রতিটা প্রশ্ন
//   আলাদা।
//
// মডেল: Cloudflare Workers AI — '@cf/meta/llama-3.1-8b-instruct'।
// Pages প্রজেক্টে `AI` নামে Workers AI binding লাগে (Cloudflare
// ড্যাশবোর্ড → Pages → iombd-website → Settings → Functions →
// Bindings → Add binding → Workers AI, Variable name `AI`)। API key
// লাগে না; ফ্রি টায়ারে দিনে ১০,০০০ নিউরন। binding না থাকলে সহকারী
// "এখনো চালু হয়নি" বলে — ক্র্যাশ করে না।
import {
  auth, body, json, error, teacherSubjects, parseTeachingYears,
  yearTextToInt, isPublished, examTotal, parseSyllabus,
} from './util.js';
import { salaryDetail, teacherRate, currentDhakaMonth } from './salary.js';

export const ASSISTANT_MODEL = '@cf/meta/llama-3.1-8b-instruct';
export const MAX_MESSAGE_CHARS = 500;

// ফি / Edufy-র কাজের প্রশ্নে এই লেখাটাই ফেরত যায় — নাজরিনের ঠিক করা
// ভাষা (প্ল্যান §৪, ২০২৬-১২-০৭)। AI-কে ডাকা হয় না, তাই এই লেখা
// কখনো বদলায় না।
export const EDUFY_REDIRECT = 'এই হিসাবটা Edufy-তে থাকে। আপনি Edufy-র শিক্ষার্থী লগইন প্যানেলে লগইন করলে আপনার ফি-র হিসাব দেখতে পাবেন। অথবা Play Store থেকে মাদ্রাসার অ্যাপে (তাকওয়া মাদ্রাসা অ্যাপ) দেখতে পাবেন। আর অফিসের WhatsApp 01647399303-এ যোগাযোগ করলেও জানিয়ে দেওয়া হবে।';
export const UNKNOWN_ANSWER = 'এটার উত্তর আমি পারছি না। অফিসে যোগাযোগ করুন — WhatsApp 01647399303।';
export const NO_AI_MESSAGE = 'AI সহকারী এখনো চালু হয়নি — অফিসে যোগাযোগ করুন (০১৬৪৭-৩৯৯৩০৩)।';
export const NO_BOOKS_TEACHER = 'শিক্ষকদের জন্য বই ডাউনলোড নেই — বই শুধু ছাত্র আর অফিসের জন্য।';
export const NO_RECORDINGS_TEACHER = 'শিক্ষকদের জন্য ক্লাস রেকর্ড নেই — রেকর্ড শুধু ছাত্র আর অফিসের জন্য।';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
function bn(n) {
  return String(n ?? '').replace(/\d/g, (d) => BN_DIGITS[+d]);
}
// Dhaka date 'YYYY-MM-DD' (class dates + exam dates are Dhaka dates).
function todayDhaka() {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

// ---------- intent ----------
// Keyword routing (Bengali + English). Order matters: fee/routine
// redirects are checked FIRST so they can never fall through to a data
// intent; 'পরীক্ষার রুটিন' is the app's exam routine (answerable), while
// plain 'রুটিন' is the class routine (Edufy — redirect).
const FEE_WORDS = ['ফি', 'fee', 'ছাড়', 'ডিসকাউন্ট', 'discount', 'পরিশোধ', 'পেমেন্ট', 'payment'];
const ROUTINE_WORDS = ['রুটিন', 'routine', 'হাজিরা', 'উপস্থিতি', 'attendance'];
const HELP_WORDS = ['কিভাবে', 'কীভাবে', 'কেমন করে', 'কেমনে', 'how'];
const RESULT_WORDS = ['রেজাল্ট', 'ফলাফল', 'result', 'নম্বর', 'মার্ক'];

export function classifyIntent(rawMessage, role) {
  const m = String(rawMessage || '').toLowerCase();
  const has = (words) => words.some((w) => m.includes(w));
  if (has(FEE_WORDS)) return { intent: 'fee' };
  if (m.includes('পরীক্ষা') && has(['রুটিন', 'routine'])) return { intent: 'exams' };
  if (has(ROUTINE_WORDS) || m.includes('ক্লাস কখন') || m.includes('ক্লাসের সময়')) return { intent: 'routine' };
  if (has(HELP_WORDS)) return { intent: 'help', topic: detectHelpTopic(m, role) };
  if (m.includes('বেতন')) {
    if (role === 'student') return { intent: 'fee' };
    return { intent: 'salary' };
  }
  if (m.includes('খাতা')) {
    if (role === 'teacher' || role === 'admin') return { intent: 'scripts' };
    return { intent: 'help', topic: 'khata' };
  }
  if (has(RESULT_WORDS)) {
    if (role === 'teacher') return { intent: 'scripts' };
    return { intent: 'results' };
  }
  if (m.includes('পরীক্ষা')) return { intent: 'exams' };
  if (m.includes('বই')) return { intent: 'books' };
  if (m.includes('রেকর্ড')) return { intent: 'recordings' };
  if (m.includes('লাইভ')) return { intent: 'live' };
  if (m.includes('সিলেবাস')) return { intent: 'syllabus' };
  if ((m.includes('শিক্ষার্থী') || m.includes('শিক্ষক')) && has(['কত', 'কতজন', 'সংখ্যা'])) return { intent: 'counts' };
  return { intent: 'unknown' };
}

function detectHelpTopic(m, role) {
  if (m.includes('খাতা')) return 'khata';
  if (m.includes('প্রশ্নপত্র')) return 'paper';
  if (m.includes('প্রশ্ন')) return role === 'teacher' ? 'questions' : 'exam';
  if (m.includes('বই')) return 'books';
  if (m.includes('রেকর্ড')) return 'recordings';
  if (m.includes('রেটিং')) return 'rating';
  if (m.includes('পাসওয়ার্ড')) return 'password';
  if (m.includes('বেতন')) return 'salary';
  if (m.includes('ফলাফল') || m.includes('রেজাল্ট')) return 'results';
  if (m.includes('লাইভ')) return 'live';
  if (m.includes('লক')) return 'lock';
  if (m.includes('আমদানি')) return 'import';
  if (m.includes('প্রকাশ')) return 'publish';
  if (m.includes('মোছ')) return 'purge';
  if (m.includes('পরীক্ষা')) return role === 'admin' ? 'examCreate' : 'exam';
  return role === 'teacher' ? 'scripts' : role === 'admin' ? 'examCreate' : 'exam';
}

// ---------- help knowledge base (per role, static Bengali text) ----------
export const HELP = {
  student: {
    exam: 'পরীক্ষা দিতে “পরীক্ষার প্রশ্ন” ট্যাবে যান — পরীক্ষার সময় হলে “পরীক্ষা দিন” বোতাম আসবে। সময় শেষ হলে উত্তর আপনা-আপনি জমা হয়ে যায়।',
    khata: 'খাতার প্রশ্নে “ছবি তুলুন” বা “গ্যালারি” বোতাম চাপুন — ছবি তুলে বড় করে দেখে নিন, ঠিক না হলে আবার তুলুন। জমা দেওয়ার আগে সব খাতার ছবি দিতে হবে।',
    results: '“আমার ফলাফল” অংশে প্রকাশিত ফলাফল দেখতে পাবেন — পরীক্ষার নাম, মোট নম্বর আর শিক্ষকের মতামত। ফলাফল প্রকাশ না হলে শুধু “জমা হয়েছে” দেখাবে।',
    books: '“বই ডাউনলোড” ট্যাবে আপনার বর্ষের বইগুলো পাবেন — বইয়ের নামের পাশে “ডাউনলোড” চাপলেই Google Drive থেকে ডাউনলোড শুরু হবে।',
    recordings: '“ক্লাস রেকর্ড” ট্যাবে কিতাব বেছে নিন — ওই কিতাবের ক্লাসের তারিখগুলো আসবে, “রেকর্ড দেখুন” চাপলে YouTube-এ ক্লাস খুলবে।',
    rating: 'ক্লাস রেকর্ডের পাশে “রেটিং দিন” চাপুন — ১ থেকে ৫ তারার মধ্যে দিন, চাইলে মতামতও লিখুন। এক ক্লাসে একবারই রেটিং দেওয়া যায়।',
    password: 'পাতার নিচে “পাসওয়ার্ড বদলান” থেকে বর্তমান পাসওয়ার্ড দিয়ে নতুন পাসওয়ার্ড বদলাতে পারবেন।',
    live: 'লাইভ ক্লাসের সময় (রাত ৯টা–১০টা) আপনার প্যানেলে “লাইভ ক্লাসে যোগ দিন” বোতাম আসবে — চাপলেই Google Meet-এ ক্লাস খুলবে।',
  },
  teacher: {
    scripts: '“খাতা দেখুন” ট্যাবে পরীক্ষা অনুযায়ী কার্ড দেখতে পাবেন — কার্ডে চাপলে ওই পরীক্ষার শিক্ষার্থীরা আসবে, শিক্ষার্থীর নামে চাপলে তার খাতা খুলবে।',
    mark: 'খাতার পাতায় টাইপ আর খাতার উত্তরে নম্বর দিন, চাইলে মতামত লিখুন — “সংরক্ষণ করুন” চাপলে নম্বর জমা হবে। টিক-মার্কের নম্বর আপনা-আপনি হয়।',
    questions: '“প্রশ্ন তৈরি করুন” ট্যাবে নিজের বিষয়ের প্রশ্ন লিখুন — প্রশ্ন ব্যাংকে জমা হবে, অফিস পরে পরীক্ষায় বসাবে। অন্য বিষয়ের প্রশ্ন লেখা যায় না।',
    paper: '“প্রশ্ন তৈরি করুন” ট্যাবে উপরে পরীক্ষা, বর্ষ আর বিষয় বেছে পুরো প্রশ্নপত্র লিখুন — “অফিসে পাঠান” চাপলে খসড়া হিসেবে অফিসে যাবে; অফিস সময় ঠিক করে প্রকাশ করলে শিক্ষার্থীরা দেখবে।',
    syllabus: '“পরীক্ষার সিলেবাস” ট্যাবে নিজের বিষয়ের পরীক্ষাগুলো পাবেন — প্রত্যেকটার নিচে অধ্যায় (থেকে–পর্যন্ত) আর পৃষ্ঠা দিয়ে জমা দিন।',
    salary: '“আমার বেতন” ট্যাবে চলতি মাসের বকেয়া ক্লাস আর মোট টাকা দেখতে পাবেন — বেতন = আপনার ক্লাসের রেকর্ডের সংখ্যা × প্রতি ক্লাসের হার। পরিশোধ হওয়া বেতন নিচে তারিখ অনুযায়ী থাকে।',
    live: '“লাইভ ক্লাস” ট্যাবে আপনি যে বর্ষগুলোতে ক্লাস করেন, সেই বর্ষগুলোর Meet লিংক পাবেন।',
    ratings: '“ক্লাস রেটিং” ট্যাবে আপনার ক্লাসগুলোর রেটিং দেখতে পাবেন — কোন ক্লাসে কত তারা, শিক্ষার্থীরা কী মতামত দিয়েছে।',
  },
  admin: {
    examCreate: '“পরীক্ষা” ট্যাবে “নতুন পরীক্ষা” থেকে নাম, ধরণ, বিষয়, বর্ষ, তারিখ-সময় আর নম্বর দিন — তারপর প্রশ্ন যোগ করুন (Excel আপলোড বা হাতে লেখা)।',
    import: '“শিক্ষার্থী আমদানি” ট্যাবে Excel ফাইল আপলোড করুন — নতুন শিক্ষার্থীর অ্যাকাউন্ট পাসওয়ার্ড ছাড়া হবে, তারা প্রথম লগইনে নিজে পাসওয়ার্ড তৈরি করবে।',
    books: '“বই ডাউনলোড” ট্যাবে বই যোগ/বদল/মোছা যায় — নাম, বর্ষ আর Google Drive লিংক দিন; Excel দিয়েও আমদানি করা যায়।',
    recordings: '“ক্লাস রেকর্ড” ট্যাবে রেকর্ড যোগ/বদল/মোছা যায় — কিতাব, বর্ষ, ক্লাসের তারিখ আর YouTube লিংক দিন; Excel দিয়েও আমদানি করা যায়।',
    publish: '“ফলাফল” ট্যাবে পরীক্ষা বেছে ফলাফল প্রকাশ করুন — এখনই প্রকাশ করা যায়, বা প্রকাশের সময় ঠিক করা যায়। প্রকাশের আগে শিক্ষার্থীরা নম্বর দেখবে না।',
    lock: 'পরীক্ষার সব খাতা দেখা শেষ হলে “নম্বর লক” করুন — লক হলে শিক্ষক আর নম্বর বদলাতে পারবেন না; অফিস চাইলে পরে আনলক করতে পারে। শ্রেণির ফলাফল থেকে পুরো বর্ষের এক ধরণের সব পরীক্ষা একসাথে লক করা যায়।',
    salary: '“শিক্ষকের বেতন” ট্যাবে শিক্ষক আর তারিখ বেছে ক্লাসের তালিকা দেখুন — “Paid করুন” চাপলে পেমেন্ট জমা হবে আর শিক্ষককে ইমেইল যাবে (ইমেইল দেওয়া থাকলে)। একই সময়ের পেমেন্ট দুবার করা যায় না।',
    live: '“লাইভ ক্লাস লিংক” ট্যাবে প্রত্যেক বর্ষের Google Meet লিংক দিন — ওই বর্ষের শিক্ষার্থী আর শিক্ষক তাদের প্যানেলে লিংক পাবেন।',
    purge: 'তথ্য মোছার বোতাম আছে — ৩০ দিনের বেশি পুরোনো খাতার ছবি আর ১ বছরের বেশি পুরোনো পরীক্ষার তথ্য মোছা যায়। অ্যাকাউন্ট, বই আর রেকর্ড কখনো মোছে না।',
    users: '“ব্যবহারকারী” ট্যাবে ছাত্র-শিক্ষক-অ্যাডমিনের অ্যাকাউন্ট দেখা যায় — নতুন বানানো, পাসওয়ার্ড মোছা, শিক্ষকের বিষয় আর বর্ষ ঠিক করা যায় এখান থেকে।',
  },
};

export function helpText(role, topic) {
  const kb = HELP[role] || HELP.student;
  return kb[topic] || kb.exam || Object.values(kb)[0];
}

// ---------- role-scoped read-only fetchers ----------
// Every fetcher binds ONLY the caller's own id/subjects/year — a student
// asking about another student, or a teacher about another teacher, gets
// facts about the caller only. The model never sees anyone else's rows.
async function fetchCounts(env) {
  const byYear = await env.EXAM_DB.prepare(
    `SELECT year, COUNT(*) AS n FROM users WHERE role = 'student' GROUP BY year`
  ).all();
  const teachers = await env.EXAM_DB.prepare(
    `SELECT COUNT(*) AS n FROM users WHERE role = 'teacher'`
  ).first();
  const parts = [];
  let total = 0;
  for (const r of (byYear.results || []).sort((a, b) => String(a.year).localeCompare(String(b.year), 'bn'))) {
    total += r.n;
    parts.push(`${r.year} ${bn(r.n)} জন`);
  }
  return `মোট শিক্ষার্থী: ${bn(total)} জন (${parts.join(', ') || 'কেউ নেই'})। শিক্ষক: ${bn(teachers ? teachers.n : 0)} জন।`;
}

async function fetchMyResults(env, user) {
  const rows = await env.EXAM_DB.prepare(
    `SELECT at.id AS attempt_id, at.status, at.total_marks, at.submitted_at,
            e.id AS exam_id, e.title, e.type, e.subject, e.published, e.publish_at,
            e.marks_mcq, e.marks_typed, e.marks_khata, e.req_mcq, e.req_typed, e.req_khata
     FROM attempts at JOIN exams e ON e.id = at.exam_id
     WHERE at.student_id = ? AND at.status IN ('submitted','marked')
     ORDER BY at.submitted_at DESC`
  ).bind(user.id).all();
  const lines = [];
  for (const r of (rows.results || []).slice(0, 5)) {
    if (!isPublished(r)) continue;
    const qs = await env.EXAM_DB.prepare(
      `SELECT type, COUNT(*) AS n FROM questions WHERE exam_id = ? GROUP BY type`
    ).bind(r.exam_id).all();
    const avail = { mcq: 0, typed: 0, khata: 0 };
    for (const q of qs.results || []) avail[q.type] = q.n;
    lines.push(`${r.title} (${r.type}): ${bn(r.total_marks)}/${bn(examTotal(r, avail).total)}`);
  }
  return lines.length ? `প্রকাশিত ফলাফল:\n- ${lines.join('\n- ')}` : 'এখনো কোনো প্রকাশিত ফলাফল নেই।';
}

async function fetchMyScripts(env, user) {
  const subjects = teacherSubjects(user);
  if (!subjects.length) return 'আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।';
  const ph = subjects.map(() => '?').join(',');
  const rows = await env.EXAM_DB.prepare(
    `SELECT at.id AS attempt_id, at.status, at.total_marks, at.submitted_at,
            u.id AS student_id, u.name AS student_name,
            e.id AS exam_id, e.title AS exam_title, e.type AS exam_type, e.subject AS exam_subject,
            e.marks_typed, e.marks_khata, e.marks_locked,
            (SELECT COUNT(*) FROM answers an JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type IN ('typed','khata')) AS written_total,
            (SELECT COUNT(*) FROM answers an JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type IN ('typed','khata') AND an.marks IS NOT NULL) AS written_marked
     FROM attempts at
     JOIN users u ON u.id = at.student_id
     JOIN exams e ON e.id = at.exam_id
     WHERE e.subject IN (${ph}) AND at.status IN ('submitted','marked')
     ORDER BY at.submitted_at DESC`
  ).bind(...subjects).all();
  const byExam = new Map();
  for (const r of (rows.results || [])) {
    const e = byExam.get(r.exam_id) || { title: r.exam_title, subject: r.exam_subject, total: 0, marked: 0 };
    e.total++;
    if (r.status === 'marked') e.marked++;
    byExam.set(r.exam_id, e);
  }
  if (!byExam.size) return 'আপনার বিষয়ের কোনো খাতা এখনো জমা হয়নি।';
  const lines = [...byExam.values()].map((e) => `${e.title} (${e.subject}): জমা ${bn(e.total)} জন, দেখা ${bn(e.marked)} জন, বাকি ${bn(e.total - e.marked)} জন`);
  return `আপনার খাতা:\n- ${lines.join('\n- ')}`;
}

async function fetchResultsSummary(env) {
  const rows = await env.EXAM_DB.prepare(
    `SELECT e.*, (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'mcq') AS n_mcq,
            (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'typed') AS n_typed,
            (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'khata') AS n_khata,
            (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id) AS n_attempts,
            (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id AND status IN ('submitted','marked')) AS n_submitted
     FROM exams e ORDER BY e.start_at DESC`
  ).all();
  const lines = (rows.results || [])
    .filter((e) => e.status !== 'draft')
    .slice(0, 8)
    .map((e) => `${e.title} (${e.type}, ${e.subject}): জমা ${bn(e.n_submitted)} জন, মোট চেষ্টা ${bn(e.n_attempts)} জন, ফলাফল ${e.published ? 'প্রকাশিত' : 'অপ্রকাশিত'}`);
  return lines.length ? `পরীক্ষার ফলাফলের সারাংশ:\n- ${lines.join('\n- ')}` : 'এখনো কোনো পরীক্ষা নেই।';
}

async function fetchMySalary(env, user) {
  const m = currentDhakaMonth();
  const d = await salaryDetail(env.EXAM_DB, user.id, m.start, m.end);
  if (!d) return 'বেতনের তথ্য পাওয়া যায়নি — অফিসকে জানান।';
  const rate = teacherRate(user);
  const last = d.payments && d.payments[0]
    ? `সর্বশেষ পেমেন্ট: ${d.payments[0].period_start} – ${d.payments[0].period_end}, ৳${bn(d.payments[0].total)}।`
    : 'এখনো কোনো পেমেন্ট হয়নি।';
  if (d.unpaid_total.count === 0 && d.payments.length === 0) return 'এখনো আপনার কোনো ক্লাসের রেকর্ড নেই — বেতনের হিসাব শুরু হয়নি।';
  return `আপনার বেতন (প্রতি ক্লাস ৳${bn(rate)}):\n- চলতি মাস (${m.month}): বকেয়া ${bn(d.unpaid_count)}টি ক্লাস, মোট ৳${bn(d.total)}।\n- মোট বকেয়া: ${bn(d.unpaid_total.count)}টি ক্লাস, ৳${bn(d.unpaid_total.amount)}।\n- ${last}`;
}

async function fetchSalarySummary(env) {
  const teachers = await env.EXAM_DB.prepare(
    `SELECT id, name, role, per_class_rate FROM users WHERE role = 'teacher' ORDER BY name`
  ).all();
  const lines = [];
  for (const t of (teachers.results || []).slice(0, 10)) {
    const d = await salaryDetail(env.EXAM_DB, t.id, '2026-01-01', '2027-12-31');
    if (!d) continue;
    lines.push(`${t.name}: বকেয়া ${bn(d.unpaid_total.count)}টি ক্লাস (৳${bn(d.unpaid_total.amount)})`);
  }
  return lines.length ? `শিক্ষকদের বেতনের সারাংশ (বকেয়া):\n- ${lines.join('\n- ')}` : 'এখনো কোনো শিক্ষক নেই।';
}

async function fetchExams(env, user) {
  const today = todayDhaka();
  let rows;
  if (user.role === 'student') {
    rows = await env.EXAM_DB.prepare(
      `SELECT e.*, at.id AS attempt_id, at.status AS attempt_status, at.total_marks AS attempt_total
       FROM exams e
       LEFT JOIN attempts at ON at.exam_id = e.id AND at.student_id = ?
       WHERE e.year = ? AND e.status = 'published' ORDER BY e.start_at DESC`
    ).bind(user.id, user.year || '১ম বর্ষ').all();
  } else if (user.role === 'teacher') {
    const subjects = teacherSubjects(user);
    if (!subjects.length) return 'আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।';
    const ph = subjects.map(() => '?').join(',');
    rows = await env.EXAM_DB.prepare(
      `SELECT id, title, type, subject, start_at, end_at, published, publish_at, syllabus FROM exams WHERE subject IN (${ph}) AND status = 'published' ORDER BY start_at DESC`
    ).bind(...subjects).all();
  } else {
    rows = await env.EXAM_DB.prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'mcq') AS n_mcq,
              (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'typed') AS n_typed,
              (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'khata') AS n_khata,
              (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id) AS n_attempts,
              (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id AND status IN ('submitted','marked')) AS n_submitted
       FROM exams e ORDER BY e.start_at DESC`
    ).all();
  }
  const upcoming = (rows.results || [])
    .filter((e) => e.status !== 'draft' && String(e.start_at || '').slice(0, 10) >= today)
    .sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)))
    .slice(0, 6);
  const todays = upcoming.filter((e) => String(e.start_at || '').slice(0, 10) === today);
  if (!upcoming.length) return 'আগামী কোনো পরীক্ষা ঠিক করা হয়নি।';
  const fmt = (e) => `${e.title} (${e.type}, ${e.subject}): ${String(e.start_at).slice(0, 10)}`;
  return `${todays.length ? `আজকের পরীক্ষা:\n- ${todays.map(fmt).join('\n- ')}\n` : ''}আগামী পরীক্ষা:\n- ${upcoming.map(fmt).join('\n- ')}`;
}

async function fetchBooks(env, user) {
  if (user.role === 'student') {
    const y = yearTextToInt(user.year);
    if (!y) return 'আপনার বর্ষ ঠিক করা হয়নি — অফিসকে জানান।';
    const rows = await env.EXAM_DB.prepare(
      `SELECT * FROM books WHERE year = ? ORDER BY sort_order, title`
    ).bind(y).all();
    const titles = (rows.results || []).map((b) => b.title);
    return titles.length ? `আপনার বর্ষের বই (${bn(titles.length)}টি): ${titles.slice(0, 15).join(', ')}।` : 'আপনার বর্ষের কোনো বই এখনো দেওয়া হয়নি।';
  }
  const rows = await env.EXAM_DB.prepare(
    `SELECT * FROM books ORDER BY year, sort_order, title`
  ).all();
  const byYear = new Map();
  for (const b of (rows.results || [])) {
    byYear.set(b.year, (byYear.get(b.year) || 0) + 1);
  }
  if (!byYear.size) return 'এখনো কোনো বই দেওয়া হয়নি।';
  const parts = [...byYear.entries()].sort((a, b) => a[0] - b[0]).map(([y, n]) => `${bn(y)}ম বর্ষ: ${bn(n)}টি`);
  return `মোট বই: ${bn((rows.results || []).length)}টি (${parts.join(', ')})।`;
}

async function fetchRecordings(env, user) {
  if (user.role === 'student') {
    const y = yearTextToInt(user.year);
    if (!y) return 'আপনার বর্ষ ঠিক করা হয়নি — অফিসকে জানান।';
    const rows = await env.EXAM_DB.prepare(
      `SELECT * FROM recordings WHERE year = ? ORDER BY class_date DESC`
    ).bind(y).all();
    const byBook = new Map();
    for (const r of (rows.results || [])) {
      const b = byBook.get(r.book) || { n: 0, last: r.class_date };
      b.n++;
      byBook.set(r.book, b);
    }
    if (!byBook.size) return 'আপনার বর্ষের কোনো ক্লাস রেকর্ড এখনো দেওয়া হয়নি।';
    const lines = [...byBook.entries()].slice(0, 8).map(([book, v]) => `${book}: ${bn(v.n)}টি ক্লাস, সর্বশেষ ${v.last}`);
    return `আপনার বর্ষের ক্লাস রেকর্ড:\n- ${lines.join('\n- ')}`;
  }
  const rows = await env.EXAM_DB.prepare(
    `SELECT * FROM recordings ORDER BY class_date DESC LIMIT 20`
  ).all();
  const list = rows.results || [];
  if (!list.length) return 'এখনো কোনো ক্লাস রেকর্ড দেওয়া হয়নি।';
  const byBook = new Map();
  for (const r of list) byBook.set(r.book, (byBook.get(r.book) || 0) + 1);
  return `মোট রেকর্ড: ${bn(list.length)}টি (সর্বশেষ ২০টির মধ্যে): ${[...byBook.entries()].slice(0, 6).map(([b, n]) => `${b} ${bn(n)}টি`).join(', ')}।`;
}

async function fetchLive(env, user) {
  const rows = await env.EXAM_DB.prepare(
    `SELECT year, meet_link FROM live_class_links ORDER BY year`
  ).all();
  const links = new Map((rows.results || []).map((r) => [r.year, r.meet_link]));
  let years = [];
  if (user.role === 'student') {
    const y = yearTextToInt(user.year);
    years = y ? [y] : [];
  } else if (user.role === 'teacher') {
    years = parseTeachingYears(user.teaching_years);
  } else {
    years = [1, 2, 3, 4, 5];
  }
  const lines = years.filter((y) => links.has(y)).map((y) => `${bn(y)}ম বর্ষ: লিংক দেওয়া আছে`);
  if (!lines.length) return 'লাইভ ক্লাসের লিংক এখনো সেট করা হয়নি — অফিসে যোগাযোগ করুন।';
  return `লাইভ ক্লাসের লিংক:\n- ${lines.join('\n- ')}`;
}

async function fetchSyllabus(env, user) {
  let rows;
  if (user.role === 'student') {
    rows = await env.EXAM_DB.prepare(
      `SELECT e.*, at.id AS attempt_id, at.status AS attempt_status, at.total_marks AS attempt_total
       FROM exams e
       LEFT JOIN attempts at ON at.exam_id = e.id AND at.student_id = ?
       WHERE e.year = ? AND e.status = 'published' ORDER BY e.start_at DESC`
    ).bind(user.id, user.year || '১ম বর্ষ').all();
  } else if (user.role === 'teacher') {
    const subjects = teacherSubjects(user);
    if (!subjects.length) return 'আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।';
    const ph = subjects.map(() => '?').join(',');
    rows = await env.EXAM_DB.prepare(
      `SELECT id, title, type, subject, start_at, end_at, published, publish_at, syllabus FROM exams WHERE subject IN (${ph}) AND status = 'published' ORDER BY start_at DESC`
    ).bind(...subjects).all();
  } else {
    rows = await env.EXAM_DB.prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'mcq') AS n_mcq,
              (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'typed') AS n_typed,
              (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'khata') AS n_khata,
              (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id) AS n_attempts,
              (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id AND status IN ('submitted','marked')) AS n_submitted
       FROM exams e ORDER BY e.start_at DESC`
    ).all();
  }
  const withSyl = [];
  const withoutSyl = [];
  for (const e of (rows.results || [])) {
    if (e.status === 'draft') continue;
    const s = parseSyllabus(e.syllabus);
    if (s) {
      const ch = s.from_chapter && s.to_chapter ? `${s.from_chapter} – ${s.to_chapter}` : '';
      const pg = s.pages_from && s.pages_to ? `, পৃষ্ঠা ${bn(s.pages_from)}–${bn(s.pages_to)}` : '';
      withSyl.push(`${e.title}: ${ch}${pg}`);
    } else {
      withoutSyl.push(e.title);
    }
  }
  if (!withSyl.length) return 'এখনো কোনো পরীক্ষার সিলেবাস দেওয়া হয়নি।';
  return `সিলেবাস দেওয়া আছে:\n- ${withSyl.slice(0, 6).join('\n- ')}${withoutSyl.length ? `\nসিলেবাস এখনো দেওয়া হয়নি: ${withoutSyl.slice(0, 4).join(', ')}।` : ''}`;
}

// One entry point: intent -> facts string (Bengali). Returns '' when the
// intent has no facts to give the model (the caller then uses the
// unknown-answer fallback).
export async function fetchContext(env, user, intent) {
  switch (intent) {
    case 'counts': return fetchCounts(env);
    case 'results': return user.role === 'admin' ? fetchResultsSummary(env) : fetchMyResults(env, user);
    case 'scripts': return user.role === 'admin' ? fetchResultsSummary(env) : fetchMyScripts(env, user);
    case 'salary': return user.role === 'admin' ? fetchSalarySummary(env) : fetchMySalary(env, user);
    case 'exams': return fetchExams(env, user);
    case 'books': return fetchBooks(env, user);
    case 'recordings': return fetchRecordings(env, user);
    case 'live': return fetchLive(env, user);
    case 'syllabus': return fetchSyllabus(env, user);
    default: return '';
  }
}

// ---------- model call ----------
const ROLE_BN = { student: 'শিক্ষার্থী', teacher: 'শিক্ষক', admin: 'অ্যাডমিন' };

export const SYSTEM_PROMPT = `তুমি তলাবা ক্যাম্পাস (ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশের পরীক্ষার অ্যাপ)-এর AI সহকারী। তুমি শুধু বাংলা অক্ষরে (বাংলা স্ক্রিপ্টে) উত্তর দেবে, ছোট করে, সরাসরি।
নিয়ম:
- শুধু নিচে দেওয়া তথ্য দিয়েই উত্তর দাও। তথ্যে নেই এমন কিছু — ফি, তারিখ, শিক্ষক, নম্বর, নিয়ম — কখনো আন্দাজে বোলো না।
- ফি, ছাড়, পরিশোধের হিসাব বা ক্লাস রুটিন জানতে চাইলে এই উত্তরটাই দাও: "${EDUFY_REDIRECT}"
- অন্য কারো তথ্য (অন্য শিক্ষার্থীর ফলাফল, অন্য শিক্ষকের বেতন) কখনো দিয়ো না।
- টেবিল, কলাম, SQL বা সিস্টেমের ভেতরের কথা কখনো বলো না।
- উত্তর জানা না থাকলে ঠিক এটাই বলো: "এটার উত্তর আমি পারছি না।"`;

export function buildMessages(user, message, facts) {
  const roleBn = ROLE_BN[user.role] || user.role;
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `ব্যবহারকারী: ${user.name} (${roleBn}${user.year ? ', ' + user.year : ''})\n\nপ্রশ্ন: ${message}\n\nতথ্য:\n${facts}`,
    },
  ];
}

// Main entry: classify -> deterministic answers first, model only for
// data intents with fetched facts. Returns { answer, via } where via is
// 'redirect' | 'help' | 'ai' | 'unknown' | 'no-ai' (for tests + logs).
export async function answerQuestion(env, user, message) {
  const c = classifyIntent(message, user.role);
  if (c.intent === 'fee' || c.intent === 'routine') {
    return { answer: EDUFY_REDIRECT, via: 'redirect' };
  }
  if (c.intent === 'help') {
    return { answer: helpText(user.role, c.topic), via: 'help' };
  }
  if (c.intent === 'books' && user.role === 'teacher') {
    return { answer: NO_BOOKS_TEACHER, via: 'redirect' };
  }
  if (c.intent === 'recordings' && user.role === 'teacher') {
    return { answer: NO_RECORDINGS_TEACHER, via: 'redirect' };
  }
  if (c.intent === 'unknown') {
    return { answer: UNKNOWN_ANSWER, via: 'unknown' };
  }
  const facts = await fetchContext(env, user, c.intent);
  if (!facts) return { answer: UNKNOWN_ANSWER, via: 'unknown' };
  if (!env.AI || typeof env.AI.run !== 'function') {
    return { answer: NO_AI_MESSAGE, via: 'no-ai' };
  }
  let res;
  try {
    res = await env.AI.run(ASSISTANT_MODEL, {
      messages: buildMessages(user, message, facts),
      max_tokens: 512,
    });
  } catch {
    return { answer: UNKNOWN_ANSWER, via: 'unknown' };
  }
  const text = String((res && res.response) || '').trim().slice(0, 2000);
  if (!text) return { answer: UNKNOWN_ANSWER, via: 'unknown' };
  return { answer: text, via: 'ai' };
}

// Thin handler shared by the endpoint: auth + body validation.
// Exported so the mock harness can drive the exact same path.
export async function handleChat(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student', 'teacher', 'admin']);
  if (a.response) return a.response;
  const d = await body(request);
  const message = typeof d?.message === 'string' ? d.message.trim() : '';
  if (!message) return error('প্রশ্ন লিখুন।', 400);
  if (message.length > MAX_MESSAGE_CHARS) {
    return error('প্রশ্নটি অনেক বড় — ৫০০ অক্ষরের মধ্যে লিখুন।', 400);
  }
  const out = await answerQuestion(env, a.user, message);
  return json({ ok: true, answer: out.answer });
}
