// POST /api/auth/check-id — { id } -> { found, password_set }.
// Public (no login): tells the login page whether to show the password
// field or the first-time password setup. Returns no name — only whether
// the ID exists and whether a password is already set. For a new student's
// first login it also says that an invite code may be given (invite).
import { json, error, body, checkOrigin } from '../_lib/util.js';
import { canUseCode, getInviteAmount } from '../_lib/invite.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const data = await body(request);
  if (!data || !data.id) return error('আইডি দিন।', 400);
  const user = await env.EXAM_DB.prepare('SELECT * FROM users WHERE id = ?')
    .bind(String(data.id).trim()).first();
  if (!user) return json({ found: false, password_set: false });
  if (user.password_hash) return json({ found: true, password_set: true });
  // The invite box is an extra: a problem there must never stop a login.
  let invite = null;
  try {
    if (await canUseCode(env, user)) invite = { amount: await getInviteAmount(env) };
  } catch { /* no invite box */ }
  return json({ found: true, password_set: false, invite });
}
