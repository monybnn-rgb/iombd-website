// GET /api/live-class — the Google Meet link(s) the caller may join.
// - Student: only THEIR OWN year's link (from their account's year).
//   If the student has no year set, the list is empty and year is null.
// - Teacher: only the links for the years they teach (their
//   teaching_years JSON array). No teaching years -> empty list.
// - Admin: all 5 years (meet_link null where no link is set yet).
// Response: { year: <int|null — the student's own year>, links:
//   [{ year, year_name, meet_link|null }] }.
// The scoping is enforced HERE, server-side — a student can never see
// another year's link (a ?year= tamper is ignored; there is no year
// parameter at all), and a teacher can never see a year they don't teach.
import { json, auth, yearTextToInt, yearIntToText, parseTeachingYears } from './_lib/util.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student', 'teacher', 'admin']);
  if (a.response) return a.response;
  const user = a.user;

  let years = [];
  let year = null;
  if (user.role === 'admin') {
    years = [1, 2, 3, 4, 5];
  } else if (user.role === 'student') {
    year = yearTextToInt(user.year);
    years = year ? [year] : [];
  } else { // teacher
    years = parseTeachingYears(user.teaching_years);
  }

  const rows = await env.EXAM_DB.prepare(
    'SELECT year, meet_link FROM live_class_links ORDER BY year'
  ).all();
  const byYear = new Map((rows.results || []).map((r) => [r.year, r.meet_link]));
  const links = years.map((y) => ({
    year: y,
    year_name: yearIntToText(y),
    meet_link: byYear.get(y) || null,
  }));
  return json({ year, links });
}
