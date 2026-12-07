// /api/admin/exams — GET list (with question + attempt counts), POST create.
import { json, error, auth, body, uid, checkOrigin } from '../_lib/util.js';

const TYPES = ['মাসিক', 'প্রথম সাময়িক', 'দ্বিতীয় সাময়িক', 'বার্ষিক পরীক্ষা'];
// Shared with POST /api/teacher/paper (full question-paper flow): a draft
// paper's marks / required counts / duration come from these defaults.
export const EXAM_DEFAULTS = {
  'মাসিক': { marks_mcq: 3, marks_typed: 6, marks_khata: 14, req_mcq: 8, req_typed: 2, req_khata: 1, duration_min: 60 },
  'প্রথম সাময়িক': { marks_mcq: 4, marks_typed: 5, marks_khata: 10, req_mcq: 10, req_typed: 4, req_khata: 4, duration_min: 120 },
  'দ্বিতীয় সাময়িক': { marks_mcq: 4, marks_typed: 5, marks_khata: 10, req_mcq: 10, req_typed: 4, req_khata: 4, duration_min: 120 },
  'বার্ষিক পরীক্ষা': { marks_mcq: 4, marks_typed: 5, marks_khata: 10, req_mcq: 10, req_typed: 4, req_khata: 4, duration_min: 120 },
};
const DEFAULTS = EXAM_DEFAULTS;

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const rows = await env.EXAM_DB.prepare(
    `SELECT e.*,
       (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'mcq') AS n_mcq,
       (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'typed') AS n_typed,
       (SELECT COUNT(*) FROM questions WHERE exam_id = e.id AND type = 'khata') AS n_khata,
       (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id) AS n_attempts,
       (SELECT COUNT(*) FROM attempts WHERE exam_id = e.id AND status IN ('submitted','marked')) AS n_submitted
     FROM exams e ORDER BY e.start_at DESC`
  ).all();
  return json({ exams: rows.results || [] });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d || !d.title || !TYPES.includes(d.type) || !d.subject) {
    return error('শিরোনাম, পরীক্ষার ধরণ ও বিষয় — তিনটাই দিন।', 400);
  }
  const start = Date.parse(d.start_at || '');
  const end = Date.parse(d.end_at || '');
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return error('পরীক্ষার শুরু ও শেষ সময় ঠিক করে দিন।', 400);
  }
  const def = DEFAULTS[d.type];
  const num = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const YEARS = ['১ম বর্ষ', '২য় বর্ষ', '৩য় বর্ষ', '৪র্থ বর্ষ', '৫ম বর্ষ'];
  const exam = {
    id: uid(),
    title: String(d.title).slice(0, 200),
    type: d.type,
    subject: String(d.subject).slice(0, 100),
    year: YEARS.includes(d.year) ? d.year : '১ম বর্ষ',
    start_at: new Date(start).toISOString(),
    end_at: new Date(end).toISOString(),
    duration_min: num(d.duration_min, def.duration_min),
    marks_mcq: num(d.marks_mcq, def.marks_mcq),
    marks_typed: num(d.marks_typed, def.marks_typed),
    marks_khata: num(d.marks_khata, def.marks_khata),
    req_mcq: num(d.req_mcq, def.req_mcq),
    req_typed: num(d.req_typed, def.req_typed),
    req_khata: num(d.req_khata, def.req_khata),
  };
  await env.EXAM_DB.prepare(
    `INSERT INTO exams (id,title,type,subject,year,start_at,end_at,duration_min,marks_mcq,marks_typed,marks_khata,req_mcq,req_typed,req_khata,created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(exam.id, exam.title, exam.type, exam.subject, exam.year, exam.start_at, exam.end_at,
    exam.duration_min, exam.marks_mcq, exam.marks_typed, exam.marks_khata,
    exam.req_mcq, exam.req_typed, exam.req_khata, a.user.id).run();
  return json({ exam }, 201);
}
