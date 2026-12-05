// GET /api/auth/me — current logged-in user (or 401).
import { json, error, getUser } from '../_lib/util.js';

export async function onRequestGet(context) {
  const user = await getUser(context.env, context.request);
  if (!user) return error('লগইন করুন।', 401);
  return json({ user });
}
