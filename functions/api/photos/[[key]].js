// GET /api/photos/* — serve a khata photo from R2, only to someone allowed to see it:
// the student who owns the attempt, a teacher of that exam's subject, or an admin.
// URL: /api/photos/attempts/<attemptId>/<file>
import { error, getUser } from '../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request, params } = context;
  const key = Array.isArray(params.key) ? params.key.join('/') : String(params.key || '');
  if (!key.startsWith('attempts/')) return error('ছবি পাওয়া যায়নি।', 404);
  const user = await getUser(env, request);
  if (!user) return error('লগইন করুন।', 401);
  if (!env.EXAM_PHOTOS) return error('ছবি রাখার জায়গা (R2) বাঁধা হয়নি।', 500);
  const attemptId = key.split('/')[1];
  const attempt = await env.EXAM_DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(attemptId).first();
  if (!attempt) return error('ছবি পাওয়া যায়নি।', 404);
  const exam = await env.EXAM_DB.prepare('SELECT subject FROM exams WHERE id = ?').bind(attempt.exam_id).first();
  const allowed =
    user.role === 'admin' ||
    attempt.student_id === user.id ||
    (user.role === 'teacher' && exam && exam.subject === user.subject);
  if (!allowed) return error('এই ছবি দেখার অনুমতি আপনার নেই।', 403);
  const obj = await env.EXAM_PHOTOS.get(key);
  if (!obj) return error('ছবি পাওয়া যায়নি।', 404);
  const ext = key.split('.').pop().toLowerCase();
  const type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' }[ext] || 'image/jpeg';
  return new Response(obj.body, {
    headers: { 'content-type': type, 'cache-control': 'private, max-age=3600' },
  });
}
