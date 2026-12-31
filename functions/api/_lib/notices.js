// Notice board (2026-12-31, Nazrin): the office posts a notice from the
// admin panel and picks who it is for — teachers, students of one or more
// years, the Quran class, or everybody. Teachers and students see it in
// their own panel: a bell with the unread count, the list behind it, and
// the latest notice as a card on সারসংক্ষেপ. An "urgent" notice stays
// pinned as a red card until the office turns it off.
//
// notices.audience is a JSON array of tokens:
//   'teachers' | 'y1' | 'y2' | 'y3' | 'y4' | 'quran' | 'all'
// 'all' is stored alone and matches everybody. notice_reads holds one
// row per person per notice they have opened, so the unread count is
// right on every device. notices.website = 1 also puts the notice on the
// public notice board (iombd.com/notice-board/, /api/website-notices); such
// a notice may have no campus audience at all. The tables are created on first use, so no
// manual migration is needed. No foreign keys: deleting an account or a
// notice never blocks on the other table.
import { nowIso, yearTextToInt, isQuranClass } from './util.js';

export const AUDIENCES = ['teachers', 'y1', 'y2', 'y3', 'y4', 'quran', 'all'];
export const MAX_TITLE = 200;
export const MAX_BODY = 4000;
export const HISTORY = 50; // newest notices sent to a panel
const NO_STORE = { 'cache-control': 'no-store' };
export { NO_STORE };

let ready = false;
export async function ensureNotices(env) {
  if (ready) return;
  await env.EXAM_DB.batch([
    env.EXAM_DB.prepare(`CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      audience TEXT NOT NULL,
      urgent INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT,
      created_at TEXT NOT NULL
    )`),
    env.EXAM_DB.prepare('CREATE INDEX IF NOT EXISTS idx_notices_active ON notices (active, id)'),
    env.EXAM_DB.prepare(`CREATE TABLE IF NOT EXISTS notice_reads (
      notice_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      read_at TEXT NOT NULL,
      PRIMARY KEY (notice_id, user_id)
    )`),
    env.EXAM_DB.prepare('CREATE INDEX IF NOT EXISTS idx_notice_reads_user ON notice_reads (user_id)'),
  ]);
  // Added after the table went live, so existing databases need the column.
  const cols = (await env.EXAM_DB.prepare('PRAGMA table_info(notices)').all()).results || [];
  if (!cols.some((c) => c.name === 'website')) {
    try {
      await env.EXAM_DB.prepare('ALTER TABLE notices ADD COLUMN website INTEGER NOT NULL DEFAULT 0').run();
    } catch (e) {
      // Another request added it at the same moment: fine.
      if (!/duplicate column/i.test(String(e && e.message))) throw e;
    }
  }
  ready = true;
}

// The audience tokens one logged-in person belongs to. A teacher matches
// 'teachers'; a student matches their year token (১ম বর্ষ -> 'y1') or
// 'quran' for the Quran class. Everybody matches 'all'. A student whose
// year is none of these (e.g. ৫ম বর্ষ, not offered yet) still gets 'all'.
export function userAudiences(user) {
  const out = ['all'];
  if (!user) return out;
  if (user.role === 'teacher') out.push('teachers');
  if (user.role === 'student') {
    if (isQuranClass(user.year)) out.push('quran');
    else {
      const y = yearTextToInt(user.year);
      if (y >= 1 && y <= 4) out.push('y' + y);
    }
  }
  return out;
}

export function parseAudience(raw) {
  let arr = raw;
  if (typeof raw === 'string') {
    try { arr = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.filter((a) => AUDIENCES.includes(a)))];
}

// Does this notice reach this person?
export function noticeForUser(notice, user) {
  const mine = userAudiences(user);
  return parseAudience(notice.audience).some((a) => mine.includes(a));
}

// Validate what the admin sent. Returns { ok, value } or { ok:false, error }.
export function validateNotice(d) {
  const title = typeof (d && d.title) === 'string' ? d.title.trim() : '';
  const text = typeof (d && d.body) === 'string' ? d.body.replace(/\r\n?/g, '\n').trim() : '';
  if (!title) return { ok: false, error: 'নোটিশের শিরোনাম লিখুন।' };
  if (title.length > MAX_TITLE) return { ok: false, error: `শিরোনাম সর্বোচ্চ ${MAX_TITLE} অক্ষর।` };
  if (!text) return { ok: false, error: 'নোটিশের বিস্তারিত লিখুন।' };
  if (text.length > MAX_BODY) return { ok: false, error: `বিস্তারিত সর্বোচ্চ ${MAX_BODY} অক্ষর।` };
  let audience = parseAudience(d && d.audience);
  const website = !!(d && d.website);
  if (!audience.length && !website) return { ok: false, error: 'কাদের জন্য নোটিশটি, তা select করুন।' };
  if (audience.includes('all')) audience = ['all'];
  return { ok: true, value: { title, body: text, audience, urgent: !!(d && d.urgent), website } };
}

// Newest active notices for one person, newest first, each with `read`.
// Audience is matched here (not in SQL) so the token rules live in one
// place; the newest 200 active notices are scanned, 50 returned.
export async function noticesForUser(env, user) {
  const rows = (await env.EXAM_DB.prepare(
    `SELECT n.id, n.title, n.body, n.audience, n.urgent, n.created_at,
       (r.notice_id IS NOT NULL) AS is_read
     FROM notices n
     LEFT JOIN notice_reads r ON r.notice_id = n.id AND r.user_id = ?
     WHERE n.active = 1 ORDER BY n.id DESC LIMIT 200`
  ).bind(user.id).all()).results || [];
  return rows
    .filter((n) => noticeForUser(n, user))
    .slice(0, HISTORY)
    .map((n) => ({
      id: n.id, title: n.title, body: n.body, urgent: !!n.urgent,
      created_at: n.created_at, read: !!n.is_read,
    }));
}

// Active notices the office also put on the public website. Only what the
// public page shows is returned: no audience, author or read counts.
export async function websiteNotices(env, limit = HISTORY) {
  const rows = (await env.EXAM_DB.prepare(
    `SELECT title, body, urgent, created_at FROM notices
     WHERE active = 1 AND website = 1 ORDER BY id DESC LIMIT ?`
  ).bind(limit).all()).results || [];
  return rows.map((n) => ({ ...n, urgent: !!n.urgent }));
}

export const unreadOf = (list) => list.filter((n) => !n.read).length;

// Mark notices read for one person. Only ids that are active AND meant
// for this person are recorded — a made-up id changes nothing.
export async function markRead(env, user, ids) {
  const wanted = [...new Set((Array.isArray(ids) ? ids : [])
    .map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
  if (!wanted.length) return 0;
  const mine = new Set((await noticesForUser(env, user)).map((n) => n.id));
  const ok = wanted.filter((id) => mine.has(id));
  if (!ok.length) return 0;
  const at = nowIso();
  await env.EXAM_DB.batch(ok.map((id) => env.EXAM_DB.prepare(
    'INSERT OR IGNORE INTO notice_reads (notice_id, user_id, read_at) VALUES (?, ?, ?)'
  ).bind(id, user.id, at)));
  return ok.length;
}
