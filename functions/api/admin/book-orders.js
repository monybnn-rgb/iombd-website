// GET /api/admin/book-orders?q=&status=&offset= — book shop memos, newest
// first, 50 at a time. q looks in the name, mobile and memo number.
// counts = how many memos have each status (all memos, not the search).
// Admin only: the rows hold customers' names, mobiles and addresses.
import { json, auth } from '../_lib/util.js';
import { ensureBookOrders, ORDER_STATUSES, publicOrder, toDigits } from '../_lib/bookorders.js';

const PAGE = 50;

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  await ensureBookOrders(env);
  const p = new URL(request.url).searchParams;
  const q = (p.get('q') || '').trim().slice(0, 80), status = p.get('status') || '';
  const offset = Math.max(0, Math.floor(Number(p.get('offset')) || 0));
  const where = [], args = [];
  if (ORDER_STATUSES.includes(status)) { where.push('o.status = ?'); args.push(status); }
  if (q) {
    const like = (s) => '%' + s.replace(/[\\%_]/g, '\\$&') + '%';
    const ors = [`o.name LIKE ? ESCAPE '\\'`, `o.memo_no LIKE ? ESCAPE '\\'`];
    args.push(like(q), like(q.replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d))));
    // a mobile typed as +880 17…, 017… or 17… finds the same customer
    const digits = toDigits(q).replace(/^(880|0)/, '');
    if (digits.length >= 4 && /^[\d০-৯\s+()-]+$/.test(q)) { ors.push('o.phone_digits LIKE ?'); args.push('%' + digits + '%'); }
    where.push('(' + ors.join(' OR ') + ')');
  }
  const rows = (await env.EXAM_DB.prepare(
    `SELECT o.*, (SELECT COUNT(*) FROM book_orders x WHERE x.phone_digits = o.phone_digits) AS same_phone
     FROM book_orders o ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY o.created_at DESC, o.id LIMIT ${PAGE + 1} OFFSET ?`
  ).bind(...args, offset).all()).results || [];
  const counts = {};
  for (const r of (await env.EXAM_DB.prepare('SELECT status, COUNT(*) AS n FROM book_orders GROUP BY status').all()).results || []) counts[r.status] = r.n;
  return json({ orders: rows.slice(0, PAGE).map(publicOrder), more: rows.length > PAGE, counts }, 200, { 'cache-control': 'no-store' });
}
