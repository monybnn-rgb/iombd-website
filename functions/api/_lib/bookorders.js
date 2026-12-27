// Book shop order memos (book_orders). A memo is saved when a customer makes
// it on /book-shop/ (POST /api/book-orders, public); only admins read them.
// The table is created on first use, so no manual migration is needed.
// A saved memo is NOT a paid order: the office sets the status by hand.

export const ORDER_STATUSES = ['new', 'advance', 'sent', 'done', 'cancelled'];

let ready = false;
export async function ensureBookOrders(env) {
  if (ready) return;
  await env.EXAM_DB.prepare(`CREATE TABLE IF NOT EXISTS book_orders (
    id TEXT PRIMARY KEY,
    memo_no TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    phone_digits TEXT NOT NULL,
    country TEXT NOT NULL,
    district TEXT,
    place TEXT NOT NULL,
    items TEXT NOT NULL,
    qty INTEGER NOT NULL,
    books_total INTEGER NOT NULL,
    delivery INTEGER,
    advance INTEGER,
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL,
    updated_at TEXT,
    updated_by TEXT
  )`).run();
  await env.EXAM_DB.prepare('CREATE INDEX IF NOT EXISTS idx_book_orders_created ON book_orders (created_at)').run();
  ready = true;
}

export function toDigits(s) {
  return String(s || '').replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/\D/g, '');
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);

// The memo as the shop page sends it -> a clean row, or null when it is not
// a real memo. Totals are added up here, never taken from the browser.
// office: made by an admin, who may also give India a delivery charge.
export function readOrder(d, office = false) {
  if (!d) return null;
  const id = text(d.id, 60), memo_no = text(d.memo_no, 30), name = text(d.name, 80), phone = text(d.phone, 20);
  const phone_digits = toDigits(phone);
  if (!/^[0-9a-f-]{20,60}$/i.test(id) || !/^BK-\d{6}-\d{6}$/.test(memo_no) || !name) return null;
  if (phone_digits.length < 10 || phone_digits.length > 15) return null;
  const india = d.country === 'IN';
  const place = (Array.isArray(d.place) ? d.place : []).slice(0, 10).map((p) => text(p, 400)).filter(Boolean);
  if (!place.length || !Array.isArray(d.items) || !d.items.length || d.items.length > 100) return null;
  const items = [];
  for (const i of d.items) {
    const it = i && { name: text(i.name, 200), qty: int(i.qty, 1, 50), price: int(i.price, 1, 100000) };
    if (!it || !it.name || !it.qty || !it.price) return null;
    items.push(it);
  }
  return {
    id, memo_no, name, phone, phone_digits,
    country: india ? 'IN' : 'BD',
    district: india ? null : text(d.district, 40) || null,
    place: JSON.stringify(place),
    items: JSON.stringify(items),
    qty: items.reduce((t, i) => t + i.qty, 0),
    books_total: items.reduce((t, i) => t + i.qty * i.price, 0),
    delivery: india && !office ? null : int(d.delivery, 0, 100000),
    advance: india && !office ? null : int(d.advance, 0, 100000),
  };
}

export async function insertOrder(env, o, createdAt, by = null) {
  await env.EXAM_DB.prepare(
    `INSERT OR IGNORE INTO book_orders
     (id, memo_no, name, phone, phone_digits, country, district, place, items, qty, books_total, delivery, advance, status, created_at, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`
  ).bind(o.id, o.memo_no, o.name, o.phone, o.phone_digits, o.country, o.district, o.place, o.items, o.qty, o.books_total, o.delivery, o.advance, createdAt, by).run();
}

export function publicOrder(r) {
  const list = (s) => { try { return JSON.parse(s) || []; } catch { return []; } };
  return {
    id: r.id, memo_no: r.memo_no, name: r.name, phone: r.phone, country: r.country, district: r.district,
    place: list(r.place), items: list(r.items), qty: r.qty, books_total: r.books_total,
    delivery: r.delivery, advance: r.advance, status: r.status, created_at: r.created_at,
    same_phone: r.same_phone || 1,
  };
}
