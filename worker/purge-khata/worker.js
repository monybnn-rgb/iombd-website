// IOMBD Exam App — daily purge Worker (Cloudflare Cron Trigger).
// Runs TWO purges every morning:
//   1. Khata photos older than 30 days (R2 file + photo_key cleared in D1).
//      ONLY the photo files are deleted — marks, teacher comments and results
//      are NEVER touched.
//   2. Exam data older than 365 days (1 year): old exams + their questions +
//      attempts + answers + R2 khata photos; old bank questions; orphan/old
//      attempts; old sessions. User accounts are NEVER deleted. Marks/results
//      live inside attempts/answers, so they go with the old exam — that is
//      intended (results are published in Edufy).
// Bindings needed: D1 EXAM_DB, R2 EXAM_PHOTOS. Trigger: daily cron.
// (Same logic as functions/api/_lib/purge.js — copied here because a
// standalone Worker cannot import from the Pages Functions folder.)
const PHOTO_DAYS = 30;
const DATA_DAYS = 365;

async function purgeOldPhotos(env, days) {
  const n = Number(days);
  const daysNum = Math.max(0, Math.min(365, Number.isFinite(n) ? n : PHOTO_DAYS));
  const cutoff = Date.now() - daysNum * 24 * 3600 * 1000;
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
  for (let i = 0; i < oldKeys.length; i += 100) {
    await env.EXAM_PHOTOS.delete(oldKeys.slice(i, i + 100));
  }
  for (let i = 0; i < oldKeys.length; i += 50) {
    const chunk = oldKeys.slice(i, i + 50);
    const ph = chunk.map(() => '?').join(',');
    await env.EXAM_DB.prepare(
      `UPDATE answers SET photo_key = NULL, updated_at = ? WHERE photo_key IN (${ph})`
    ).bind(new Date().toISOString(), ...chunk).run();
  }
  return { deleted: oldKeys.length, cutoff: new Date(cutoff).toISOString(), days: daysNum };
}

async function purgeOldExamData(env, days) {
  if (!env.EXAM_DB) throw new Error('ডাটাবেজ (D1) বাঁধা হয়নি।');
  const n = Number(days);
  const daysNum = Math.max(0, Math.min(3650, Number.isFinite(n) ? n : DATA_DAYS));
  const cutoff = Date.now() - daysNum * 24 * 3600 * 1000;
  const cutoffIso = new Date(cutoff).toISOString();
  const counts = {
    exams: 0, questions: 0, attempts: 0, answers: 0, photos: 0,
    bankQuestions: 0, orphanAttempts: 0, sessions: 0,
  };
  const r2Bound = !!env.EXAM_PHOTOS;
  const ph = (arr) => arr.map(() => '?').join(',');

  async function deleteAttempts(attemptIds) {
    if (!attemptIds.length) return;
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

  // ২. পুরোনো পরীক্ষা (পরীক্ষার তারিখ = start_at, না থাকলে created_at)।
  const oldExams = (await env.EXAM_DB.prepare(
    `SELECT id FROM exams WHERE COALESCE(start_at, created_at) < ? ORDER BY start_at`
  ).bind(cutoffIso).all()).results || [];
  for (let i = 0; i < oldExams.length; i += 50) {
    const chunk = oldExams.slice(i, i + 50).map((e) => e.id);
    const attRows = (await env.EXAM_DB.prepare(
      `SELECT id FROM attempts WHERE exam_id IN (${ph(chunk)})`
    ).bind(...chunk).all()).results || [];
    await deleteAttempts(attRows.map((a) => a.id));
    // ব্যাংকের প্রশ্ন ব্যাংকে থেকে যায় (হাতে পরীক্ষা মোছার মতোই)।
    await env.EXAM_DB.prepare(
      `UPDATE questions SET exam_id = NULL WHERE exam_id IN (${ph(chunk)}) AND bank = 1`
    ).bind(...chunk).run();
    const nQ = await env.EXAM_DB.prepare(
      `SELECT COUNT(*) AS n FROM questions WHERE exam_id IN (${ph(chunk)})`
    ).bind(...chunk).first();
    counts.questions += (nQ && nQ.n) || 0;
    await env.EXAM_DB.prepare(`DELETE FROM questions WHERE exam_id IN (${ph(chunk)})`).bind(...chunk).run();
    await env.EXAM_DB.prepare(`DELETE FROM exams WHERE id IN (${ph(chunk)})`).bind(...chunk).run();
    counts.exams += chunk.length;
  }

  // ৩. পুরোনো জমা (শুরু ৩৬৫ দিনের বেশি আগের)।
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

async function runBothPurges(env) {
  const photos = await purgeOldPhotos(env, PHOTO_DAYS);
  const data = await purgeOldExamData(env, DATA_DAYS);
  return { photos, data };
}

export default {
  // Cron trigger: runs once a day.
  async scheduled(event, env, ctx) {
    const r = await runBothPurges(env);
    console.log(`purge-khata: deleted ${r.photos.deleted} photos older than ${r.photos.days} days; ` +
      `deleted ${r.data.exams} exams, ${r.data.attempts} attempts, ${r.data.questions} questions, ` +
      `${r.data.bankQuestions} bank questions, ${r.data.sessions} sessions older than ${r.data.days} days`);
  },
  // Manual run (optional): open the Worker URL to purge on demand.
  async fetch(request, env) {
    const r = await runBothPurges(env);
    return Response.json({ ok: true, ...r });
  },
};
