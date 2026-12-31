// /api/website-notices — notices for the public notice board page.
// GET -> { notices:[{ title, body, urgent, created_at }] }  newest first
// GET ?latest=1 -> only the newest one, for the home page
// No login: only notices the office marked "ওয়েবসাইটেও দেখান" are returned.
import { json } from './_lib/util.js';
import { ensureNotices, websiteNotices, NO_STORE } from './_lib/notices.js';

export async function onRequestGet({ env, request }) {
  await ensureNotices(env);
  const latest = new URL(request.url).searchParams.get('latest');
  return json({ notices: await websiteNotices(env, latest ? 1 : undefined) }, 200, NO_STORE);
}
