// Class ratings — student side.
// GET  /api/student/ratings — MY ratings (optionally ?recording_id=<id>).
// POST /api/student/ratings — rate a class I attended:
//   { recording_id, stars (1–5), comment? }.
// One rating per student per class (UNIQUE(recording_id, student_id)) —
// a second rating for the same class is rejected with 409, and a rating
// can never be edited. stars must be an integer 1–5 (400 otherwise);
// the recording must exist (404 otherwise). Comment is optional.
import { json, error, auth, checkOrigin, body, uid, nowIso } from '../_lib/util.js';

function publicRating(r) {
  return {
    id: r.id, recording_id: r.recording_id, stars: r.stars,
    comment: r.comment || '', created_at: r.created_at,
  };
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const url = new URL(request.url);
  const recordingId = (url.searchParams.get('recording_id') || '').trim();
  const rows = recordingId
    ? await env.EXAM_DB.prepare(
      'SELECT id, recording_id, stars, comment, created_at FROM class_ratings WHERE student_id = ? AND recording_id = ? ORDER BY created_at DESC'
    ).bind(a.user.id, recordingId).all()
    : await env.EXAM_DB.prepare(
      'SELECT id, recording_id, stars, comment, created_at FROM class_ratings WHERE student_id = ? ORDER BY created_at DESC'
    ).bind(a.user.id).all();
  return json({ ratings: (rows.results || []).map(publicRating) });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['student']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const recordingId = typeof d.recording_id === 'string' ? d.recording_id.trim() : '';
  if (!recordingId) return error('কোন ক্লাসের রেটিং দিচ্ছেন, সেটা ঠিক নয়।', 400);
  const stars = Number(d.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return error('রেটিং ১–৫ তারকার মধ্যে দিন।', 400);
  }
  const comment = typeof d.comment === 'string' ? d.comment.trim().slice(0, 1000) : '';
  const rec = await env.EXAM_DB.prepare('SELECT id FROM recordings WHERE id = ?').bind(recordingId).first();
  if (!rec) return error('ক্লাসটি পাওয়া যায়নি।', 404);
  const existing = await env.EXAM_DB.prepare(
    'SELECT id FROM class_ratings WHERE recording_id = ? AND student_id = ?'
  ).bind(recordingId, a.user.id).first();
  if (existing) return error('এই ক্লাসের রেটিং আগেই দেওয়া হয়েছে — একটি ক্লাসে একবারই রেটিং দেওয়া যায়।', 409);
  const id = uid();
  await env.EXAM_DB.prepare(
    `INSERT INTO class_ratings (id, recording_id, student_id, stars, comment, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(id, recordingId, a.user.id, stars, comment || null, nowIso()).run();
  const row = await env.EXAM_DB.prepare(
    'SELECT id, recording_id, stars, comment, created_at FROM class_ratings WHERE id = ?'
  ).bind(id).first();
  return json({ rating: publicRating(row) }, 201);
}
