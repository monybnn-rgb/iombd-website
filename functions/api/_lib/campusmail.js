// Campus emails sent by the admin: login details and notices.
// Every send is chosen by the admin (selected people, or a student just
// created/imported with "send login details" ticked) — nothing is sent
// automatically to everyone.
// Each send is written to email_log (created on first use), which also
// gives today's count against the Resend daily limit (free plan: 100/day;
// set env EMAIL_DAILY_LIMIT to change it, e.g. after upgrading the plan).
import { sendEmail, validateEmail, toBnDigits } from './email.js';
import { uid, hashPassword, randomToken } from './util.js';

export const CAMPUS_URL = 'https://iombd.com/campus/';
export const SIGNATURE = '— Islamic Online Madrasa Bangladesh\nঅফিস: 01647399303';
const SEND_GAP_MS = 600; // Resend allows a few requests per second

export function dailyLimit(env) {
  const n = Number(env && env.EMAIL_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 100;
}

let logReady = false;
export async function ensureEmailLog(env) {
  if (logReady) return;
  await env.EXAM_DB.prepare(`CREATE TABLE IF NOT EXISTS email_log (
    id TEXT PRIMARY KEY, user_id TEXT, to_email TEXT NOT NULL, kind TEXT NOT NULL,
    subject TEXT NOT NULL, status TEXT NOT NULL, error TEXT, sent_by TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')))`).run();
  await env.EXAM_DB.prepare('CREATE INDEX IF NOT EXISTS idx_email_log_created ON email_log(created_at)').run();
  logReady = true;
}

// Emails sent so far today (UTC day — Resend counts its daily limit the same way).
export async function sentToday(env) {
  await ensureEmailLog(env);
  const day = new Date().toISOString().slice(0, 10);
  const r = await env.EXAM_DB.prepare(`SELECT COUNT(*) AS n FROM email_log WHERE status = 'sent' AND created_at >= ?`).bind(day + 'T00:00:00Z').first();
  return Number((r && r.n) || 0);
}

// {নাম} {আইডি} {বর্ষ} in a notice are filled in per person.
export function fillPlaceholders(text, user) {
  return String(text || '')
    .replace(/\{\s*(নাম|name)\s*\}/gi, user.name || '')
    .replace(/\{\s*(আইডি|id)\s*\}/gi, user.id || '')
    .replace(/\{\s*(বর্ষ|year)\s*\}/gi, user.year || '');
}

// password: the password to show (null = not shown). hasPassword tells
// what to say instead when it is not shown.
export function buildLoginEmail({ name, id, password, hasPassword }) {
  const subject = 'তলাবা ক্যাম্পাস — আপনার লগইন তথ্য';
  let pwLine;
  if (password) pwLine = `পাসওয়ার্ড: ${password}`;
  else if (hasPassword) pwLine = 'পাসওয়ার্ড: অফিস থেকে আগে যেটি দেওয়া হয়েছে (মনে না থাকলে অফিসে যোগাযোগ করুন)';
  else pwLine = 'পাসওয়ার্ড: প্রথমবার লগইনের সময় নিজের পাসওয়ার্ড নিজে তৈরি করবেন';
  const text = `আসসালামু আলাইকুম ${name},\n\nইসলামিক অনলাইন মাদ্রাসা বাংলাদেশের অনলাইন ক্যাম্পাস "তলাবা ক্যাম্পাস"-এ আপনার অ্যাকাউন্ট তৈরি করা হয়েছে। এখানে আপনি পরীক্ষা দিতে, ফলাফল, বই, ক্লাস রেকর্ড ও লাইভ ক্লাসের লিংক দেখতে পারবেন।\n\nক্যাম্পাসের লিংক: ${CAMPUS_URL}\nআইডি: ${id}\n${pwLine}\n\nলগইনের পর চাইলে "পাসওয়ার্ড বদলান" থেকে পাসওয়ার্ড বদলাতে পারবেন। এই তথ্য কাউকে দেবেন না।\n\n${SIGNATURE}`;
  return { subject, text };
}

export function buildNoticeEmail({ subject, text, user }) {
  return {
    subject: fillPlaceholders(subject, user).slice(0, 200),
    text: `${fillPlaceholders(text, user)}\n\n${SIGNATURE}`,
  };
}

async function log(env, row) {
  await env.EXAM_DB.prepare(
    'INSERT INTO email_log (id, user_id, to_email, kind, subject, status, error, sent_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(uid(), row.user_id || null, row.to, row.kind, row.subject, row.status, row.error || null, row.sent_by || null).run();
}

// Send one email to a user and log it. Never throws.
// Returns { status: 'sent' | 'failed', error? }.
export async function sendToUser(env, { user, kind, subject, text, sentBy }) {
  const to = String(user.email || '').trim();
  let res;
  try { res = await sendEmail({ to, subject, text, env }); } catch (ex) { res = { ok: false, error: String((ex && ex.message) || ex) }; }
  const status = res.ok ? 'sent' : 'failed';
  const err = res.ok ? null : `Resend ${res.status || ''} ${res.error || ''}`.trim().slice(0, 300);
  try { await log(env, { user_id: user.id, to, kind, subject, status, error: err, sent_by: sentBy }); } catch { /* logging must not block */ }
  return res.ok ? { status } : { status, error: err };
}

export const pause = () => new Promise((r) => setTimeout(r, SEND_GAP_MS));

// Decide the password line for a login email.
// typed: what the admin typed for this person ('' = nothing).
// Returns { ok, password, setHash?, reason? }:
// - no password saved yet + typed  -> that password is saved and sent
// - saved + typed and it matches   -> sent
// - saved + typed, no match        -> refused (reason 'mismatch') unless
//                                     overwrite is true: then saved anew
// - nothing typed                  -> sent without a password line
export async function resolveLoginPassword(user, typed, overwrite) {
  const pw = String(typed || '').trim();
  if (!pw) return { ok: true, password: null };
  if (!user.password_hash) return { ok: true, password: pw, setHash: true };
  const h = await hashPassword(user.salt || '', pw);
  if (h === user.password_hash) return { ok: true, password: pw };
  if (overwrite) return { ok: true, password: pw, setHash: true };
  return { ok: false, reason: 'mismatch' };
}

export async function savePassword(env, userId, pw) {
  const salt = randomToken().slice(0, 32);
  const hash = await hashPassword(salt, pw);
  await env.EXAM_DB.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').bind(hash, salt, userId).run();
}

export function hasValidEmail(user) {
  return validateEmail(user && user.email).ok;
}

export { toBnDigits };
