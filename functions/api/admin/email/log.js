// GET /api/admin/email/log — today's count, the daily limit and the last
// 100 emails sent from the admin panel (newest first).
import { json, auth } from '../../_lib/util.js';
import { dailyLimit, sentToday } from '../../_lib/campusmail.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const today = await sentToday(env);
  const rows = await env.EXAM_DB.prepare(
    `SELECT l.user_id, u.name, l.to_email, l.kind, l.subject, l.status, l.error, l.created_at
     FROM email_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.created_at DESC LIMIT 100`
  ).all();
  return json({ sent_today: today, limit: dailyLimit(env), log: rows.results || [] });
}
