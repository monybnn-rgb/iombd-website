// Admin live-class-link management — one Google Meet link per year.
// PUT    /api/admin/live-class — set (or replace) one year's link.
//   Body: { year: 1..5, meet_link: "https://meet.google.com/..." }.
//   The link must be a non-empty https URL (any https host is accepted;
//   the admin UI labels it a Google Meet link). Upsert by year.
// DELETE /api/admin/live-class?year=N — clear one year's link (delete the
//   row). The year then shows "not set" until the office sets a new link.
// Admin only. Students and teachers can never write links — they only
// read their own via GET /api/live-class.
import { json, error, auth, body, nowIso, yearIntToText, validateMeetLink } from '../_lib/util.js';

function publicLink(r) {
  return {
    year: r.year,
    year_name: yearIntToText(r.year),
    meet_link: r.meet_link,
    updated_at: r.updated_at,
  };
}

function validYear(d) {
  const year = Number(d && d.year);
  if (!Number.isInteger(year) || year < 1 || year > 5) return null;
  return year;
}

export async function onRequestPut(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d) return error('তথ্য পাঠানো যায়নি।', 400);
  const year = validYear(d);
  if (!year) return error('বর্ষ ১ম–৫ম-এর মধ্যে দিন।', 400);
  const v = validateMeetLink(d.meet_link);
  if (!v.ok) return error(v.error, 400);
  await env.EXAM_DB.prepare(
    `INSERT OR REPLACE INTO live_class_links (year, meet_link, updated_by, updated_at)
     VALUES (?, ?, ?, ?)`
  ).bind(year, v.value, a.user.id, nowIso()).run();
  const row = await env.EXAM_DB.prepare('SELECT * FROM live_class_links WHERE year = ?').bind(year).first();
  return json({ link: publicLink(row) });
}

export async function onRequestDelete(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const year = Number(new URL(request.url).searchParams.get('year'));
  if (!Number.isInteger(year) || year < 1 || year > 5) return error('বর্ষ ১ম–৫ম-এর মধ্যে দিন।', 400);
  await env.EXAM_DB.prepare('DELETE FROM live_class_links WHERE year = ?').bind(year).run();
  return json({ ok: true, year });
}
