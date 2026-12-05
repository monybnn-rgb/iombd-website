// /api/admin/users — GET list (no password data), POST create a user.
// Students log in with their Edufy student ID; the office sets the password here.
import { json, error, auth, body, hashPassword, randomToken, checkOrigin } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const role = new URL(request.url).searchParams.get('role');
  const rows = role
    ? await env.EXAM_DB.prepare('SELECT id, name, role, year, subject, created_at FROM users WHERE role = ? ORDER BY id').bind(role).all()
    : await env.EXAM_DB.prepare('SELECT id, name, role, year, subject, created_at FROM users ORDER BY role, id').all();
  return json({ users: rows.results || [] });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d || !d.id || !d.name || !['admin', 'teacher', 'student'].includes(d.role)) {
    return error('আইডি, নাম ও ভূমিকা — তিনটাই দিন।', 400);
  }
  if (!d.password || String(d.password).length < 6) return error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 400);
  if (d.role === 'teacher' && !d.subject) return error('শিক্ষকের বিষয় দিন।', 400);
  if (d.role === 'student' && !d.year) return error('শিক্ষার্থীর বর্ষ দিন।', 400);
  const id = String(d.id).trim();
  const exists = await env.EXAM_DB.prepare('SELECT id FROM users WHERE id = ?').bind(id).first();
  if (exists) return error('এই আইডি ইতিমধ্যে আছে।', 400);
  const salt = randomToken().slice(0, 32);
  const hash = await hashPassword(salt, String(d.password));
  await env.EXAM_DB.prepare(
    `INSERT INTO users (id, name, role, year, subject, password_hash, salt) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, String(d.name).slice(0, 100), d.role,
    d.role === 'student' ? String(d.year) : null,
    d.role === 'teacher' ? String(d.subject) : null,
    hash, salt).run();
  return json({ ok: true, id }, 201);
}
