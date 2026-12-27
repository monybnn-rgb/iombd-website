// PUT /api/admin/book-orders/:id — set one memo's status. Body: { status }.
// DELETE /api/admin/book-orders/:id — remove one memo for good.
// Admin only.
import { json, error, auth, body, checkOrigin, nowIso } from '../../_lib/util.js';
import { ensureBookOrders, ORDER_STATUSES } from '../../_lib/bookorders.js';

export async function onRequestPut(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুরোধটি গ্রহণ করা যায়নি।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  if (!d || !ORDER_STATUSES.includes(d.status)) return error('অর্ডারের অবস্থা ঠিক নেই।', 400);
  await ensureBookOrders(env);
  const r = await env.EXAM_DB.prepare('UPDATE book_orders SET status = ?, updated_at = ?, updated_by = ? WHERE id = ?')
    .bind(d.status, nowIso(), a.user.id, params.id).run();
  if (!r.meta || !r.meta.changes) return error('মেমোটি পাওয়া যায়নি।', 404);
  return json({ ok: true, status: d.status });
}

export async function onRequestDelete(context) {
  const { env, request, params } = context;
  if (!checkOrigin(request)) return error('অনুরোধটি গ্রহণ করা যায়নি।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  await ensureBookOrders(env);
  const r = await env.EXAM_DB.prepare('DELETE FROM book_orders WHERE id = ?').bind(params.id).run();
  if (!r.meta || !r.meta.changes) return error('মেমোটি পাওয়া যায়নি।', 404);
  return json({ ok: true });
}
