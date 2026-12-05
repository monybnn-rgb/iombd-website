// POST /api/admin/exams/:id/import — upload an .xlsx file, parse it server-side,
// return the parsed questions for preview (nothing is saved yet).
// The admin confirms on /import-confirm.
import { json, error, auth, checkOrigin } from '../../../_lib/util.js';
import { parseXlsx } from '../../../_lib/xlsx.js';

export async function onRequestPost(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const exam = await env.EXAM_DB.prepare('SELECT * FROM exams WHERE id = ?').bind(params.id).first();
  if (!exam) return error('পরীক্ষা পাওয়া যায়নি।', 404);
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
  const { questions, errors } = await parseXlsx(await file.arrayBuffer());
  // Only this exam's subject belongs here; other subjects are reported, not imported.
  const kept = [];
  for (const q of questions) {
    if (q.subject === exam.subject) kept.push(q);
    else errors.push(`‘${q.question.slice(0, 40)}…’ — বিষয় ‘${q.subject}’ এই পরীক্ষার নয়, বাদ দেওয়া হয়েছে`);
  }
  return json({ questions: kept, errors, total_rows: questions.length + errors.length });
}
