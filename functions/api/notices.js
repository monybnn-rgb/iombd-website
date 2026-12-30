// /api/notices — MY notices (student or teacher panel bell).
// GET                 -> { notices, unread }  newest first, mine only
// GET ?count=1        -> { unread }           for the bell badge
// POST { action:'read', ids:[...] }           I have opened these
// The audience is worked out from the logged-in account (role + year);
// no id or audience is taken from the request, so nobody can read a
// notice meant for another year or for the teachers.
import { json, error, auth, body, checkOrigin } from './_lib/util.js';
import { ensureNotices, noticesForUser, unreadOf, markRead, NO_STORE } from './_lib/notices.js';

const ROLES = ['student', 'teacher'];

export async function onRequestGet({ env, request }) {
  const a = await auth(env, request, ROLES);
  if (a.response) return a.response;
  await ensureNotices(env);
  const list = await noticesForUser(env, a.user);
  if (new URL(request.url).searchParams.get('count')) {
    return json({ unread: unreadOf(list) }, 200, NO_STORE);
  }
  return json({ notices: list, unread: unreadOf(list) }, 200, NO_STORE);
}

export async function onRequestPost({ env, request }) {
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ROLES);
  if (a.response) return a.response;
  const d = (await body(request)) || {};
  await ensureNotices(env);
  if (d.action !== 'read') return error('কাজটি ঠিকমতো বলা হয়নি।');
  const marked = await markRead(env, a.user, d.ids);
  const list = await noticesForUser(env, a.user);
  return json({ ok: true, marked, unread: unreadOf(list) });
}
