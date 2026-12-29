// GET /api/invite — MY invite code and balance (student or teacher).
// Only the caller's own book. The new students' names are not sent: a code
// can be typed by mistake, and a stranger's name must not show up here.
import { json, auth } from './_lib/util.js';
import { ensureInvite, codeOf, getInviteAmount, getLedger, totals } from './_lib/invite.js';

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['student', 'teacher']);
  if (a.response) return a.response;
  await ensureInvite(env);
  const ledger = await getLedger(env, a.user.id);
  const p = await env.EXAM_DB.prepare(
    `SELECT COUNT(*) AS n FROM invite_referrals WHERE referrer_id = ? AND status = 'pending'`
  ).bind(a.user.id).first();
  return json({
    code: codeOf(a.user.id), role: a.user.role, amount: await getInviteAmount(env),
    pending: p.n, ...totals(ledger),
    ledger: ledger.map((l) => ({ kind: l.kind, amount: l.amount, month: l.month, created_at: l.created_at })),
  }, 200, { 'cache-control': 'no-store' });
}
