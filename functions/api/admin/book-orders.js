// GET /api/admin/book-orders?q=&status=&offset= — book shop memos, newest
// first, 50 at a time. q looks in the name, mobile and memo number.
// counts = how many memos have each status (all memos, not the search).
// Admin only: the rows hold customers' names, mobiles and addresses.
import { json, error, auth, body, checkOrigin, nowIso } from '../_lib/util.js';
import { ensureBookOrders, insertOrder, readOrder, ORDER_STATUSES, publicOrder, toDigits } from '../_lib/bookorders.js';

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

// POST /api/admin/book-orders — a memo the office makes itself (a phone order,
// or a customer's WhatsApp memo from before memos were saved). Same body as
// POST /api/book-orders. A memo number is kept only once.
export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুরোধটি গ্রহণ করা যায়নি।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const o = readOrder(await body(request), true);
  if (!o) return error('মেমোর তথ্য ঠিক নেই — নাম, মোবাইল, ঠিকানা ও বই মিলিয়ে দেখুন।', 400);
  await ensureBookOrders(env);
  if (await env.EXAM_DB.prepare('SELECT id FROM book_orders WHERE memo_no = ? OR id = ?').bind(o.memo_no, o.id).first()) {
    return error('এই মেমো নম্বর (' + o.memo_no + ') তালিকায় আগে থেকেই আছে।', 409);
  }
  // the list is sorted by time: use the time in the memo number (Bangladesh time)
  const m = /^BK-(\d\d)(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)$/.exec(o.memo_no);
  const t = Date.parse(`20${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+06:00`);
  const made = t && t < Date.now() ? new Date(t).toISOString() : nowIso();
  await insertOrder(env, o, made, a.user.id);
  const row = await env.EXAM_DB.prepare('SELECT * FROM book_orders WHERE id = ?').bind(o.id).first();
  return json({ ok: true, order: publicOrder(row) });
}
