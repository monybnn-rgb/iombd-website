// POST /api/admin/users/import — upload an .xlsx file of students (Edufy ID,
// name, year) and upsert them by Edufy ID.
// - New student: created with NO password (password_hash='' / salt='') —
//   the student sets their own password on first login.
// - Existing student: name/year updated, but the password is NEVER touched.
// - Email (optional column): saved when the cell has one; an empty cell
//   leaves an existing student's saved email as it is.
// - An ID that belongs to a teacher/admin is skipped (reported, not imported).
// Returns { added, updated, skipped, errors } — one error string per bad row.
import { json, error, auth, checkOrigin } from '../../_lib/util.js';
import { parseStudentXlsx } from '../../_lib/xlsx.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  let form;
  try {
    form = await request.formData();
  } catch {
    return error('ফাইল পাঠানো যায়নি।', 400);
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') return error('Excel (.xlsx) ফাইল দিন।', 400);
  if (!/\.xlsx$/i.test(file.name || '')) return error('শুধু .xlsx ফাইল দেওয়া যাবে।', 400);
  if (file.size > 5 * 1024 * 1024) return error('ফাইল ৫ MB-এর বেশি হতে পারবে না।', 400);
  const { students, errors, warnings = [] } = await parseStudentXlsx(await file.arrayBuffer());
  let added = 0, updated = 0;
  for (const s of students) {
    const existing = await env.EXAM_DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(s.id).first();
    if (existing) {
      if (existing.role !== 'student') {
        const who = existing.role === 'teacher' ? 'শিক্ষকের' : 'অ্যাডমিনের';
        errors.push(`‘${s.id}’ — এই আইডি একজন ${who}, তাই শিক্ষার্থী হিসেবে যোগ করা হয়নি`);
        continue;
      }
      await env.EXAM_DB.prepare('UPDATE users SET name = ?, year = ?, email = COALESCE(?, email) WHERE id = ?')
        .bind(s.name, s.year, s.email || null, s.id).run();
      updated++;
    } else {
      await env.EXAM_DB.prepare(
        `INSERT INTO users (id, name, role, year, subject, email, password_hash, salt)
         VALUES (?, ?, 'student', ?, NULL, ?, '', '')`
      ).bind(s.id, s.name, s.year, s.email || null).run();
      added++;
    }
  }
  // warnings (a bad email) did not skip the row, so they are listed but not
  // counted as skipped.
  return json({ added, updated, skipped: errors.length, errors: [...errors, ...warnings] });
}
