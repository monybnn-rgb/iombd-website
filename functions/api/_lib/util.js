// IOMBD Exam App — shared server helpers (Cloudflare Pages Functions)
// All handlers import from here. No npm dependencies.

export const SESSION_COOKIE = 'exam_session';
export const SESSION_DAYS = 7;

// ---------- HTTP helpers ----------
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extra },
  });
}
export function error(message, status = 400) {
  return json({ error: message }, status);
}

// ---------- time ----------
export const nowIso = () => new Date().toISOString();

// ---------- ids / randomness ----------
export function uid() {
  return crypto.randomUUID();
}
export function randomToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- passwords ----------
// hash = sha256_hex(salt + password). The seed data was generated the same way
// (see the Python generator in the build notes / exam/README.md).
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function hashPassword(salt, password) {
  return sha256Hex(salt + password);
}

// ---------- sessions / auth ----------
function cookieHeader(token, request, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
export function setSessionCookie(token, request) {
  return cookieHeader(token, request, SESSION_DAYS * 24 * 3600);
}
export function clearSessionCookie(request) {
  return cookieHeader('', request, 0);
}
function readSessionToken(request) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE) return rest.join('=');
  }
  return null;
}

// ---------- "প্যানেল দেখুন": an admin looks at a teacher's panel ----------
// The teacher pages send this header (exam.js) when an admin opened them
// from the user list. ONLY a logged-in admin may use it — for anyone else
// it is ignored. The request then reads as that teacher, with viewed_by set,
// and auth() refuses everything but GET, so nothing can be changed.
export const VIEW_HEADER = 'x-view-teacher';

// Returns the logged-in user row, or null.
export async function getUser(env, request) {
  const token = readSessionToken(request);
  if (!token || !env.EXAM_DB) return null;
  const row = await env.EXAM_DB.prepare(
    `SELECT s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`
  ).bind(token).first();
  if (!row) return null;
  // Expired session, or the account was set Inactive by the admin: the
  // session ends here, so an inactive user is logged out at their very
  // next request (not only at their next login).
  if (row.expires_at < nowIso() || isInactive(row)) {
    await env.EXAM_DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return null;
  }
  const { expires_at, ...user } = row;
  delete user.password_hash;
  delete user.salt;
  const viewId = request.headers.get(VIEW_HEADER);
  if (viewId && user.role === 'admin') {
    const teacher = await env.EXAM_DB.prepare(`SELECT * FROM users WHERE id = ? AND role = 'teacher'`).bind(viewId).first();
    if (!teacher) return user;
    delete teacher.password_hash;
    delete teacher.salt;
    teacher.viewed_by = user.id;
    return teacher;
  }
  return user;
}

// ---------- account Active / Inactive (2026-12-13) ----------
// users.active: 1 = Active (may log in), 0 = Inactive (the admin turned the
// account off — no login, no first-time password setup, and any open
// session ends at the next request). Only students and teachers can be set
// Inactive; admin accounts are always Active so the office can never lock
// itself out.
// The column is added on first use by ensureActiveColumn() (the admin users
// list calls it), so no manual migration is needed. Same statement, if it
// is ever run by hand:
//   ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
// Until the column exists every row reads as Active (isInactive(undefined
// active) is false), so login keeps working before the first admin visit.
export const INACTIVE_MSG = 'আপনার অ্যাকাউন্টটি এখন বন্ধ (Inactive) আছে — অফিসে যোগাযোগ করুন।';
export function isInactive(user) {
  return !!user && user.active !== undefined && user.active !== null && Number(user.active) === 0;
}
let activeColumnReady = false;
export async function ensureActiveColumn(env) {
  if (activeColumnReady) return;
  try {
    await env.EXAM_DB.prepare('SELECT active FROM users LIMIT 1').first();
  } catch {
    try {
      await env.EXAM_DB.prepare('ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1').run();
    } catch (ex) {
      // Another request added it a moment ago — that is fine.
      if (!/duplicate column/i.test(String((ex && ex.message) || ''))) throw ex;
    }
  }
  activeColumnReady = true;
}

// Returns { user } or { response } — handlers: `const a = await auth(env, request, ['admin']); if (a.response) return a.response;`
export async function auth(env, request, roles = []) {
  const user = await getUser(env, request);
  if (user && user.viewed_by && request.method !== 'GET') {
    return { response: error('শুধু দেখার মোড — এখান থেকে কিছু বদলানো যায় না।', 403) };
  }
  if (!user) return { response: error('লগইন করুন।', 401) };
  if (roles.length && !roles.includes(user.role)) return { response: error('এই পাতার অনুমতি আপনার নেই।', 403) };
  return { user };
}

// Basic CSRF guard for state-changing requests: if an Origin header is present
// it must match this site's own origin. (Same-origin fetch sends it; curl sends none.)
export function checkOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

// ---------- request body ----------
export async function body(request) {
  try {
    const data = await request.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

// ---------- syllabus ----------
// Syllabus JSON stored in exams.syllabus (TEXT), e.g.
// {"from_chapter":"১ম অধ্যায়","to_chapter":"৩য় অধ্যায়","chapter_names":"আলিফ-বা, হারাকাত",
//  "pages_from":1,"pages_to":10,"advice":"প্রতিদিন ১০ মিনিট করে পড়ুন।"}
// The syllabus is visible to students BEFORE the exam (so they know what to
// study); the questions stay gated by the exam window (start_at/end_at) —
// published/publish_at are about RESULTS only, not questions.
// bad stored JSON — treat it as no syllabus.
export function parseSyllabus(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return normalizeSyllabus(raw);
  try {
    const d = JSON.parse(raw);
    return d && typeof d === 'object' ? normalizeSyllabus(d) : null;
  } catch { return null; }
}
function normalizeSyllabus(d) {
  const s = {};
  for (const k of ['from_chapter', 'to_chapter', 'chapter_names', 'advice']) {
    if (typeof d[k] === 'string' && d[k].trim()) s[k] = d[k].trim().slice(0, k === 'advice' ? 1000 : 200);
  }
  for (const k of ['pages_from', 'pages_to']) {
    const n = Number(d[k]);
    if (Number.isFinite(n) && n > 0) s[k] = Math.floor(n);
  }
  return Object.keys(s).length ? s : null;
}
// Returns a normalized syllabus object, or an error string.
// Chapter range (from→to) is required — it is the core of the syllabus.
// Pages are optional (both or neither); chapter names and advice are optional.
export function validateSyllabus(d) {
  if (d === null || d === undefined || d === '') return { ok: true, value: null }; // clear
  if (typeof d !== 'object' || Array.isArray(d)) return { ok: false, error: 'সিলেবাস ঠিকমতো দেওয়া হয়নি।' };
  const s = normalizeSyllabus(d);
  if (!s || !s.from_chapter || !s.to_chapter) {
    return { ok: false, error: 'অধ্যায় (থেকে–পর্যন্ত) দুটোই দিন।' };
  }
  if ((s.pages_from && !s.pages_to) || (!s.pages_from && s.pages_to)) {
    return { ok: false, error: 'পৃষ্ঠা (থেকে–পর্যন্ত) দুটোই দিন, বা দুটোই খালি রাখুন।' };
  }
  if (s.pages_from && s.pages_to && s.pages_to < s.pages_from) {
    return { ok: false, error: 'শেষ পৃষ্ঠা শুরুর পৃষ্ঠার চেয়ে কম হতে পারে না।' };
  }
  return { ok: true, value: s };
}

// ---------- books (Google Drive downloads) ----------
// Books live in Google Drive — the app stores only the link, never the file.
// Admins paste ANY Drive link (share link, open?id=, uc link, or a bare file
// ID); it is normalised to the direct-download form so clicking "ডাউনলোড"
// starts the download at once. Anything that is not a Drive file link
// (e.g. a Drive folder link, or a non-Drive URL) is stored and used as-is.
export function extractDriveFileId(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let m = s.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  m = s.match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  // Bare file ID (Drive IDs are long, but accept anything plausibly an ID).
  if (/^[A-Za-z0-9_-]{10,}$/.test(s)) return s;
  return null;
}
export function normalizeDriveLink(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const id = extractDriveFileId(s);
  if (id) return `https://drive.google.com/uc?export=download&id=${id}`;
  return s.slice(0, 2000);
}
// A book in the private R2 bucket is stored in the same drive_link column as
// "r2:year1/<file name>.pdf". It is served by GET /api/books/:id/file only.
export function r2BookKey(link) {
  const m = /^r2:(year[1-5]\/[^/]+\.pdf)$/i.exec(String(link || ''));
  return m ? m[1] : null;
}
export function bookDownloadUrl(b) {
  return r2BookKey(b.drive_link) ? `/api/books/${encodeURIComponent(b.id)}/file` : b.drive_link;
}
// users.year is Bengali text ('১ম বর্ষ' … '৫ম বর্ষ'); books.year is 1–5.
// 'কোরআন ক্লাস' is a year-like category for Quran-class students
// (2026-12-13): it is NOT an Alim year, so yearTextToInt returns null for
// it and every Alim-year feature (books, recordings, live links, exams)
// must treat it as "no Alim year" — never as all years.
export const QURAN_CLASS = 'কোরআন ক্লাস';
export function isQuranClass(text) {
  return String(text || '').trim() === QURAN_CLASS;
}
const YEAR_NAMES_INT = { 1: '১ম বর্ষ', 2: '২য় বর্ষ', 3: '৩য় বর্ষ', 4: '৪র্থ বর্ষ', 5: '৫ম বর্ষ' };
export function yearIntToText(n) {
  return YEAR_NAMES_INT[n] || null;
}
export function yearTextToInt(text) {
  const s = String(text || '').trim();
  for (const [n, name] of Object.entries(YEAR_NAMES_INT)) {
    if (s === name) return Number(n);
  }
  return null;
}

// ---------- live class links (Google Meet, one per year) ----------
// A teacher's teaching_years is stored in users.teaching_years as a JSON
// array of year ints, e.g. '[2,3]'. NULL / empty / invalid JSON = the
// teacher teaches no year = they see no live-class links. The ADMIN sets
// it (PUT /api/admin/users/:id/teaching-years); a teacher can never set
// their own. parseTeachingYears is the lenient reader (bad data -> []);
// validateTeachingYears is the strict writer (bad value -> 400).
export function parseTeachingYears(raw) {
  if (!raw) return [];
  let arr;
  try { arr = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 5))].sort((a, b) => a - b);
}
export function validateTeachingYears(d) {
  if (!Array.isArray(d)) return { ok: false, error: 'বর্ষের তালিকা ঠিকমতো দিন।' };
  for (const v of d) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 5) return { ok: false, error: 'বর্ষ ১ম–৫ম-এর মধ্যে দিন।' };
  }
  const years = [...new Set(d.map(Number))].sort((a, b) => a - b);
  return { ok: true, value: years };
}

// ---------- teacher subjects (multi-subject) ----------
// A teacher's subjects live in users.subjects as a JSON array of subject
// strings, e.g. '["এসো নাহব শিখি ও শরহে মিয়াতে আমেল","আত-তামরীনুল কিতাবী"]'.
// users.subject stays as the FIRST subject (backward compat — old code
// and old accounts keep working). NULL / empty / invalid JSON = no
// subjects. The ADMIN sets it (PUT /api/admin/users/:id/subjects); a
// teacher can never set their own. parseSubjects is the lenient reader
// (bad data -> []); validateSubjects is the strict writer (bad value ->
// 400). teacherSubjects is the effective list for a teacher row: the
// parsed subjects, falling back to [user.subject] for accounts created
// before subjects existed.
export function parseSubjects(raw) {
  if (!raw) return [];
  let arr;
  try { arr = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const v of arr) {
    const s = String(v || '').trim().slice(0, 100);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}
export function validateSubjects(d) {
  if (!Array.isArray(d)) return { ok: false, error: 'বিষয়ের তালিকা ঠিকমতো দিন।' };
  const out = [];
  for (const v of d) {
    if (typeof v !== 'string' || !v.trim()) return { ok: false, error: 'প্রতিটি বিষয় খালি নয় এমন লেখা হতে হবে।' };
    const s = v.trim().slice(0, 100);
    if (!out.includes(s)) out.push(s);
  }
  return { ok: true, value: out };
}
export function teacherSubjects(user) {
  if (!user) return [];
  const subs = parseSubjects(user.subjects);
  if (subs.length) return subs;
  const s = String(user.subject || '').trim();
  return s ? [s] : [];
}
// A live-class link must be a real https URL. Any https host is accepted
// (the admin UI labels it a Google Meet link, but the server does not
// hard-require meet.google.com — a Meet link pasted in another form still
// works). javascript:/data:/http: are rejected — a stored link is rendered
// as an <a href> the student clicks, so it must never be a script URL.
export function validateMeetLink(raw) {
  const s = String(raw || '').trim();
  if (!s) return { ok: false, error: 'Google Meet-এর লিংক দিন।' };
  if (s.length > 2000) return { ok: false, error: 'লিংক অনেক বড়।' };
  let u;
  try { u = new URL(s); } catch { return { ok: false, error: 'লিংকটি ঠিক নয় — https:// দিয়ে শুরু হওয়া পুরো লিংক দিন।' }; }
  if (u.protocol !== 'https:') return { ok: false, error: 'লিংকটি https:// দিয়ে শুরু হতে হবে।' };
  return { ok: true, value: s };
}

// ---------- exam helpers ----------
// Pass mark for a subject cell, by that exam's max marks.
// Confirmed (Nazrin, 2026-12-05): 100-mark exam (সাময়িক/ফাইনাল) → 33;
// 50-mark exam (মাসিক) → 15. Other sizes (e.g. the demo exam, max 29):
// 33% of max, rounded up — same spirit, never invented per exam.
// The TOTAL column has no pass mark — never apply this to totals.
export function passMark(maxMarks) {
  if (maxMarks === 100) return 33;
  if (maxMarks === 50) return 15;
  return Math.ceil(maxMarks * 0.33);
}
export function isExamOpen(exam, now = new Date()) {
  const t = now.getTime();
  return t >= Date.parse(exam.start_at) && t <= Date.parse(exam.end_at);
}
export function isPublished(exam, now = new Date()) {
  if (exam.published === 1) return true;
  if (exam.publish_at) return now.getTime() >= Date.parse(exam.publish_at);
  return false;
}

// ---------- exam draft status (full question-paper flow, 2026-12-06) ----------
// A teacher's submitted paper becomes an exam with status='draft'. Drafts
// are invisible to students (and to the teacher routine/scripts lists) —
// only the admin sees them, sets the time/marks, and publishes them.
// start_at/end_at are NOT NULL in the schema, so a draft carries clearly
// marked placeholder dates that the publish step MUST replace; the
// placeholder is never shown on any student/teacher-facing page.
// Live migration (run BEFORE the code that reads status):
//   ALTER TABLE exams ADD COLUMN status TEXT NOT NULL DEFAULT 'published';
export const DRAFT_DATE_PREFIX = '2099-01-01';
export const DRAFT_START_AT = '2099-01-01T00:00:00.000Z';
export const DRAFT_END_AT = '2099-01-01T01:00:00.000Z';
export function isDraftExam(exam) { return exam && exam.status === 'draft'; }
export function isDraftPlaceholder(iso) { return typeof iso === 'string' && iso.startsWith(DRAFT_DATE_PREFIX); }
// Total marks for an exam given how many questions of each type exist.
// Required counts are capped to the available questions (a demo exam may have
// fewer questions than the spec — it still works, with a smaller total).
export function examTotal(exam, avail) {
  const nMcq = Math.min(exam.req_mcq, avail.mcq);
  const nTyped = Math.min(exam.req_typed, avail.typed);
  const nKhata = Math.min(exam.req_khata, avail.khata);
  return {
    counts: { mcq: nMcq, typed: nTyped, khata: nKhata },
    total: nMcq * exam.marks_mcq + nTyped * exam.marks_typed + nKhata * exam.marks_khata,
  };
}
export function attemptDeadline(attempt, exam) {
  const start = Date.parse(attempt.started_at) + exam.duration_min * 60000;
  return Math.min(start, Date.parse(exam.end_at));
}

// Auto-mark the MCQ answers of an attempt and refresh its total.
// Returns the new total.
export async function autoMarkAttempt(env, attempt, exam) {
  const rows = await env.EXAM_DB.prepare(
    `SELECT a.id AS aid, a.answer_text, q.correct_answer
     FROM answers a JOIN questions q ON q.id = a.question_id
     WHERE a.attempt_id = ? AND q.type = 'mcq'`
  ).bind(attempt.id).all();
  for (const r of rows.results || []) {
    const m = r.answer_text && r.correct_answer && r.answer_text === r.correct_answer ? exam.marks_mcq : 0;
    await env.EXAM_DB.prepare('UPDATE answers SET auto_marks = ? WHERE id = ?').bind(m, r.aid).run();
  }
  const tot = await env.EXAM_DB.prepare(
    `SELECT COALESCE(SUM(COALESCE(auto_marks,0) + COALESCE(marks,0)),0) AS t
     FROM answers WHERE attempt_id = ?`
  ).bind(attempt.id).first();
  const total = tot ? tot.t : 0;
  await env.EXAM_DB.prepare('UPDATE attempts SET total_marks = ? WHERE id = ?').bind(total, attempt.id).run();
  return total;
}

// Lazily settle attempts whose deadline passed without a submit:
// mark them submitted and auto-mark their MCQ. Called from teacher/admin lists.
export async function settleExpiredAttempts(env, examId) {
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(examId).first();
  if (!exam) return;
  const rows = await env.EXAM_DB.prepare(
    `SELECT * FROM attempts WHERE exam_id = ? AND status = 'in_progress'`
  ).bind(examId).all();
  for (const a of rows.results || []) {
    if (Date.now() > attemptDeadline(a, exam)) {
      await env.EXAM_DB.prepare(
        `UPDATE attempts SET status = 'submitted', submitted_at = ? WHERE id = ?`
      ).bind(new Date(attemptDeadline(a, exam)).toISOString(), a.id).run();
      await autoMarkAttempt(env, a, exam);
    }
  }
}

// Public shape of a question for the exam-taking page (never includes the answer).
export function publicQuestion(q, orderEntry) {
  if (q.type === 'mcq') {
    const opts = JSON.parse(q.options_json || '{}');
    const order = orderEntry && orderEntry.options ? orderEntry.options : ['ক', 'খ', 'গ', 'ঘ'];
    return {
      id: q.id, type: 'mcq', question: q.question, marks: q.marks,
      options: order.filter((k) => opts[k] !== undefined).map((k) => ({ key: k, text: opts[k] })),
    };
  }
  return { id: q.id, type: q.type, question: q.question, marks: q.marks };
}
