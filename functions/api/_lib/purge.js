// Shared khata-photo purge: delete R2 photos older than `days` and clear
// their photo_key in the answers table. ONLY the photo files are deleted —
// marks, teacher comments and results are NEVER touched.
// Used by the admin endpoint (functions/api/admin/photos/purge.js) and by
// the cron Worker (worker/purge-khata/worker.js — same logic, copied there
// because a standalone Worker cannot import from functions/).
export async function purgeOldPhotos(env, days = 30) {  if (!env.EXAM_PHOTOS || !env.EXAM_DB) throw new Error('ছবি রাখার জায়গা (R2) বা ডাটাবেজ (D1) বাঁধা হয়নি।');
  const n = Number(days);
  const daysNum = Math.max(0, Math.min(365, Number.isFinite(n) ? n : 30));
  const cutoff = Date.now() - daysNum * 24 * 3600 * 1000;

  // List every khata photo (prefix attempts/), page by page (1000 per page).
  const oldKeys = [];
  let cursor;
  do {
    const page = await env.EXAM_PHOTOS.list({ prefix: 'attempts/', cursor, limit: 1000 });
    for (const obj of page.objects || []) {
      const uploaded = obj.uploaded instanceof Date ? obj.uploaded.getTime() : Date.parse(obj.uploaded);
      if (Number.isFinite(uploaded) && uploaded < cutoff) oldKeys.push(obj.key);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  if (!oldKeys.length) return { deleted: 0, cutoff: new Date(cutoff).toISOString(), days: daysNum };

  // Delete the files (bulk, chunked) — orphan photos (retake-এর পুরোনো ছবি)
  // সহ সব পুরোনো ছবি মুছবে।
  for (let i = 0; i < oldKeys.length; i += 100) {
    await env.EXAM_PHOTOS.delete(oldKeys.slice(i, i + 100));
  }
  // Clear photo_key on answers that pointed at the deleted photos (chunked IN).
  for (let i = 0; i < oldKeys.length; i += 50) {
    const chunk = oldKeys.slice(i, i + 50);
    const ph = chunk.map(() => '?').join(',');
    await env.EXAM_DB.prepare(
      `UPDATE answers SET photo_key = NULL, updated_at = ? WHERE photo_key IN (${ph})`
    ).bind(new Date().toISOString(), ...chunk).run();
  }
  return { deleted: oldKeys.length, cutoff: new Date(cutoff).toISOString(), days: daysNum };
}

// ---------- ১ বছরের পুরোনো পরীক্ষার তথ্য মোছা ----------
// ৩৬৫ দিনের বেশি পুরোনো পরীক্ষা + তার প্রশ্ন + জমা + উত্তর + খাতার ছবি,
// ব্যাংকের পুরোনো প্রশ্ন, অনাথ জমা/উত্তর, পুরোনো সেশন — সব মুছে যায়।
// ব্যবহারকারীর অ্যাকাউন্ট (ছাত্র/শিক্ষক/অ্যাডমিন) কখনো মোছা হয় না — ছাত্র
// বছর বছর লগইন করে (১ম বর্ষ → ২য় বর্ষ), তাই অ্যাকাউন্ট থাকবেই। নম্বর ও
// ফলাফল জমা (attempts/answers)-এর ভেতরেই থাকে, তাই পুরোনো পরীক্ষা মুছলে
// তার ফলাফলও যায় — এটাই উদ্দেশ্য (রেজাল্ট Edufy-তে প্রকাশ হয়ে থাকে)।
// পরীক্ষার তারিখ = start_at (না থাকলে created_at)। ব্যাংকের প্রশ্ন
// (bank = 1) পরীক্ষা মুছলে হাতে মোছার মতোই ব্যাংকে থেকে যায়
// (exam_id = NULL হয়) — তারপর ব্যাংকের নিয়মে (created_at ৩৬৫ দিনের বেশি
// আগের হলে) মুছে যায়। R2 বাঁধা না থাকলে (এখনো বসানো হয়নি) ছবি মোছা
// বাদ দিয়ে বাকিটা চলে — পরে ৩০ দিনের ছবি purge অনাথ ছবি মুছে দেবে।
// Used by POST /api/admin/data/purge and by the cron Worker
// (worker/purge-khata/worker.js — same logic, copied there).
export async function purgeOldExamData(env, days = 365) {
  if (!env.EXAM_DB) throw new Error('ডাটাবেজ (D1) বাঁধা হয়নি।');
  const n = Number(days);
  const daysNum = Math.max(0, Math.min(3650, Number.isFinite(n) ? n : 365));
  const cutoff = Date.now() - daysNum * 24 * 3600 * 1000;
  const cutoffIso = new Date(cutoff).toISOString();
  const counts = {
    exams: 0, questions: 0, attempts: 0, answers: 0, photos: 0,
    bankQuestions: 0, orphanAttempts: 0, sessions: 0,
  };
  const r2Bound = !!env.EXAM_PHOTOS;
  const ph = (arr) => arr.map(() => '?').join(',');

  // একগুচ্ছ জমা (attempt) মুছুন: R2 ছবি → উত্তর → জমা। সারি গুনে তারপর মুছুন।
  async function deleteAttempts(attemptIds) {
    if (!attemptIds.length) return;
    // R2 ছবি আগে (যে জমাগুলো মুছবে, তাদের উত্তরের photo_key)।
    const keys = [];
    for (let i = 0; i < attemptIds.length; i += 50) {
      const chunk = attemptIds.slice(i, i + 50);
      const rows = (await env.EXAM_DB.prepare(
        `SELECT photo_key FROM answers WHERE attempt_id IN (${ph(chunk)}) AND photo_key IS NOT NULL`
      ).bind(...chunk).all()).results || [];
      for (const r of rows) if (r.photo_key) keys.push(r.photo_key);
    }
    if (keys.length && r2Bound) {
      for (let i = 0; i < keys.length; i += 100) {
        await env.EXAM_PHOTOS.delete(keys.slice(i, i + 100));
      }
      counts.photos += keys.length;
    }
    for (let i = 0; i < attemptIds.length; i += 50) {
      const chunk = attemptIds.slice(i, i + 50);
      const nAns = await env.EXAM_DB.prepare(
        `SELECT COUNT(*) AS n FROM answers WHERE attempt_id IN (${ph(chunk)})`
      ).bind(...chunk).first();
      counts.answers += (nAns && nAns.n) || 0;
      await env.EXAM_DB.prepare(`DELETE FROM answers WHERE attempt_id IN (${ph(chunk)})`).bind(...chunk).run();
      await env.EXAM_DB.prepare(`DELETE FROM attempts WHERE id IN (${ph(chunk)})`).bind(...chunk).run();
      counts.attempts += chunk.length;
    }
  }

  // ১. অনাথ জমা (পরীক্ষা আর নেই) — সবার আগে: অনাথ উত্তরের question_id
  // যেকোনো পরীক্ষার প্রশ্নের দিকে থাকতে পারে, তাই প্রশ্ন মোছার আগেই
  // অনাথ জমা+উত্তর মুছে ফেলতে হয় (নইলে FK আটকায়)।
  const orphans = (await env.EXAM_DB.prepare(
    `SELECT id FROM attempts WHERE exam_id NOT IN (SELECT id FROM exams)`
  ).bind().all()).results || [];
  if (orphans.length) {
    counts.orphanAttempts = orphans.length;
    await deleteAttempts(orphans.map((a) => a.id));
  }

  // ২. পুরোনো পরীক্ষা (পরীক্ষার তারিখ ৩৬৫ দিনের বেশি আগের)।
  const oldExams = (await env.EXAM_DB.prepare(
    `SELECT id FROM exams WHERE COALESCE(start_at, created_at) < ? ORDER BY start_at`
  ).bind(cutoffIso).all()).results || [];
  for (let i = 0; i < oldExams.length; i += 50) {
    const chunk = oldExams.slice(i, i + 50).map((e) => e.id);
    // ওই পরীক্ষাগুলোর জমা + উত্তর + ছবি।
    const attRows = (await env.EXAM_DB.prepare(
      `SELECT id FROM attempts WHERE exam_id IN (${ph(chunk)})`
    ).bind(...chunk).all()).results || [];
    await deleteAttempts(attRows.map((a) => a.id));
    // ব্যাংকের প্রশ্ন ব্যাংকে থেকে যায় (হাতে পরীক্ষা মোছার মতোই)।
    await env.EXAM_DB.prepare(
      `UPDATE questions SET exam_id = NULL WHERE exam_id IN (${ph(chunk)}) AND bank = 1`
    ).bind(...chunk).run();
    // শুধু পরীক্ষার প্রশ্ন মুছুন।
    const nQ = await env.EXAM_DB.prepare(
      `SELECT COUNT(*) AS n FROM questions WHERE exam_id IN (${ph(chunk)})`
    ).bind(...chunk).first();
    counts.questions += (nQ && nQ.n) || 0;
    await env.EXAM_DB.prepare(`DELETE FROM questions WHERE exam_id IN (${ph(chunk)})`).bind(...chunk).run();
    await env.EXAM_DB.prepare(`DELETE FROM exams WHERE id IN (${ph(chunk)})`).bind(...chunk).run();
    counts.exams += chunk.length;
  }

  // ৩. পুরোনো জমা (শুরু ৩৬৫ দিনের বেশি আগের) — পরীক্ষা কোনোভাবে থেকে গেলেও।
  const oldAttempts = (await env.EXAM_DB.prepare(
    `SELECT id FROM attempts WHERE COALESCE(started_at, created_at) < ?`
  ).bind(cutoffIso).all()).results || [];
  await deleteAttempts(oldAttempts.map((a) => a.id));

  // ৪. ব্যাংকের পুরোনো প্রশ্ন (কোনো পরীক্ষায় নেই, তৈরি ৩৬৫ দিনের বেশি আগের)।
  const nBank = await env.EXAM_DB.prepare(
    `SELECT COUNT(*) AS n FROM questions WHERE exam_id IS NULL AND created_at < ?`
  ).bind(cutoffIso).first();
  counts.bankQuestions = (nBank && nBank.n) || 0;
  await env.EXAM_DB.prepare(
    `DELETE FROM questions WHERE exam_id IS NULL AND created_at < ?`
  ).bind(cutoffIso).run();

  // ৫. পুরোনো সেশন (অনেক আগেই মেয়াদ শেষ)।
  const nSes = await env.EXAM_DB.prepare(
    `SELECT COUNT(*) AS n FROM sessions WHERE created_at < ?`
  ).bind(cutoffIso).first();
  counts.sessions = (nSes && nSes.n) || 0;
  await env.EXAM_DB.prepare(`DELETE FROM sessions WHERE created_at < ?`).bind(cutoffIso).run();

  return { ...counts, r2: r2Bound, cutoff: cutoffIso, days: daysNum };
}
