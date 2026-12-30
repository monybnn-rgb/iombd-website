// Deleting student/teacher accounts safely (2026-12-13).
// The database keeps foreign keys ON (schema: PRAGMA foreign_keys = ON), so
// a user row cannot be deleted while other rows still point at it:
//   - attempts.student_id  -> a student who sat any exam
//   - teacher_payments.teacher_id -> a teacher who was paid
//   - salary_memos / recordings -> a teacher with salary/class records
//   - quran_assignments / quran_routine -> কোরআন ক্লাস student or teacher
//     (salary module, 2026-12-14 merge: never delete salary records)
//   - invite_ledger / a pending invite -> money belongs to this account
//     (as the code's owner), so it is skipped too (reason 'invite')
// (sessions are deleted first; class_ratings cascade on their own.)
// accountRecords() reports who has such records so the admin panel can warn
// BEFORE anything is deleted. deleteAccounts() then:
//   - deletes a student's exam records (answers, khata photos, attempts)
//     only when withExamData is true — otherwise that student is skipped;
//   - never deletes salary records: a paid teacher is skipped (the admin can
//     set them Inactive instead);
//   - never touches admin accounts or the acting admin's own account.

const ph = (arr) => arr.map(() => '?').join(',');

async function safeAll(env, sql, binds) {
  try {
    return (await env.EXAM_DB.prepare(sql).bind(...binds).all()).results || [];
  } catch {
    return []; // table not present on this database — nothing to report
  }
}

// -> { roles, exams: {id: nAttempts}, payments: {id: n}, quran: {id: n}, invite: {id: n} }
export async function accountRecords(env, ids) {
  const roles = {}, exams = {}, payments = {}, quran = {}, invite = {};
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    for (const r of await safeAll(env, `SELECT id, role FROM users WHERE id IN (${ph(chunk)})`, chunk)) roles[r.id] = r.role;
    for (const r of await safeAll(env, `SELECT student_id AS id, COUNT(*) AS n FROM attempts WHERE student_id IN (${ph(chunk)}) GROUP BY student_id`, chunk)) exams[r.id] = r.n;
    for (const r of await safeAll(env, `SELECT teacher_id AS id, COUNT(*) AS n FROM teacher_payments WHERE teacher_id IN (${ph(chunk)}) GROUP BY teacher_id`, chunk)) payments[r.id] = (payments[r.id] || 0) + r.n;
    for (const r of await safeAll(env, `SELECT teacher_id AS id, COUNT(*) AS n FROM salary_memos WHERE teacher_id IN (${ph(chunk)}) GROUP BY teacher_id`, chunk)) payments[r.id] = (payments[r.id] || 0) + r.n;
    for (const r of await safeAll(env, `SELECT teacher_id AS id, COUNT(*) AS n FROM recordings WHERE teacher_id IN (${ph(chunk)}) GROUP BY teacher_id`, chunk)) payments[r.id] = (payments[r.id] || 0) + r.n;
    for (const r of await safeAll(env, `SELECT user_id AS id, COUNT(*) AS n FROM invite_ledger WHERE user_id IN (${ph(chunk)}) GROUP BY user_id`, chunk)) invite[r.id] = r.n;
    for (const r of await safeAll(env, `SELECT referrer_id AS id, COUNT(*) AS n FROM invite_referrals WHERE status = 'pending' AND referrer_id IN (${ph(chunk)}) GROUP BY referrer_id`, chunk)) invite[r.id] = (invite[r.id] || 0) + r.n;
    for (const tbl of ['quran_assignments', 'quran_routine']) {
      for (const r of await safeAll(env, `SELECT student_id AS id, COUNT(*) AS n FROM ${tbl} WHERE student_id IN (${ph(chunk)}) GROUP BY student_id`, chunk)) quran[r.id] = (quran[r.id] || 0) + r.n;
      for (const r of await safeAll(env, `SELECT teacher_id AS id, COUNT(*) AS n FROM ${tbl} WHERE teacher_id IN (${ph(chunk)}) GROUP BY teacher_id`, chunk)) quran[r.id] = (quran[r.id] || 0) + r.n;
    }
  }
  return { roles, exams, payments, quran, invite };
}

// -> { deleted: [ids], skipped: [{ id, reason }], attempts, photos }
// reason: 'not_found' | 'admin' | 'self' | 'exams' | 'payments' | 'quran' | 'invite'
export async function deleteAccounts(env, ids, { withExamData = false, selfId = null } = {}) {
  const rec = await accountRecords(env, ids);
  const deleted = [], skipped = [];
  const examStudents = [];
  for (const id of ids) {
    const role = rec.roles[id];
    if (!role) { skipped.push({ id, reason: 'not_found' }); continue; }
    if (role !== 'student' && role !== 'teacher') { skipped.push({ id, reason: 'admin' }); continue; }
    if (id === selfId) { skipped.push({ id, reason: 'self' }); continue; }
    if (rec.payments[id]) { skipped.push({ id, reason: 'payments' }); continue; }
    if (rec.quran && rec.quran[id]) { skipped.push({ id, reason: 'quran' }); continue; }
    if (rec.invite[id]) { skipped.push({ id, reason: 'invite' }); continue; }
    if (rec.exams[id]) {
      if (!withExamData) { skipped.push({ id, reason: 'exams' }); continue; }
      examStudents.push(id);
    }
    deleted.push(id);
  }

  // Exam records of the students being deleted: photos -> answers -> attempts.
  let nAttempts = 0, nPhotos = 0;
  for (let i = 0; i < examStudents.length; i += 50) {
    const chunk = examStudents.slice(i, i + 50);
    const attIds = (await safeAll(env, `SELECT id FROM attempts WHERE student_id IN (${ph(chunk)})`, chunk)).map((r) => r.id);
    for (let j = 0; j < attIds.length; j += 50) {
      const ac = attIds.slice(j, j + 50);
      const keys = (await safeAll(env, `SELECT photo_key FROM answers WHERE attempt_id IN (${ph(ac)}) AND photo_key IS NOT NULL`, ac))
        .map((r) => r.photo_key).filter(Boolean);
      if (keys.length && env.EXAM_PHOTOS) {
        for (let k = 0; k < keys.length; k += 100) await env.EXAM_PHOTOS.delete(keys.slice(k, k + 100));
        nPhotos += keys.length;
      }
      await env.EXAM_DB.batch([
        env.EXAM_DB.prepare(`DELETE FROM answers WHERE attempt_id IN (${ph(ac)})`).bind(...ac),
        env.EXAM_DB.prepare(`DELETE FROM attempts WHERE id IN (${ph(ac)})`).bind(...ac),
      ]);
      nAttempts += ac.length;
    }
  }

  // The accounts themselves (sessions first — they point at users).
  for (let i = 0; i < deleted.length; i += 50) {
    const chunk = deleted.slice(i, i + 50);
    await env.EXAM_DB.batch([
      env.EXAM_DB.prepare(`DELETE FROM sessions WHERE user_id IN (${ph(chunk)})`).bind(...chunk),
      env.EXAM_DB.prepare(`DELETE FROM users WHERE id IN (${ph(chunk)}) AND role IN ('student','teacher')`).bind(...chunk),
    ]);
    // A deleted student's waiting invite entry goes with the account.
    for (const sql of [`DELETE FROM invite_referrals WHERE status != 'approved' AND student_id IN (${ph(chunk)})`,
      `DELETE FROM invite_closed WHERE user_id IN (${ph(chunk)})`,
      // ... and so does the person's support chat with the office.
      `DELETE FROM support_messages WHERE user_id IN (${ph(chunk)})`,
      `DELETE FROM support_threads WHERE user_id IN (${ph(chunk)})`]) {
      try { await env.EXAM_DB.prepare(sql).bind(...chunk).run(); } catch { /* tables not made yet */ }
    }
  }
  return { deleted, skipped, attempts: nAttempts, photos: nPhotos };
}
