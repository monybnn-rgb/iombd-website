// Support chat: a student or teacher writes from their own panel, only the
// office (admin panel) reads and answers. Users can never write to each other.
//
// support_messages: every message, one row each.
// support_threads:  one row per person: the last message (for the office's
//                   list) and `waiting` = the office still has to answer.
// The tables are created on first use, so no manual migration is needed.
// Names are kept as text and there are no foreign keys to users, so a chat
// never blocks deleting an account (accounts.js deletes the chat with it).
import { nowIso } from './util.js';

export const MAX_TEXT = 2000;
export const HISTORY = 200; // newest messages sent to a panel
const NO_STORE = { 'cache-control': 'no-store' };
export { NO_STORE };

let ready = false;
export async function ensureSupport(env) {
  if (ready) return;
  await env.EXAM_DB.batch([
    env.EXAM_DB.prepare(`CREATE TABLE IF NOT EXISTS support_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      from_admin INTEGER NOT NULL DEFAULT 0,
      admin_id TEXT,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    env.EXAM_DB.prepare('CREATE INDEX IF NOT EXISTS idx_support_user ON support_messages (user_id, id)'),
    env.EXAM_DB.prepare(`CREATE TABLE IF NOT EXISTS support_threads (
      user_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      last_id INTEGER NOT NULL DEFAULT 0,
      last_user_id INTEGER NOT NULL DEFAULT 0,
      seen_id INTEGER NOT NULL DEFAULT 0,
      waiting INTEGER NOT NULL DEFAULT 0
    )`),
    env.EXAM_DB.prepare('CREATE INDEX IF NOT EXISTS idx_support_waiting ON support_threads (waiting, last_id)'),
  ]);
  ready = true;
}

// Trimmed message text, or null when it is empty or too long.
export function cleanText(v) {
  const s = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '';
  return s && s.length <= MAX_TEXT ? s : null;
}

// Newest messages of one person, oldest first. `after` = only newer ones.
export async function getMessages(env, userId, after = 0) {
  const rows = (await env.EXAM_DB.prepare(
    `SELECT id, from_admin, text, created_at FROM support_messages
     WHERE user_id = ? AND id > ? ORDER BY id DESC LIMIT ${HISTORY}`
  ).bind(userId, after).all()).results || [];
  return rows.reverse().map((m) => ({ ...m, from_admin: !!m.from_admin }));
}

export function insertMessage(env, userId, text, adminId = null) {
  return env.EXAM_DB.prepare(
    'INSERT INTO support_messages (user_id, from_admin, admin_id, text, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(userId, adminId ? 1 : 0, adminId, text, nowIso());
}

export const toId = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
