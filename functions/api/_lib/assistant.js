// IOMBD Exam App — AI সহকারী (তলাবা ক্যাম্পাসের ভেতরের চ্যাট সহকারী).
// ChatGPT/Edufy-র মতো: ব্যবহারকারী নিজের প্যানেলে প্রশ্ন লেখে, সহকারী
// ডাটাবেজ থেকে শুধু তার দেখার মতো তথ্য পড়ে বাংলায় উত্তর দেয়।
//
// নিরাপত্তার নকশা (ইচ্ছে করেই):
// - AI কখনো SQL বানায় না, পুরো ডাটাবেজও দেখে না — কোডে আগে থেকে লেখা
//   নিরাপদ প্রশ্নগুলোই শুধু চলে (fetchContext), আর AI শুধু সেই তথ্যগুলো
//   পায়। তাই এক রোলের তথ্য অন্য রোলে যাওয়ার পথ নেই।
// - ব্যক্তিগত ফি / ছাড় / পরিশোধের হিসাব আর হাজিরার প্রশ্নে AI-কে ডাকাই
//   হয় না — সরাসরি Edufy-তে পাঠিয়ে দেওয়ার লেখাটা ফেরত যায় (নাজরিন,
//   ২০২৬-১২-০৭)। ফি-র তথ্য আমাদের অ্যাপে নেই-ই, তাই আন্দাজে বলার
//   সুযোগ নেই। কোর্সের ফি-র তালিকা (ওয়েবসাইটে যা ছাপা আছে) আলাদা —
//   সেটা ওয়েবসাইট-জ্ঞানভাণ্ডার থেকে সরাসরি উত্তর যায় (২০২৬-১২-০৮)।
// - ক্লাস রুটিনের প্রশ্নে Edufy-তে পাঠানো হয় না — আজকের ক্লাস /
//   সাপ্তাহিক রুটিন নিচের STATIC টেবিল (WEEKLY_ROUTINE) থেকে উত্তর
//   যায় (নাজরিন, ২০২৬-১২-০৮)। হাজিরা এখনো Edufy-তেই পাঠানো হয়।
// - প্যানেলের বাইরের প্রশ্নে (বা অন্যের তথ্য চাইলে) WhatsApp-এ
//   যোগাযোগের লেখাটা ফেরত যায় — AI-কে ডাকাই হয় না, তাই আন্দাজে
//   উত্তর আসার সুযোগ নেই।
// - শুধু পড়ে, কিছু বদলায় না — কোনো INSERT/UPDATE/DELETE এখানে নেই।
// - চ্যাটের ইতিহাস সংরক্ষণ করা হয় না (v1 stateless) — প্রতিটা প্রশ্ন
//   আলাদা।
//
// মডেল: Cloudflare Workers AI — '@cf/meta/llama-3.1-8b-instruct'।
// Pages প্রজেক্টে `AI` নামে Workers AI binding লাগে (Cloudflare
// ড্যাশবোর্ড → Pages → iombd-website → Settings → Functions →
// Bindings → Add binding → Workers AI, Variable name `AI`)। API key
// লাগে না; ফ্রি টায়ারে দিনে ১০,০০০ নিউরন। binding না থাকলে, বা
// মডেলের ডাক ব্যর্থ হলে, তথ্য থাকলে সেই তথ্যটাই সরাসরি উত্তর
// হিসেবে ফেরত যায় — WhatsApp-এ যোগাযোগের লেখাটা শুধু তখনই, যখন
// দেওয়ার মতো তথ্যই নেই। (ফিক্স ২০২৬-১২-০৮: লাইভে মডেলের ডাক ব্যর্থ
// হয়ে "পারছি না" আসছিল, অথচ বইয়ের তথ্য ছিল।)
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
export const UNKNOWN_ANSWER = 'এটার উত্তর জানতে আপনি WhatsApp-এ যোগাযোগ করুন: https://wa.me/8801647399303';
export const NO_AI_MESSAGE = 'AI সহকারী এখনো চালু হয়নি — অফিসে যোগাযোগ করুন (০১৬৪৭-৩৯৯৩০৩)।';
export const NO_BOOKS_TEACHER = 'শিক্ষকদের জন্য বই ডাউনলোড নেই — বই শুধু ছাত্র আর অফিসের জন্য।';
export const NO_RECORDINGS_TEACHER = 'শিক্ষকদের জন্য ক্লাস রেকর্ড নেই — রেকর্ড শুধু ছাত্র আর অফিসের জন্য।';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
function bn(n) {
  return String(n ?? '').replace(/\d/g, (d) => BN_DIGITS[+d]);
}
// Dhaka date 'YYYY-MM-DD' (class dates + exam dates are Dhaka dates).
// `now` is injectable so tests can fix "today" (see mock-assistant).
function todayDhaka(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}
// Dhaka day of week: 0=রবি … 6=শনি (JS getDay numbering).
function dhakaWeekday(now = new Date()) {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Dhaka', weekday: 'short' }).format(now);
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[wd];
}
const WEEKDAY_BN = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];

// ---------- intent ----------
// Keyword routing (Bengali + English). Order matters: fee/routine
// redirects are checked FIRST so they can never fall through to a data
// intent; 'পরীক্ষার রুটিন' is the app's exam routine (answerable), while
// plain 'রুটিন' is the class routine (Edufy — redirect).
// ---------- intent ----------
// Keyword routing (Bengali + English). Order matters: the website KB is
// checked FIRST (it is open to all roles), then fee/personal-fee
// redirects, then 'পরীক্ষার রুটিন' (the app's exam routine), then
// attendance (Edufy — redirect), then the 'অন্য' guard, identity,
// today's class / weekly routine (static table), help, and the data
// intents. A 'পরীক্ষা' question must never be swallowed by the
// today/website checks — the today triggers always need a class word,
// and the website syllabus trigger excludes 'পরীক্ষা'.
const FEE_WORDS = ['ফি', 'fee', 'ছাড়', 'ডিসকাউন্ট', 'discount', 'পরিশোধ', 'পেমেন্ট', 'payment'];
// হাজিরা / উপস্থিতি — Edufy-র কাজ, এখনো পাঠিয়ে দেওয়া হয়। ক্লাস
// রুটিন আর এখানে নেই — সেটা নিচের STATIC টেবিল থেকে উত্তর যায়।
const ATTENDANCE_WORDS = ['হাজিরা', 'উপস্থিতি', 'attendance'];
// পরিচয় — শুধু "আমার/আমি" দিয়ে শুরু হওয়া প্রশ্ন। খালি 'নাম' নয়:
// "শিক্ষকের নাম কি?"-তে 'আমার' নেই, তাই ওটা পরিচয় নয়, unknown-ই
// থাকবে (নিজের নাম অন্যের প্রশ্নে দেওয়া যাবে না)।
const IDENTITY_WORDS = ['আমার নাম', 'আমি কে', 'আমার পরিচয়', 'আমার রোল', 'আমার আইডি', 'আমার বর্ষ', 'my name', 'who am i', 'my id', 'my roll', 'my role'];
// পরিচয়-শব্দের পাশে অন্য বিষয়ের শব্দ থাকলে ওই বিষয়টাই জিতবে —
// যেমন "আমার বর্ষের বই" বইয়ের প্রশ্ন, পরিচয়ের নয়।
const IDENTITY_BLOCKERS = ['পরীক্ষা', 'বই', 'রেকর্ড', 'লাইভ', 'ফলাফল', 'রেজাল্ট', 'খাতা', 'সিলেবাস', 'বেতন'];
// লাইভ লিংক — 'লাইভ' শব্দ ছাড়াও "ক্লাসে লিংকটা দাও" / "মিট লিংক
// দাও" ধরতে: লিংকের শব্দ + ক্লাসের শব্দ একসাথে থাকলেই লাইভ।
const LINK_WORDS = ['লিংক', 'link', 'মিট', 'meet'];
const CLASS_WORDS = ['ক্লাস', 'লাইভ', 'মিট', 'meet'];
const HELP_WORDS = ['কিভাবে', 'কীভাবে', 'কেমন করে', 'কেমনে', 'how'];
const RESULT_WORDS = ['রেজাল্ট', 'ফলাফল', 'result', 'নম্বর', 'মার্ক'];
// 'অন্য' + তথ্যের শব্দ — অন্যের তথ্য চাওয়া (ছাত্র/শিক্ষকের জন্য)।
// অ্যাডমিনের জন্য নয় — অ্যাডমিন অন্যের তথ্যও জিজ্ঞেস করতে পারে।
const OTHER_DATA_WORDS = ['বেতন', 'ফলাফল', 'রেজাল্ট', 'খাতা', 'নম্বর', 'মার্ক', 'salary', 'result', 'marks'];
// আজকের ক্লাস / সাপ্তাহিক রুটিন — 'আজ'/'আজকে' একা নয়, সঙ্গে ক্লাসের
// শব্দ থাকতে হবে ("আজকে আমার কি পরীক্ষা?" পরীক্ষার প্রশ্নই থাকবে)।
const TODAY_DAY_WORDS = ['আজ', 'আজকে', 'আজকের', 'today'];
const TODAY_CLASS_WORDS = ['ক্লাস', 'class'];
const TODAY_PHRASES = ['ক্লাস কখন', 'ক্লাসের সময়', 'what time is class', 'when is class'];
const WEEK_WORDS = ['রুটিন', 'routine'];

// ---------- সাপ্তাহিক ক্লাস রুটিন — STATIC (২০২৬-১২-০৮) ----------
// উৎস: Edufy রুটিন (শনি–বৃহ, রাত ৯টা–১০টা; শুক্রবার ছুটি)। ২০২৭-এর
// রুটিন ঠিক হলে (জানুয়ারি ২০২৭) এই টেবিলটাই বদলাতে হবে — D1-তে
// কিছু নেই, কোডেই লেখা। day: 0=রবি, 1=সোম, 2=মঙ্গল, 3=বুধ,
// 4=বৃহস্পতি, 6=শনি। শুক্রবার (5) ক্লাস নেই।
const WEEKLY_ROUTINE = {
  1: {
    6: { book: 'এসো আরবী শিখি', teacher: 'নাঈমুল ইসলাম' },
    0: { book: 'এসো নাহব শিখি ও শরহে মিয়াতে আমেল', teacher: 'নাঈমুল ইসলাম' },
    1: { book: 'আত-তামরীনুল কিতাবী', teacher: 'নাঈমুল ইসলাম' },
    2: { book: 'এসো উর্দূ শিখি ও তালীমুল ইসলাম', teacher: 'কারীনুল ইসলাম কাসেমী' },
    3: { book: 'মীযান ও মুনশাইব ও ছফওয়াতুল মাছাদির', teacher: 'জুনাইদ আল হায়দার' },
    4: { book: 'এসো ফিক্বহ শিখি ও আল ফিকহুল মুয়াস্সার', teacher: 'সুহাইল আহমাদ' },
  },
  2: {
    6: { book: 'কুদুরী', teacher: 'জুনাইদ আল হায়দার' },
    0: { book: 'সহজ নাহ্-বেমীর', teacher: 'হাম্মাদ ইবনে ইউনুস' },
    1: { book: 'তারিখুল ইসলাম ও আল ফিকহুল মুয়াস্সার', teacher: 'কারীনুল ইসলাম কাসেমী' },
    2: { book: 'হেদায়াতুন নাহু', teacher: 'মাসুদুর রহমান মাদানী' },
    3: { book: 'এসো ছরফ শিখি', teacher: 'সুলতান মাহমুদ' },
    4: { book: 'এসো আরবী শিখি ৩য় খণ্ড ও কাসাসুন নাবিয়্যিন', teacher: 'নাঈমুল ইসলাম' },
  },
  3: {
    6: { book: 'কাফিয়া ও এসো ছরফ শিখি', teacher: 'কারীনুল ইসলাম কাসেমী' },
    0: { book: 'শরহে বেকায়া', teacher: 'সুলতান মাহমুদ' },
    1: { book: 'এসো বালাগাত শিখি ও যাদুত তালিবিন', teacher: 'সুহাইল আহমাদ' },
    2: { book: 'হেদায়া', teacher: 'জুনাইদ আল হায়দার' },
    3: { book: 'কুরআন তরজমা', teacher: 'মাসুদুর রহমান মাদানী' },
    4: { book: 'উসূলুশ শাশী ও মাবাদীউল উসুল', teacher: 'জুনাইদ আল হায়দার' },
  },
};

// রুটিনের কিতাবের নাম আর অ্যাপের বিষয়ের নাম একই উৎসের — তাই
// মিলটা হুবহু (স্পেস/হাইফেন/দাঁড়ি সরিয়ে) হতে হবে। আংশিক মিল
// (substring) নেওয়া হয় না: 'এসো ছরফ শিখি' (সুলতান, ২য় বর্ষ বুধ)
// কারীনুলের 'কাফিয়া ও এসো ছরফ শিখি'-র ভেতরে আছে — আংশিক মিল নিলে
// কারীনুলের বুধবারে ভুল ক্লাস দেখাতো।
function normSubject(s) {
  return String(s || '').toLowerCase().replace(/[\s\-–—।.,()]+/g, '');
}
function subjectMatches(subject, book) {
  const a = normSubject(subject);
  const b = normSubject(book);
  return !!a && !!b && a === b;
}

// ---------- ওয়েবসাইট-জ্ঞানভাণ্ডার (২০২৬-১২-০৮) ----------
// iombd.com-এ যা ছাপা আছে, সেটাই — তিন রোলের যে কেউ জিজ্ঞেস করলে
// সরাসরি উত্তর যায় (মডেলকে ডাকা হয় না, ফি/তথ্য এক অক্ষরও বদলাবে না)।
// উৎস: ২০২৬-১২-০৮-এ লাইভ পাতাগুলো পড়ে নেওয়া — /, /courses/,
// /alim-course/, /nazeera-course/, /quran-learning-course/,
// /hifzul-quran-course/, /moktob-course/,
// /arabic-language-course-iombd-org/, /about/, /contact/। ফ্রি
// ক্লাসের Meet লিংক আর WhatsApp গ্রুপের লিংক হোমপেজের ফ্রি-ক্লাস
// বিভাগেরই — সাইটে নেই এমন কিছু এখানে নেই, ওই প্রশ্ন WhatsApp-এ
// পাঠানো হয়।
export const WEBSITE_KB = {
  courses: 'আমাদের কোর্স মোট ৭টি: আলিম কোর্স (৫ বছর), নাজেরা কোর্স, নূরানী কায়দা ও কুরআন কোর্স, হিফজ কোর্স, মক্তব কোর্স, বয়স্কদের কুরআন শিক্ষা ও আরবি ভিডিও কোর্স।',
  alim: 'আলিম কোর্স (৫ বছর, দাওরায়ে হাদিস পর্যন্ত): ভর্তি ফি ১,৫০০৳ (একবার), মাসিক ফি ৫০০৳ (প্রথম মাসের পর থেকে)। সপ্তাহে ৬ দিন লাইভ ক্লাস।',
  nazera: 'নাজেরা কোর্স (ওয়ান-টু-ওয়ান, লক্ষ্য ১–২ মাসে শুদ্ধ তিলাওয়াত): ভর্তি ফি ১,০০০৳ (একবার), মাসিক ফি ২,০০০৳ (বাংলাদেশ) · বিদেশ থেকে ৩,০০০৳।',
  nurani: 'নূরানী কায়দা ও কুরআন কোর্স (শিশু ও প্রাপ্তবয়স্ক — সবার জন্য): ভর্তি ফি ১,০০০৳ (একবার), মাসিক ফি ২,০০০৳ (বাংলাদেশ) · বিদেশ থেকে ৩,০০০৳।',
  hifz: 'হিফজ কোর্স (ওয়ান-টু-ওয়ান, নতুন সবক, সবক দোয়ার ও মনজিলের রুটিন): ভর্তি ফি ১,০০০৳ (একবার), মাসিক ফি ২,০০০৳ (বাংলাদেশ) · বিদেশ থেকে ৩,০০০৳।',
  maktab: 'মক্তব কোর্স (কায়দা থেকে শুদ্ধ তিলাওয়াত, ৬০টি হাদিস, নামাজের মাসায়েল): ভর্তি ফি ১,০০০৳ (একবার), মাসিক ফি ২,০০০৳ (বাংলাদেশ) · বিদেশ থেকে ৩,০০০৳।',
  arabic: 'আরবি ভাষা আলেম কোর্সের পাঠক্রমের অংশ — ১ম বর্ষে ‘এসো আরবি শিখি’ দিয়ে শুরু হয়। আলাদা আরবি ভিডিও কোর্সের বিস্তারিত জানতে অফিসে যোগাযোগ করুন: ০১৬৪৭-৩৯৯৩০৩।',
  admission: 'ভর্তি ফি: আলিম কোর্স ১,৫০০৳; নাজেরা, নূরানী, হিফজ ও মক্তব কোর্স ১,০০০৳। মাসিক ফি: আলিম ৫০০৳ (প্রথম মাসের পর থেকে); নাজেরা, নূরানী, হিফজ ও মক্তব ২,০০০৳ (বাংলাদেশ) · বিদেশ থেকে ৩,০০০৳। ভর্তি ফর্ম: https://taqwaiombd.madrasha.cloud/online-admission — আলেম কোর্সের জন্য ‘আলেম ১ম বর্ষ’ সিলেক্ট করুন। আলেম কোর্সে ভর্তির শর্ত: কুরআন তিলাওয়াত শুদ্ধ থাকতে হবে।',
  freeclass: 'ফ্রি ক্লাস প্রতি শনিবার রাত ৯টা–১০টা, পরিচালনায় মাওলানা মুহাম্মদ আলী, সম্পূর্ণ ফ্রি। লিংক: https://meet.google.com/bpo-dbkd-awy — WhatsApp গ্রুপ: https://chat.whatsapp.com/FGfbjkBTY3r3V4ayaKWf7F',
  classtimes: 'ক্লাস সপ্তাহে ৬ দিন (শুক্রবার ছুটি), রাত ৯টা–১০টা (বাংলাদেশ সময়; ভারত ৮:৩০–৯:৩০), Google Meet-এ লাইভ। ওয়ান-টু-ওয়ান কোর্সে (নাজেরা, নূরানী, মক্তব, হিফজ) শিক্ষার্থী নিজের সুবিধামতো সময়ে ক্লাস করতে পারে।',
  contact: 'অফিস (কল ও WhatsApp): ০১৬৪৭-৩৯৯৩০৩ · ওয়েবসাইট: https://iombd.com · ভর্তি ফর্ম: https://taqwaiombd.madrasha.cloud/online-admission',
  institution: 'ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশ (IOMBD) ২০১৯ সাল থেকে অনলাইনে দ্বীনি শিক্ষা দিচ্ছে। প্রতিষ্ঠাতা ও অধ্যক্ষ: মুফতি মুহাম্মদ আলী; চেয়ারম্যান ও সহ-প্রতিষ্ঠাতা: উম্মে মুস্তাকিম। অফলাইন প্রতিষ্ঠান: তাক্বওয়া মডেল মাদ্রাসা, রহনপুর, গোমস্তাপুর, চাঁপাইনবাবগঞ্জ (বেফাক বোর্ডের আওতাভুক্ত)।',
  syllabus: 'সিলেবাস: কওমি সিলেবাস — কওমি, মাদানি ও দারুল উলুম দেওবন্দের সিলেবাসের সমন্বয়ে সাজানো।',
  board: 'আমাদের পাঠক্রম কওমি, দারুল উলুম দেওবন্দ ও মাদানি সিলেবাসের সমন্বয়ে সাজানো। অফলাইন প্রতিষ্ঠান তাক্বওয়া মডেল মাদ্রাসা বেফাক বোর্ডের আওতাভুক্ত।',
};

const COURSE_NAME_WORDS = [
  { key: 'alim', words: ['আলিম', 'আলেম'] },
  { key: 'nazera', words: ['নাজেরা', 'নাযেরা'] },
  { key: 'nurani', words: ['নূরানী', 'নুরানী'] },
  { key: 'hifz', words: ['হিফজ', 'হিফয', 'হাফেজ'] },
  { key: 'maktab', words: ['মক্তব'] },
];
// ব্যক্তিগত ফি-র চিহ্ন — এগুলো থাকলে ফি-র প্রশ্ন Edufy-তে পাঠানো হয়,
// ওয়েবসাইটের ফি-তালিকা দেওয়া হয় না (নাজরিন, ২০২৬-১২-০৮)।
const PERSONAL_FEE_MARKERS = ['আমার', 'বাকি', 'পরিশোধ', 'ছাড়', 'ডিসকাউন্ট', 'কমাতে', 'discount'];
const FEE_SCHEDULE_WORDS = ['ফি', 'fee', 'বেতন', 'খরচ', 'টাকা', 'মাসিক'];
const DATA_WORDS = ['বই', 'রেকর্ড', 'পরীক্ষা', 'ফলাফল', 'রেজাল্ট', 'খাতা', 'লাইভ', 'রুটিন', 'হাজিরা'];

// প্রশ্নের সঙ্গে মেলা ওয়েবসাইট-বিষয়গুলো (খালি অ্যারে = ওয়েবসাইটের
// প্রশ্ন নয়)। ফি-র প্রশ্নে কোর্স/ভর্তি প্রসঙ্গ না থাকলে খালি ফেরত
// যায় — ওটা ব্যক্তিগত ফি, Edufy-তে পাঠানো হবে।
// 'ফি' শব্দটা 'অফিসের' (অফিস) আর 'ফিক্বহ/ফিকহ' (বই/বিষয়ের
// নাম)-এর ভেতরেও থাকে — ফি-র প্রশ্ন বুঝতে এগুলো সরিয়ে নেওয়া হয়,
// যাতে "অফিসের নম্বর কত?" বা "এসো ফিক্বহ শিখি বইটা দাও" ফি-র
// প্রশ্ন না হয়ে যায়।
function stripFeeHosts(m) {
  return m.replace(/অফিস/g, '').replace(/ফিক[্বহ]/g, '');
}

export function websiteTopics(rawMessage) {
  const m = String(rawMessage || '').toLowerCase();
  const has = (words) => words.some((w) => m.includes(w));
  const topics = [];
  const add = (t) => { if (!topics.includes(t)) topics.push(t); };
  const personal = has(PERSONAL_FEE_MARKERS);
  const feeish = FEE_SCHEDULE_WORDS.some((w) => stripFeeHosts(m).includes(w));
  let namedCourse = false;
  for (const c of COURSE_NAME_WORDS) {
    if (c.words.some((w) => m.includes(w))) { namedCourse = true; break; }
  }
  const courseCtx = namedCourse || m.includes('কোর্স') || m.includes('ভর্তি');
  // ফ্রি ক্লাস সম্পূর্ণ ফ্রি — ফি-র শব্দ পাশে থাকলেও এর উত্তর এটাই।
  if (m.includes('ফ্রি')) add('freeclass');
  // ফি-র তালিকা: কোর্স/ভর্তি প্রসঙ্গ + ফি-র শব্দ, ব্যক্তিগত চিহ্ন নেই।
  if (!personal && feeish && courseCtx) {
    if (namedCourse) {
      for (const c of COURSE_NAME_WORDS) if (c.words.some((w) => m.includes(w))) add(c.key);
    } else {
      add('admission');
    }
  }
  // ভর্তি (কীভাবে ভর্তি হবো): ব্যক্তিগত চিহ্ন না থাকলে ভর্তির তথ্য।
  if (m.includes('ভর্তি') && !personal) add('admission');
  // বাকি বিষয়গুলো শুধু তখনই, যখন এটা কোর্স-প্রসঙ্গ ছাড়া ফি-র প্রশ্ন নয়।
  if (!(feeish && !courseCtx)) {
    if (m.includes('সিলেবাস') && !m.includes('পরীক্ষা')) add('syllabus');
    if (m.includes('বোর্ড') || m.includes('board')) add('board');
    if (has(['যোগাযোগ', 'অফিস', 'ঠিকানা', 'হোয়াটসঅ্যাপ', 'whatsapp', 'ফোন নম্বর'])) add('contact');
    if (has(['প্রতিষ্ঠাতা', 'চেয়ারম্যান', 'প্রতিষ্ঠান', 'অধ্যক্ষ'])
      || ((m.includes('তাকওয়া') || m.includes('তাক্বওয়া')) && !m.includes('অ্যাপ') && !m.includes('app'))
      || ((m.includes('মুহাম্মদ আলী') || m.includes('মোহাম্মদ আলী')) && !has(DATA_WORDS) && !m.includes('ক্লাস'))) add('institution');
    if ((m.includes('সপ্তাহে') && m.includes('ক্লাস')) || m.includes('সময়সূচি') || (m.includes('কয়দিন') && m.includes('ক্লাস'))) add('classtimes');
    if (m.includes('কোর্স') && !has(DATA_WORDS) && !feeish) add('courses');
    if (m.includes('আরবি') && has(['ভাষা', 'ভিডিও', 'শিখতে', 'শেখা', 'শিখব'])) add('arabic');
  }
  return topics;
}

export function websiteAnswer(topics) {
  return (topics || []).map((t) => WEBSITE_KB[t]).filter(Boolean).join('\n');
}

export function classifyIntent(rawMessage, role) {
  const m = String(rawMessage || '').toLowerCase();
  const has = (words) => words.some((w) => m.includes(w));
  const web = websiteTopics(m);
  if (web.length) return { intent: 'website', topics: web };
  if (FEE_WORDS.some((w) => stripFeeHosts(m).includes(w))) return { intent: 'fee' };
  if (m.includes('পরীক্ষা') && has(['রুটিন', 'routine'])) return { intent: 'exams' };
  if (has(ATTENDANCE_WORDS)) return { intent: 'routine' };
  if (role !== 'admin' && m.includes('অন্য') && has(OTHER_DATA_WORDS)) return { intent: 'unknown' };
  if (has(IDENTITY_WORDS) && !has(IDENTITY_BLOCKERS)) return { intent: 'identity' };
  const isToday = (has(TODAY_DAY_WORDS) && has(TODAY_CLASS_WORDS)) || has(TODAY_PHRASES);
  const isWeek = has(WEEK_WORDS);
  if (isToday || isWeek) return { intent: 'today', topic: isWeek ? 'week' : 'today' };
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
  // "জমা হয়েছে?" — ছাত্র নিজের জমা (ফলাফল), শিক্ষক নিজের খাতা,
  // অ্যাডমিন নাম-ধরা শিক্ষার্থীর জমা (নিচে resolveAdminPerson)।
  if (m.includes('জমা')) {
    if (role === 'admin') return { intent: 'adminPerson', topic: 'student' };
    if (role === 'teacher') return { intent: 'scripts' };
    return { intent: 'results' };
  }
  // "পাসওয়ার্ড বদলাতে চাই" / "রেটিং দিতে চাই" — 'কিভাবে' নেই বলে
  // HELP_WORDS ধরে না, তাই এখানে সরাসরি সাহায্যের বিষয়ে পাঠানো হয়।
  // শিক্ষকের 'রেটিং' আলাদা: ওটা তাঁর ক্লাসের রেটিংয়ের তথ্য।
  if (m.includes('পাসওয়ার্ড')) return { intent: 'help', topic: 'password' };
  if (m.includes('রেটিং')) {
    if (role === 'teacher') return { intent: 'ratings' };
    if (role === 'student') return { intent: 'help', topic: 'rating' };
    // অ্যাডমিনের কোনো রেটিং ট্যাব নেই — নিচে unknown-এ পড়বে।
  }
  // শিক্ষকের নিজের প্রশ্নভাণ্ডার ("আমার প্রশ্নগুলো দেখাও")।
  // 'প্রশ্নপত্র' আলাদা — ওটা প্রশ্নপত্র বানানোর সাহায্য।
  if (m.includes('আমার প্রশ্ন') && !m.includes('প্রশ্নপত্র')) {
    if (role === 'teacher') return { intent: 'myquestions' };
    return { intent: 'help', topic: role === 'admin' ? 'examCreate' : 'exam' };
  }
  // 'সিলেবাস' + 'পরীক্ষা' একসাথে থাকলে D1-র পরীক্ষার সিলেবাস
  // (শুধু 'সিলেবাস' থাকলে ওপরে website-KB ধরে নিয়েছে)।
  if (m.includes('সিলেবাস') && m.includes('পরীক্ষা')) return { intent: 'syllabus' };
  if (m.includes('পরীক্ষা')) return { intent: 'exams' };
  if (m.includes('বই')) return { intent: 'books' };
  if (m.includes('রেকর্ড')) return { intent: 'recordings' };
  if (m.includes('লাইভ') || (has(LINK_WORDS) && has(CLASS_WORDS))) return { intent: 'live' };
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
    rating: '“ক্লাস রেটিং” ট্যাবে আপনার ক্লাসগুলোর রেটিং দেখতে পাবেন — কোন ক্লাসে কত তারা, শিক্ষার্থীরা কী মতামত দিয়েছে।',
    password: 'পাসওয়ার্ড বদলাতে অফিসে জানান (০১৬৪৭-৩৯৯৩০৩) — অফিস অস্থায়ী পাসওয়ার্ড দেবে, সেই পাসওয়ার্ডে লগইন করে নিজে বদলে নিতে পারবেন।',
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
    ratings: '“ক্লাস রেটিং” ট্যাবে সব ক্লাসের রেটিং দেখতে পাবেন — কোন ক্লাসে কত তারা, শিক্ষার্থীরা কী মতামত দিয়েছে।',
    rating: '“ক্লাস রেটিং” ট্যাবে সব ক্লাসের রেটিং দেখতে পাবেন — কোন ক্লাসে কত তারা, শিক্ষার্থীরা কী মতামত দিয়েছে।',
    password: '“ব্যবহারকারী” ট্যাবে নিজের অ্যাকাউন্টে “অস্থায়ী পাসওয়ার্ড” দিয়ে নতুন পাসওয়ার্ড দিন।',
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

// একজন শিক্ষকের খাতা — পরীক্ষা অনুযায়ী (সাম্প্রতিক ৫টি), প্রত্যেকটায়
// জমা/দেখা/বাকি সংখ্যা + দেখা হয়নি এমন শিক্ষার্থীদের নাম (পরীক্ষায়
// সর্বোচ্চ ৮ জন), আর বিষয় অনুযায়ী বাকি। `who` হলো শিরোনামের মালিক
// ("আপনার" বা "জুনাইদ আল হায়দার-এর")। অ্যাডমিনের জন্য একই ফাংশন
// নির্দিষ্ট শিক্ষকের row দিয়ে ডাকা হয় (নিচে resolveAdminPerson)।
async function fetchScriptsForTeacher(env, teacher, who) {
  const subjects = teacherSubjects(teacher);
  if (!subjects.length) return `${who} বিষয় ঠিক করা হয়নি — অফিসকে জানান।`;
  const ph = subjects.map(() => '?').join(',');
  const rows = await env.EXAM_DB.prepare(
    `SELECT at.id AS attempt_id, at.status, at.total_marks, at.submitted_at,
            u.id AS student_id, u.name AS student_name,
            e.id AS exam_id, e.title AS exam_title, e.type AS exam_type, e.subject AS exam_subject,
            e.start_at, e.status AS exam_status,
            e.marks_typed, e.marks_khata, e.marks_locked,
            (SELECT COUNT(*) FROM answers an JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type IN ('typed','khata')) AS written_total,
            (SELECT COUNT(*) FROM answers an JOIN questions q ON q.id = an.question_id
              WHERE an.attempt_id = at.id AND q.type IN ('typed','khata') AND an.marks IS NOT NULL) AS written_marked
     FROM attempts at
     JOIN users u ON u.id = at.student_id
     JOIN exams e ON e.id = at.exam_id
     WHERE e.subject IN (${ph}) AND e.status = 'published' AND at.status IN ('submitted','marked')
     ORDER BY e.start_at DESC, at.submitted_at DESC`
  ).bind(...subjects).all();
  const byExam = new Map();
  for (const r of (rows.results || [])) {
    const e = byExam.get(r.exam_id) || { title: r.exam_title, subject: r.exam_subject, start_at: r.start_at, total: 0, marked: 0, unmarkedNames: [] };
    e.total++;
    if (r.status === 'marked') {
      e.marked++;
    } else if (e.unmarkedNames.length < 8) {
      e.unmarkedNames.push(r.student_name);
    }
    byExam.set(r.exam_id, e);
  }
  const exams = [...byExam.values()]
    .sort((a, b) => String(b.start_at || '').localeCompare(String(a.start_at || '')))
    .slice(0, 5);
  if (!exams.length) return `${who} বিষয়ের কোনো খাতা এখনো জমা হয়নি।`;
  const lines = exams.map((e) => {
    const left = e.total - e.marked;
    const base = `${e.title} (${e.subject}): জমা ${bn(e.total)} জন, দেখা ${bn(e.marked)} জন, বাকি ${bn(left)} জন`;
    return left > 0 ? `${base}। দেখা হয়নি: ${e.unmarkedNames.join(', ')}` : `${base}। সব দেখা হয়েছে।`;
  });
  const bySubject = new Map();
  for (const e of exams) {
    const left = e.total - e.marked;
    if (left > 0) bySubject.set(e.subject, (bySubject.get(e.subject) || 0) + left);
  }
  const subjectLine = bySubject.size
    ? `\nবিষয় অনুযায়ী বাকি: ${[...bySubject.entries()].map(([s, n]) => `${s}: ${bn(n)} জন`).join(', ')}।`
    : '';
  return `${who} খাতা:\n- ${lines.join('\n- ')}${subjectLine}`;
}

async function fetchMyScripts(env, user) {
  return fetchScriptsForTeacher(env, user, 'আপনার');
}

// শিক্ষকের নিজের ক্লাসের রেটিং — শুধু তাঁর recordings-এর রেটিং।
// ছাত্রের 'রেটিং' প্রশ্ন এখানে আসে না (ওটা সাহায্যের লেখা), আর
// অ্যাডমিনের কোনো রেটিং ট্যাব নেই (ওটা unknown-এ পড়ে)।
async function fetchMyRatings(env, user) {
  const rows = await env.EXAM_DB.prepare(
    `SELECT cr.id AS rating_id, cr.stars, cr.comment, cr.created_at,
            r.id AS recording_id, r.book, r.class_date, r.year,
            u.id AS student_id, u.name AS student_name
     FROM class_ratings cr
     JOIN recordings r ON r.id = cr.recording_id
     JOIN users u ON u.id = cr.student_id
     WHERE r.teacher_id = ?
     ORDER BY cr.created_at DESC`
  ).bind(user.id).all();
  const list = rows.results || [];
  if (!list.length) return 'আপনার ক্লাসের এখনো কোনো রেটিং নেই।';
  const avg = list.reduce((s, r) => s + (r.stars || 0), 0) / list.length;
  const avgBn = bn(String(Math.round(avg * 10) / 10));
  const byBook = new Map();
  for (const r of list) {
    const b = byBook.get(r.book) || { n: 0, sum: 0, last: r.created_at };
    b.n++;
    b.sum += r.stars || 0;
    byBook.set(r.book, b);
  }
  const bookLines = [...byBook.entries()]
    .slice(0, 5)
    .map(([book, v]) => `${book}: গড় ${bn(String(Math.round((v.sum / v.n) * 10) / 10))} তারা (${bn(v.n)}টি)`);
  const comments = list.filter((r) => String(r.comment || '').trim()).slice(0, 5);
  const commentLines = comments.length
    ? `\nসাম্প্রতিক মতামত:\n- ${comments.map((r) => `“${String(r.comment).trim()}” (${r.book})`).join('\n- ')}`
    : '';
  return `আপনার ক্লাসের রেটিং: গড় ${avgBn} তারা (${bn(list.length)}টি রেটিং)।\n- ${bookLines.join('\n- ')}${commentLines}`;
}

// শিক্ষকের নিজের প্রশ্নভাণ্ডার — বিষয় অনুযায়ী সংখ্যা + সাম্প্রতিক
// ৫টি (প্রশ্নের লেখা ছেঁটে)। ব্যাংকের প্রশ্ন created_at দিয়ে সাজানো
// হয় (মক-এ seedQuestion-এর created_at দেখুন)।
const QUESTION_TYPE_BN = { mcq: 'টিক-মার্ক', typed: 'লিখিত', khata: 'খাতা' };
async function fetchMyQuestions(env, user) {
  const subjects = teacherSubjects(user);
  if (!subjects.length) return 'আপনার বিষয় ঠিক করা হয়নি — অফিসকে জানান।';
  const ph = subjects.map(() => '?').join(',');
  const rows = await env.EXAM_DB.prepare(
    `SELECT * FROM questions WHERE bank = 1 AND subject IN (${ph})`
  ).bind(...subjects).all();
  const list = (rows.results || [])
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  if (!list.length) return 'আপনার প্রশ্নভাণ্ডারে এখনো কোনো প্রশ্ন নেই।';
  const bySubject = new Map();
  for (const q of list) bySubject.set(q.subject, (bySubject.get(q.subject) || 0) + 1);
  const subjectLines = [...bySubject.entries()].map(([s, n]) => `${s}: ${bn(n)}টি`);
  const recent = list.slice(0, 5).map((q) => {
    const text = String(q.question || '');
    const short = text.length > 80 ? text.slice(0, 80) + '…' : text;
    return `${q.subject} (${QUESTION_TYPE_BN[q.type] || q.type}): ${short}`;
  });
  return `আপনার প্রশ্ন (মোট ${bn(list.length)}টি):\n- ${subjectLines.join('\n- ')}\nসাম্প্রতিক প্রশ্ন:\n- ${recent.join('\n- ')}`;
}

async function fetchResultsSummary(env) {
  const rows = await env.EXAM_DB.prepare(
    `SELECT e.*, (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'mcq') AS n_mcq,
            (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'typed') AS n_typed,
            (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'khata') AS n_khata,
            (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id) AS n_attempts,
            (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id AND status IN ('submitted','marked')) AS n_submitted,
            (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id AND status = 'marked') AS n_marked
     FROM exams e ORDER BY e.start_at DESC`
  ).all();
  const lines = (rows.results || [])
    .filter((e) => e.status !== 'draft')
    .slice(0, 8)
    .map((e) => `${e.title} (${e.type}, ${e.subject}): জমা ${bn(e.n_submitted)} জন, দেখা ${bn(e.n_marked)} জন, মোট চেষ্টা ${bn(e.n_attempts)} জন, ফলাফল ${e.published ? 'প্রকাশিত' : 'অপ্রকাশিত'}`);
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

async function fetchExams(env, user, now = new Date()) {
  const today = todayDhaka(now);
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
  const fmt = (e) => `${e.title} (${e.type}, ${e.subject}): ${String(e.start_at).slice(0, 10)}`;
  // আজ পরীক্ষা না থাকলেও সেটা স্পষ্ট করে বলা হয় — "আজকে আমার কি
  // পরীক্ষা?"-র উত্তর "নেই" হলেও সরাসরি আসে।
  const todayLine = todays.length
    ? `আজকের পরীক্ষা:\n- ${todays.map(fmt).join('\n- ')}\n`
    : 'আজ কোনো পরীক্ষা নেই।\n';
  if (!upcoming.length) return 'আজ কোনো পরীক্ষা নেই। আগামী কোনো পরীক্ষা ঠিক করা হয়নি।';
  return `${todayLine}আগামী পরীক্ষা:\n- ${upcoming.map(fmt).join('\n- ')}`;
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
  // আসল URL-টাই ফেরত যায় — লিংক এক অক্ষর বদলালেও ভুল লিংক হবে,
  // তাই এটা মডেলের হাতে দেওয়া যায় না।
  const lines = years.filter((y) => links.has(y)).map((y) => `${bn(y)}ম বর্ষের লাইভ ক্লাসের লিংক: ${links.get(y)} — লাইভ ক্লাস রাত ৯টা–১০টা, এই সময়ে লিংকে ঢুকলে ক্লাস পাবেন।`);
  if (!lines.length) return 'লাইভ ক্লাসের লিংক এখনো সেট করা হয়নি — অফিসে যোগাযোগ করুন।';
  return lines.length === 1 ? lines[0] : `লাইভ ক্লাসের লিংক:\n- ${lines.join('\n- ')}`;
}

async function liveLinkForYear(env, year) {
  const rows = await env.EXAM_DB.prepare(
    'SELECT year, meet_link FROM live_class_links ORDER BY year'
  ).all();
  const row = (rows.results || []).find((r) => r.year === year);
  return row ? row.meet_link : null;
}

// আজকের ক্লাস — STATIC রুটিন টেবিল থেকে, নির্ধারিত উত্তর (মডেলকে
// ডাকা হয় না)। ছাত্র: নিজের বর্ষের ক্লাস + শিক্ষকের নাম + আসল Meet
// লিংক (D1 থেকে, hardcode নয়)। শিক্ষক: শুধু তাঁর বিষয়ের সঙ্গে মেলা
// আজকের ক্লাসগুলো — অন্য শিক্ষকের ক্লাস কখনো নয়। অ্যাডমিন: তিন
// বর্ষেরই আজকের ক্লাস।
async function fetchToday(env, user, now = new Date()) {
  const wd = dhakaWeekday(now);
  const dayName = WEEKDAY_BN[wd];
  if (wd === 5) return 'আজ শুক্রবার — আজ ক্লাস নেই।';
  if (user.role === 'student') {
    const y = yearTextToInt(user.year);
    if (!y) return 'আপনার বর্ষ ঠিক করা হয়নি — অফিসকে জানান।';
    const entry = (WEEKLY_ROUTINE[y] || {})[wd];
    if (!entry) return `আজ ${dayName} — আপনার কোনো ক্লাস নেই।`;
    const link = await liveLinkForYear(env, y);
    return `আজ ${dayName} — আপনার ক্লাস: ${entry.book} (শিক্ষক: ${entry.teacher}), রাত ৯টা–১০টা।${link ? ` লাইভ ক্লাসের লিংক: ${link}` : ' লাইভ ক্লাসের লিংক এখনো সেট করা হয়নি — অফিসে যোগাযোগ করুন।'}`;
  }
  if (user.role === 'teacher') {
    const subjects = teacherSubjects(user);
    const mine = [];
    for (const y of [1, 2, 3]) {
      const entry = (WEEKLY_ROUTINE[y] || {})[wd];
      if (entry && subjects.some((s) => subjectMatches(s, entry.book))) mine.push({ year: y, ...entry });
    }
    if (!mine.length) return `আজ ${dayName} — আজ আপনার কোনো ক্লাস নেই।`;
    return `আজ ${dayName} — আপনার ক্লাস:\n- ${mine.map((c) => `${bn(c.year)}ম বর্ষ: ${c.book}, রাত ৯টা–১০টা`).join('\n- ')}`;
  }
  const lines = [1, 2, 3].map((y) => {
    const entry = (WEEKLY_ROUTINE[y] || {})[wd];
    return entry ? `${bn(y)}ম বর্ষ: ${entry.book} (${entry.teacher})` : `${bn(y)}ম বর্ষ: ক্লাস নেই`;
  });
  return `আজ ${dayName} — আজকের ক্লাস (রাত ৯টা–১০টা):\n- ${lines.join('\n- ')}`;
}

// সাপ্তাহিক ক্লাস রুটিন — "আমার ক্লাস রুটিনটা দাও"-র উত্তর। ছাত্র:
// নিজের বর্ষের ৬ দিন; শিক্ষক: শুধু নিজের ক্লাসগুলো; অ্যাডমিন: তিন
// বর্ষের পুরো সপ্তাহ।
async function fetchWeekRoutine(env, user, now = new Date()) {
  const days = [6, 0, 1, 2, 3, 4];
  if (user.role === 'student') {
    const y = yearTextToInt(user.year);
    if (!y) return 'আপনার বর্ষ ঠিক করা হয়নি — অফিসকে জানান।';
    const lines = days.map((d) => {
      const e = (WEEKLY_ROUTINE[y] || {})[d];
      return `${WEEKDAY_BN[d]}: ${e ? `${e.book} (${e.teacher})` : 'ক্লাস নেই'}`;
    });
    return `আপনার সাপ্তাহিক ক্লাস রুটিন (${user.year}, রাত ৯টা–১০টা, শুক্রবার ছুটি):\n- ${lines.join('\n- ')}`;
  }
  if (user.role === 'teacher') {
    const subjects = teacherSubjects(user);
    const mine = [];
    for (const d of days) {
      for (const y of [1, 2, 3]) {
        const entry = (WEEKLY_ROUTINE[y] || {})[d];
        if (entry && subjects.some((s) => subjectMatches(s, entry.book))) mine.push({ day: d, year: y, ...entry });
      }
    }
    if (!mine.length) return 'সাপ্তাহিক রুটিনে আপনার কোনো ক্লাস নেই।';
    return `আপনার সাপ্তাহিক ক্লাস (রাত ৯টা–১০টা, শুক্রবার ছুটি):\n- ${mine.map((c) => `${WEEKDAY_BN[c.day]} (${bn(c.year)}ম বর্ষ): ${c.book}`).join('\n- ')}`;
  }
  const blocks = [1, 2, 3].map((y) => {
    const lines = days.map((d) => {
      const e = (WEEKLY_ROUTINE[y] || {})[d];
      return `${WEEKDAY_BN[d]}: ${e ? `${e.book} (${e.teacher})` : 'ক্লাস নেই'}`;
    });
    return `${bn(y)}ম বর্ষ:\n- ${lines.join('\n- ')}`;
  });
  return `সাপ্তাহিক ক্লাস রুটিন (রাত ৯টা–১০টা, শুক্রবার ছুটি):\n${blocks.join('\n')}`;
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

// ---------- অ্যাডমিনের অন্যের তথ্য (২০২৬-১২-০৮) ----------
// শুধু অ্যাডমিন অন্য শিক্ষক/শিক্ষার্থীর কথা জিজ্ঞেস করতে পারে।
// ছাত্র/শিক্ষকের জন্য এই পথ বন্ধ — 'অন্য' গার্ড (classifyIntent)
// আর শিক্ষকের নাম-ধরা খাতার প্রশ্ন (answerQuestion) সেটা আটকায়।
// নামের বানান ভিন্ন হলেও মিলতে হবে — যেমন নাজরিনের লেখা
// "জোনায়েদ" মানে "জুনাইদ আল হায়দার" (নিচে TEACHER_ALIASES)।
// users টেবিলে রোল নম্বরের কোনো কলাম নেই — শিক্ষার্থী খোঁজা হয়
// লগইন আইডি (Edufy ID) বা নাম দিয়ে, রোল নম্বর দিয়ে নয়।
const TEACHER_ALIASES = { 'জোনায়েদ': 'জুনাইদ আল হায়দার' };
const BN_DIGIT_MAP = '০১২৩৪৫৬৭৮৯';
function normName(s) {
  return String(s || '').toLowerCase()
    .replace(/[০-৯]/g, (d) => String(BN_DIGIT_MAP.indexOf(d)))
    .replace(/[\s\-–—।.,()]+/g, '');
}
function personMatches(message, person) {
  const m = normName(message);
  if (normName(person.id) && m.includes(normName(person.id))) return true;
  const tokens = String(person.name || '').split(/\s+/).filter(Boolean);
  for (const t of tokens) {
    const nt = normName(t);
    if (nt.length >= 3 && m.includes(nt)) return true;
  }
  return false;
}
function matchPerson(message, people) {
  const m = String(message || '').toLowerCase();
  for (const [variant, canonical] of Object.entries(TEACHER_ALIASES)) {
    if (m.includes(variant)) {
      const hit = people.find((p) => p.name === canonical);
      if (hit) return hit;
    }
  }
  const hits = people.filter((p) => personMatches(message, p));
  return hits.length === 1 ? hits[0] : null;
}
async function listPeople(env, role) {
  const rows = await env.EXAM_DB.prepare(
    'SELECT id, name, role, year, subject, subjects, teaching_years FROM users WHERE role = ?'
  ).bind(role).all();
  return rows.results || [];
}
async function findNamedTeacher(env, message) {
  return matchPerson(message, await listPeople(env, 'teacher'));
}
async function findNamedStudent(env, message) {
  return matchPerson(message, await listPeople(env, 'student'));
}

// নাম-ধরা শিক্ষার্থীর জমার অবস্থা — তার বর্ষের প্রকাশিত পরীক্ষাগুলোয়
// কোনটায় জমা হয়েছে (দেখা হয়েছে/হয়নি), কোনটায় এখনো জমা হয়নি।
// খাতার আলাদা হিসাব নেই — পরীক্ষা জমা মানেই খাতার ছবি জমা (জমা
// দিতে সব খাতার ছবি লাগেই), তাই জমার অবস্থাই খাতার অবস্থা।
async function fetchStudentStatus(env, student) {
  const rows = await env.EXAM_DB.prepare(
    `SELECT e.*, at.id AS attempt_id, at.status AS attempt_status, at.total_marks AS attempt_total
     FROM exams e
     LEFT JOIN attempts at ON at.exam_id = e.id AND at.student_id = ?
     WHERE e.year = ? AND e.status = 'published' ORDER BY e.start_at DESC`
  ).bind(student.id, student.year || '১ম বর্ষ').all();
  const list = rows.results || [];
  const submitted = list.filter((e) => e.attempt_id && (e.attempt_status === 'submitted' || e.attempt_status === 'marked'));
  const pending = list.filter((e) => !e.attempt_id);
  const lines = [];
  for (const e of submitted.slice(0, 8)) {
    lines.push(`${e.title}: জমা হয়েছে${e.attempt_status === 'marked' ? ' (দেখা হয়েছে)' : ' (দেখা হয়নি)'}`);
  }
  for (const e of pending.slice(0, 8)) lines.push(`${e.title}: এখনো জমা হয়নি`);
  if (!lines.length) return `${student.name} (${student.id})-এর কোনো পরীক্ষা নেই।`;
  return `${student.name} (${student.id}, ${student.year || ''})-এর জমা:\n- ${lines.join('\n- ')}`;
}

const PERSON_INDICATORS = ['হুজুর', 'শিক্ষক', 'স্যার', 'ম্যাডাম', 'ছাত্র', 'শিক্ষার্থী', 'উস্তাদ', 'আপা'];
const ADMIN_CLARIFY = 'কোন শিক্ষক বা শিক্ষার্থীর কথা বলছেন, নাম বা কোড দিয়ে আবার জিজ্ঞেস করুন।';
// অ্যাডমিনের খাতা/ফলাফল/পরীক্ষা/জমা প্রশ্নে নাম ধরা থাকলে সেই
// মানুষের তথ্য; নাম মেলেনি কিন্তু মানুষের কথা বোঝা গেলে স্পষ্ট
// করতে বলা হয় (এটা প্যানেলের ভেতরের প্রশ্ন, WhatsApp-এ পাঠানো
// হয় না); নামের কথা না থাকলে null — তখন সাধারণ সারাংশ যাবে।
async function resolveAdminPerson(env, message, intent) {
  const m = String(message || '').toLowerCase();
  const teachers = await listPeople(env, 'teacher');
  const students = await listPeople(env, 'student');
  const teacher = matchPerson(message, teachers);
  const student = matchPerson(message, students);
  if (intent === 'scripts') {
    if (teacher) return { answer: await fetchScriptsForTeacher(env, teacher, `${teacher.name}-এর`), via: 'adminScripts' };
    if (student) return { answer: await fetchStudentStatus(env, student), via: 'adminStudent' };
  } else {
    if (student) return { answer: await fetchStudentStatus(env, student), via: 'adminStudent' };
    if (teacher) return { answer: await fetchScriptsForTeacher(env, teacher, `${teacher.name}-এর`), via: 'adminScripts' };
  }
  const hasIndicator = PERSON_INDICATORS.some((w) => m.includes(w))
    || /[eEsS]\d{2,}/.test(m) || /\d{5,}/.test(m);
  if (hasIndicator) return { answer: ADMIN_CLARIFY, via: 'adminClarify' };
  return null;
}

// One entry point: intent -> facts string (Bengali). Returns '' when the
// intent has no facts to give the model (the caller then uses the
// unknown-answer fallback).
export async function fetchContext(env, user, intent, now = new Date()) {
  switch (intent) {
    case 'counts': return fetchCounts(env);
    case 'results': return user.role === 'admin' ? fetchResultsSummary(env) : fetchMyResults(env, user);
    case 'scripts': return user.role === 'admin' ? fetchResultsSummary(env) : fetchMyScripts(env, user);
    case 'salary': return user.role === 'admin' ? fetchSalarySummary(env) : fetchMySalary(env, user);
    case 'exams': return fetchExams(env, user, now);
    case 'books': return fetchBooks(env, user);
    case 'recordings': return fetchRecordings(env, user);
    case 'live': return fetchLive(env, user);
    case 'syllabus': return fetchSyllabus(env, user);
    case 'ratings': return fetchMyRatings(env, user);
    case 'myquestions': return fetchMyQuestions(env, user);
    default: return '';
  }
}

// ---------- model call ----------
const ROLE_BN = { student: 'শিক্ষার্থী', teacher: 'শিক্ষক', admin: 'অ্যাডমিন' };

export const SYSTEM_PROMPT = `তুমি তলাবা ক্যাম্পাস (ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশের পরীক্ষার অ্যাপ)-এর AI সহকারী। তুমি শুধু বাংলা অক্ষরে (বাংলা স্ক্রিপ্টে) উত্তর দেবে, ছোট করে, সরাসরি।
নিয়ম:
- শুধু নিচে দেওয়া তথ্য দিয়েই উত্তর দাও। তথ্যে নেই এমন কিছু — ফি, তারিখ, শিক্ষক, নম্বর, নিয়ম — কখনো আন্দাজে বোলো না।
- ফি, ছাড়, পরিশোধের হিসাব বা হাজিরা জানতে চাইলে এই উত্তরটাই দাও: "${EDUFY_REDIRECT}"
- অন্য কারো তথ্য (অন্য শিক্ষার্থীর ফলাফল, অন্য শিক্ষকের বেতন) কখনো দিয়ো না।
- টেবিল, কলাম, SQL বা সিস্টেমের ভেতরের কথা কখনো বলো না।
- তথ্যে উত্তর না থাকলে ঠিক এটাই বলো: "এটার উত্তর জানতে আপনি WhatsApp-এ যোগাযোগ করুন: https://wa.me/8801647399303"`;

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

// পরিচয়ের উত্তর — সেশনের ব্যবহারকারীর নিজের তথ্য থেকেই, মডেলকে
// না ডেকে। user.year '৩য় বর্ষ' আকারে থাকে, তাই 'বর্ষের' আলাদা
// করে জোড়া হয় না — `${year}ের` দিয়েই "৩য় বর্ষের" হয়।
export function identityAnswer(user) {
  const parts = [`আপনার নাম: ${user.name}।`];
  parts.push(user.role === 'teacher' ? `আপনার কোড: ${user.id}।` : `আপনার আইডি: ${user.id}।`);
  if (user.role === 'student') {
    parts.push(user.year ? `আপনি ${user.year}ের শিক্ষার্থী।` : 'আপনি শিক্ষার্থী।');
  } else if (user.role === 'teacher') {
    const ys = parseTeachingYears(user.teaching_years);
    parts.push(ys.length ? `আপনি শিক্ষক — ${ys.map((y) => bn(y) + 'ম বর্ষ').join(' ও ')} পড়ান।` : 'আপনি শিক্ষক।');
  } else {
    parts.push('আপনি অ্যাডমিন।');
  }
  return parts.join(' ');
}

// Main entry: classify -> deterministic answers first, model only for
// data intents with fetched facts. Returns { answer, via } where via is
// 'redirect' | 'help' | 'identity' | 'live' | 'today' | 'website' |
// 'adminScripts' | 'adminStudent' | 'adminClarify' | 'facts' | 'ai' |
// 'unknown' (for tests + logs). 'facts' মানে মডেলের ডাক ব্যর্থ বা
// binding নেই, তাই D1 থেকে নেওয়া তথ্যটাই সরাসরি উত্তর। NO_AI_MESSAGE
// শুধু সামঞ্জস্যের জন্য export করা আছে — তথ্য থাকলে আর ফেরত যায় না।
// `now` পরীক্ষায় "আজ" ঠিক করতে দেওয়া যায় (mock-assistant দেখুন)।
export async function answerQuestion(env, user, message, now = new Date()) {
  const c = classifyIntent(message, user.role);
  if (c.intent === 'fee' || c.intent === 'routine') {
    return { answer: EDUFY_REDIRECT, via: 'redirect' };
  }
  if (c.intent === 'website') {
    return { answer: websiteAnswer(c.topics), via: 'website' };
  }
  if (c.intent === 'help') {
    return { answer: helpText(user.role, c.topic), via: 'help' };
  }
  if (c.intent === 'identity') {
    return { answer: identityAnswer(user), via: 'identity' };
  }
  if (c.intent === 'today') {
    const facts = c.topic === 'week'
      ? await fetchWeekRoutine(env, user, now)
      : await fetchToday(env, user, now);
    return { answer: facts, via: 'today' };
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
  if (c.intent === 'live') {
    return { answer: await fetchLive(env, user), via: 'live' };
  }
  // অ্যাডমিন নাম ধরে অন্যের কথা জিজ্ঞেস করলে সেই মানুষের তথ্য।
  if (user.role === 'admin'
    && (c.intent === 'scripts' || c.intent === 'results' || c.intent === 'exams' || c.intent === 'adminPerson')) {
    const person = await resolveAdminPerson(env, message, c.intent);
    if (person) return person;
  }
  // শিক্ষক নাম ধরে অন্য শিক্ষকের খাতা চাইলে — কখনো অন্যের তথ্য নয়।
  // (বেতনের পুরোনো আচরণ বদলানো হয়নি — ওখানে নিজের তথ্যই যায়।)
  if (user.role === 'teacher' && c.intent === 'scripts') {
    const other = await findNamedTeacher(env, message);
    if (other && other.id !== user.id) {
      return { answer: UNKNOWN_ANSWER, via: 'unknown' };
    }
  }
  const facts = await fetchContext(env, user, c.intent, now);
  if (!facts) return { answer: UNKNOWN_ANSWER, via: 'unknown' };
  if (!env.AI || typeof env.AI.run !== 'function') {
    // AI binding নেই — তথ্য থাকলে তথ্যটাই উত্তর।
    return { answer: facts, via: 'facts' };
  }
  let res;
  try {
    res = await env.AI.run(ASSISTANT_MODEL, {
      messages: buildMessages(user, message, facts),
      max_tokens: 512,
    });
  } catch {
    // মডেলের ডাক ব্যর্থ — তথ্য থাকলে তথ্যটাই উত্তর, "পারছি না" নয়।
    return { answer: facts, via: 'facts' };
  }
  const text = String((res && res.response) || '').trim().slice(0, 2000);
  if (!text) return { answer: facts, via: 'facts' };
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
