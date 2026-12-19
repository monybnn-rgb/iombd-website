// POST /api/book-orders — the book shop page saves the memo a customer just
// made, so the office sees it even when it is never sent on WhatsApp.
// Public (customers have no login), write only: nothing is ever read back.
// Sending the same memo twice (a retry) keeps one row.
import { json, error, checkOrigin, nowIso } from './_lib/util.js';
import { ensureBookOrders, readOrder } from './_lib/bookorders.js';

const MAX_BYTES = 40000, PER_PHONE_HOUR = 10, ALL_HOUR = 300;

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুরোধটি গ্রহণ করা যায়নি।', 403);
  if (Number(request.headers.get('content-length') || 0) > MAX_BYTES) return error('মেমোটি অনেক বড়।', 413);
  let o = null;
  try {
    const raw = await request.text();
    if (raw.length <= MAX_BYTES) o = readOrder(JSON.parse(raw));
  } catch { /* not a memo */ }
  if (!o) return error('মেমোর তথ্য ঠিক নেই।', 400);
  await ensureBookOrders(env);
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  const n = await env.EXAM_DB.prepare(
    'SELECT COUNT(*) AS all_n, COALESCE(SUM(phone_digits = ?), 0) AS phone_n FROM book_orders WHERE created_at > ?'
  ).bind(o.phone_digits, hourAgo).first();
  if (n && (n.phone_n >= PER_PHONE_HOUR || n.all_n >= ALL_HOUR)) return error('অনেকগুলো মেমো হয়েছে — একটু পরে চেষ্টা করুন।', 429);
  await env.EXAM_DB.prepare(
    `INSERT OR IGNORE INTO book_orders
     (id, memo_no, name, phone, phone_digits, country, district, place, items, qty, books_total, delivery, advance, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`
  ).bind(o.id, o.memo_no, o.name, o.phone, o.phone_digits, o.country, o.district, o.place, o.items, o.qty, o.books_total, o.delivery, o.advance, nowIso()).run();
  return json({ ok: true });
}
