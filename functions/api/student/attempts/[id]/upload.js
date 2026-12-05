// POST /api/student/attempts/:id/upload — upload a khata photo to R2.
// Multipart: questionId + file. Max 20 MB, jpg/png/webp/heic/heif.
// iPhone-এর বড় ছবিও যাতে জমা নেওয়া যায়, সীমা ২০ MB রাখা হয়েছে; ক্লায়েন্ট
// (take.js) আপলোডের আগে ছবি ছোট করে JPEG বানিয়ে পাঠায়, তাই সাধারণত
// কয়েকশো KB-এর বেশি আসে না। HEIC ডিকোড না হলে আসল ফাইলটাও নেওয়া হয়।
import { json, error, auth, uid, attemptDeadline, nowIso, checkOrigin } from '../../../_lib/util.js';

const ALLOWED = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
const EXT_BY_NAME = { jpg: 'jpg', jpeg: 'jpg', png: 'png', webp: 'webp', heic: 'heic', heif: 'heif' };
const MAX_BYTES = 20 * 1024 * 1024;

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  if (!env.EXAM_PHOTOS) return error('ছবি জমা দেওয়ার ব্যবস্থা এখনো চালু হয়নি (R2 বাঁধা হয়নি) — অফিসকে জানান।', 500);
  const attempt = await env.EXAM_DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(params.id).first();
  if (!attempt || attempt.student_id !== a.user.id) return error('পরীক্ষা পাওয়া যায়নি।', 404);
  if (attempt.status !== 'in_progress') return error('এই পরীক্ষা ইতিমধ্যে জমা দেওয়া হয়েছে।', 403);
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(attempt.exam_id).first();
  if (Date.now() > attemptDeadline(attempt, exam) + 60000) return error('সময় শেষ হয়ে গেছে।', 403);
  let form;
  try {
    form = await request.formData();
  } catch {
    return error('ফাইল পাঠানো যায়নি।', 400);
  }
  const questionId = String(form.get('questionId') || '');
  const file = form.get('file');
  if (!questionId || !file || typeof file === 'string') return error('প্রশ্ন ও ছবি দুটোই দিন।', 400);
  const order = JSON.parse(attempt.order_json);
  if (!order.khata.includes(questionId)) return error('এই প্রশ্নে ছবি জমা দেওয়া যায় না।', 400);
  // MIME type থেকে ext, না পেলে ফাইলের নাম থেকে (কিছু ফোন HEIC-এর type খালি পাঠায়)।
  let ext = ALLOWED[file.type];
  if (!ext) {
    const m = String(file.name || '').match(/\.([a-z0-9]+)$/i);
    ext = m ? EXT_BY_NAME[m[1].toLowerCase()] : undefined;
  }
  if (!ext) return error('শুধু JPG, PNG, WebP বা HEIC ছবি দেওয়া যাবে।', 400);
  if (file.size > MAX_BYTES) return error('ছবি ২০ MB-এর বেশি হতে পারবে না।', 400);
  const key = `attempts/${attempt.id}/${questionId}-${Date.now()}.${ext}`;
  const contentType = file.type || { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' }[ext];
  await env.EXAM_PHOTOS.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType },
  });
  await env.EXAM_DB.prepare(
    `INSERT INTO answers (id, attempt_id, question_id, photo_key, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(attempt_id, question_id) DO UPDATE SET photo_key = excluded.photo_key, updated_at = excluded.updated_at`
  ).bind(uid(), attempt.id, questionId, key, nowIso()).run();
  return json({ ok: true, photo_key: key, url: `/api/photos/${key}` });
}
