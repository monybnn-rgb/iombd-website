// Invite (referral) system. Every student and teacher has an invite code made
// from their own ID: IOMBD-<id>. A new student types it once, on the first
// login (setup-password); the office approves it; only then is money added to
// the code owner's balance. The office takes it off again when a month's fee
// is paid from it (student) or when it is paid with the salary (teacher).
// The campus only keeps this book — the real fee stays in Edufy.
//
// invite_referrals: one row per NEW student (UNIQUE), so nobody is paid twice.
// invite_ledger:    every plus (credit) and minus (debit). Balance = the sum;
//                   it is never stored, so it cannot drift from the entries.
// invite_closed:    accounts whose password the office cleared — they get the
//                   "new password" screen again but are not new admissions.
// The tables are created on first use, so no manual migration is needed.
// They hold names as text and have no foreign keys to users on purpose.
import { uid, nowIso, isInactive } from './util.js';

export const DEFAULT_AMOUNT = 500;
export const MAX_AMOUNT = 100000;

let ready = false;
export async function ensureInvite(env) {
  if (ready) return;
  await env.EXAM_DB.batch([
    env.EXAM_DB.prepare(`CREATE TABLE IF NOT EXISTS invite_referrals (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL UNIQUE,
      student_name TEXT NOT NULL,
      referrer_id TEXT NOT NULL,
      referrer_name TEXT NOT NULL,
      referrer_role TEXT NOT NULL,
      amount INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by TEXT,
      decided_at TEXT,
      decided_by TEXT
    )`),
    env.EXAM_DB.prepare('CREATE INDEX IF NOT EXISTS idx_invite_referrer ON invite_referrals (referrer_id)'),
    env.EXAM_DB.prepare(`CREATE TABLE IF NOT EXISTS invite_ledger (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      amount INTEGER NOT NULL,
      referral_id TEXT UNIQUE,
      month TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      created_by TEXT
    )`),
    env.EXAM_DB.prepare('CREATE INDEX IF NOT EXISTS idx_invite_ledger_user ON invite_ledger (user_id)'),
    env.EXAM_DB.prepare('CREATE TABLE IF NOT EXISTS invite_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)'),
    env.EXAM_DB.prepare('CREATE TABLE IF NOT EXISTS invite_closed (user_id TEXT PRIMARY KEY, created_at TEXT NOT NULL)'),
  ]);
  ready = true;
}

export const codeOf = (id) => 'IOMBD-' + id;

export function validInviteAmount(v) {
  const n = Number(v);
  return v !== null && v !== '' && Number.isInteger(n) && n > 0 && n <= MAX_AMOUNT ? n : null;
}
export async function getInviteAmount(env) {
  const r = await env.EXAM_DB.prepare(`SELECT value FROM invite_settings WHERE key = 'amount'`).first();
  return (r && validInviteAmount(r.value)) || DEFAULT_AMOUNT;
}

// The active student/teacher a typed code belongs to, or null. Accepts Bengali
// digits, small letters, spaces, and the code without its "IOMBD-" part.
export async function findReferrer(env, raw) {
  const s = String(raw || '').slice(0, 100)
    .replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d))
    .replace(/[\s\u200b-\u200d\ufeff]/g, '').replace(/[‐-―−]/g, '-').toUpperCase();
  if (!s) return null;
  for (const id of [...new Set([s.replace(/^IOMBD-?/, ''), s])]) {
    if (!id) continue;
    const u = await env.EXAM_DB.prepare(
      `SELECT * FROM users WHERE UPPER(id) = ? AND role IN ('student', 'teacher') ORDER BY id = ? DESC LIMIT 1`
    ).bind(id, id).first();
    if (u) return isInactive(u) ? null : u;
  }
  return null;
}

// May this account still give an invite code on the "new password" screen?
export async function canUseCode(env, user) {
  if (!user || user.role !== 'student' || user.password_hash) return false;
  await ensureInvite(env);
  const r = await env.EXAM_DB.prepare(
    `SELECT 1 AS x FROM invite_referrals WHERE student_id = ?1 UNION SELECT 1 FROM invite_closed WHERE user_id = ?1`
  ).bind(user.id).first();
  return !r;
}

// Called when the office clears a password: the next "new password" screen of
// this account is not a first login any more.
export async function closeInviteFor(env, userId) {
  await ensureInvite(env);
  await env.EXAM_DB.prepare('INSERT OR IGNORE INTO invite_closed (user_id, created_at) VALUES (?, ?)').bind(userId, nowIso()).run();
}

export function insertReferralStmt(env, student, referrer, source, by = null) {
  return env.EXAM_DB.prepare(
    `INSERT INTO invite_referrals (id, student_id, student_name, referrer_id, referrer_name, referrer_role, status, source, created_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
  ).bind(uid(), student.id, student.name, referrer.id, referrer.name, referrer.role, source, nowIso(), by);
}

export const BALANCE_SQL = `(SELECT COALESCE(SUM(CASE kind WHEN 'credit' THEN amount ELSE -amount END), 0) FROM invite_ledger WHERE user_id = ?)`;

export async function getLedger(env, userId) {
  return (await env.EXAM_DB.prepare(
    `SELECT l.id, l.kind, l.amount, l.month, l.note, l.created_at, l.referral_id, r.student_id, r.student_name
     FROM invite_ledger l LEFT JOIN invite_referrals r ON r.id = l.referral_id
     WHERE l.user_id = ? ORDER BY l.created_at DESC, l.rowid DESC`
  ).bind(userId).all()).results || [];
}

export function totals(ledger) {
  const sum = (k) => ledger.filter((l) => l.kind === k).reduce((t, l) => t + l.amount, 0);
  const earned = sum('credit'), used = sum('debit');
  return { joined: ledger.filter((l) => l.kind === 'credit').length, earned, used, balance: earned - used };
}
