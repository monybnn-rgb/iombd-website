// POST /api/auth/check-id — { id } -> { found, password_set }.
// Public (no login): tells the login page whether to show the password
// field or the first-time password setup. Returns no name — only whether
// the ID exists and whether a password is already set.
import { json, error, body, checkOrigin, isInactive, INACTIVE_MSG } from '../_lib/util.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const data = await body(request);
  if (!data || !data.id) return error('আইডি দিন।', 400);
  // SELECT * (not a column list): users.active may not exist yet on an
  // older database — then the account simply reads as Active.
  const user = await env.EXAM_DB.prepare('SELECT * FROM users WHERE id = ?')
    .bind(String(data.id).trim()).first();
  if (!user) return json({ found: false, password_set: false });
  // Inactive account: stop at the ID step with a clear message (the login
  // page shows the error text under the ID field).
  if (isInactive(user)) return json({ error: INACTIVE_MSG, code: 'inactive' }, 403);
  return json({ found: true, password_set: Boolean(user.password_hash) });
}
