// /api/admin/invite — the office's side of the invite system (admin only).
// GET            -> { amount, summary, pending, accounts, decided }
// GET ?user=<id> -> { ledger } — one person's full book
// POST { action, ... }:
//   approve { id, amount }   pending -> approved, and `amount` is added
//   reject { id }            pending -> rejected, nothing is added
//   manual { student_id, code }  the student forgot the code at first login
//   payout { user_id, amount, month, note }  fee taken off / paid with salary
//   set_amount { amount }    the amount for approvals from now on
//   delete_referral { id }   removes the entry and the money it added
//   delete_payout { id }     removes a wrong payout; the balance comes back
// Every money change is one conditional SQL statement (or one batch), so two
// clicks or two admins at once can never add twice or go below zero.
import { json, error, auth, body, checkOrigin, uid, nowIso } from '../_lib/util.js';
import { validMonth } from '../_lib/salary.js';
import {
  ensureInvite, codeOf, getInviteAmount, validInviteAmount, findReferrer,
  insertReferralStmt, getLedger, BALANCE_SQL, MAX_AMOUNT,
} from '../_lib/invite.js';

const all = async (stmt) => (await stmt.all()).results || [];

export async function onRequestGet(context) {
  const { env, request } = context;
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  await ensureInvite(env);
  const db = env.EXAM_DB;
  const noStore = { 'cache-control': 'no-store' };
  const userId = new URL(request.url).searchParams.get('user');
  if (userId) return json({ ledger: await getLedger(env, userId) }, 200, noStore);

  const refs = (where, tail = '') => all(db.prepare(
    `SELECT r.*, u.created_at AS account_created_at, u.year AS student_year
     FROM invite_referrals r LEFT JOIN users u ON u.id = r.student_id
     WHERE ${where} ORDER BY COALESCE(r.decided_at, r.created_at) DESC ${tail}`));
  const pub = (r) => ({ ...r, code: codeOf(r.referrer_id) });
  const pending = (await refs(`r.status = 'pending'`)).map(pub);
  const decided = (await refs(`r.status != 'pending'`, 'LIMIT 100')).map(pub);
  // Everybody with at least one ledger entry. The name comes from the account
  // (it may have been corrected), or from the referral when it is gone.
  const accounts = (await all(db.prepare(
    `SELECT l.user_id AS id,
       COALESCE(u.name, (SELECT referrer_name FROM invite_referrals WHERE referrer_id = l.user_id LIMIT 1), l.user_id) AS name,
       COALESCE(u.role, (SELECT referrer_role FROM invite_referrals WHERE referrer_id = l.user_id LIMIT 1)) AS role,
       SUM(l.kind = 'credit') AS joined,
       SUM(CASE l.kind WHEN 'credit' THEN l.amount ELSE 0 END) AS earned,
       SUM(CASE l.kind WHEN 'debit' THEN l.amount ELSE 0 END) AS used
     FROM invite_ledger l LEFT JOIN users u ON u.id = l.user_id GROUP BY l.user_id`)))
    .map((x) => ({ ...x, code: codeOf(x.id), balance: x.earned - x.used }))
    .sort((x, y) => y.balance - x.balance || y.earned - x.earned);
  const sum = (list, k) => list.reduce((t, x) => t + x[k], 0);
  const side = (role) => {
    const list = accounts.filter((x) => x.role === role);
    return { earned: sum(list, 'earned'), used: sum(list, 'used'), balance: sum(list, 'balance') };
  };
  return json({
    amount: await getInviteAmount(env),
    summary: {
      joined: sum(accounts, 'joined'), pending: pending.length, balance: sum(accounts, 'balance'),
      student: side('student'), teacher: side('teacher'),
    },
    pending, accounts, decided,
  }, 200, noStore);
}

const actions = {
  async approve(db, d, admin) {
    const amount = validInviteAmount(d.amount);
    if (!amount) return error('টাকার পরিমাণ ঠিকমতো দিন (যেমন: 500)।');
    const id = String(d.id || ''), now = nowIso();
    const [r] = await db.batch([
      db.prepare(`UPDATE invite_referrals SET status = 'approved', amount = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = 'pending'`)
        .bind(amount, now, admin.id, id),
      // referral_id is UNIQUE: a second approval adds nothing.
      db.prepare(`INSERT OR IGNORE INTO invite_ledger (id, user_id, kind, amount, referral_id, created_at, created_by)
        SELECT ?, referrer_id, 'credit', amount, id, ?, ? FROM invite_referrals WHERE id = ? AND status = 'approved'`)
        .bind(uid(), now, admin.id, id),
    ]);
    if (!r.meta.changes) return error('এটি আর অপেক্ষমাণ নেই — তালিকা আবার দেখুন।', 409);
    return json({ ok: true, amount });
  },

  async reject(db, d, admin) {
    const r = await db.prepare(`UPDATE invite_referrals SET status = 'rejected', decided_at = ?, decided_by = ? WHERE id = ? AND status = 'pending'`)
      .bind(nowIso(), admin.id, String(d.id || '')).run();
    if (!r.meta.changes) return error('এটি আর অপেক্ষমাণ নেই — তালিকা আবার দেখুন।', 409);
    return json({ ok: true });
  },

  async manual(db, d, admin, env) {
    const sid = String(d.student_id || '').trim();
    const student = sid && await db.prepare(`SELECT * FROM users WHERE UPPER(id) = UPPER(?) AND role = 'student' ORDER BY id = ? DESC`).bind(sid, sid).first();
    if (!student) return error('এই আইডির কোনো শিক্ষার্থী নেই।', 404);
    const referrer = await findReferrer(env, d.code);
    if (!referrer) return error('Invite Code কোনো চলমান শিক্ষার্থী বা শিক্ষকের সাথে মেলেনি।');
    if (referrer.id === student.id) return error('নিজের code নিজের জন্য বসানো যাবে না।');
    const old = await db.prepare('SELECT * FROM invite_referrals WHERE student_id = ?').bind(student.id).first();
    if (old && old.status !== 'rejected') {
      return error(`এই শিক্ষার্থীর জন্য আগেই ${old.referrer_name}-এর code (${codeOf(old.referrer_id)}) বসানো আছে।`, 409);
    }
    try {
      await db.batch([
        db.prepare(`DELETE FROM invite_referrals WHERE student_id = ? AND status = 'rejected'`).bind(student.id),
        insertReferralStmt(env, student, referrer, 'office', admin.id),
      ]);
    } catch (ex) {
      if (/unique/i.test(String(ex && ex.message))) return error('এই শিক্ষার্থীর জন্য আগেই code বসানো আছে।', 409);
      throw ex;
    }
    return json({ ok: true, student: student.name, referrer: referrer.name });
  },

  async payout(db, d, admin) {
    const amount = validInviteAmount(d.amount);
    if (!amount) return error('টাকার পরিমাণ ঠিকমতো দিন (যেমন: 500)।');
    if (!validMonth(d.month)) return error('কোন মাসের বেতন, তা দিন।');
    const userId = String(d.user_id || '');
    const r = await db.prepare(
      `INSERT INTO invite_ledger (id, user_id, kind, amount, month, note, created_at, created_by)
       SELECT ?, ?, 'debit', ?, ?, ?, ?, ? WHERE ${BALANCE_SQL} >= ?`
    ).bind(uid(), userId, amount, d.month, String(d.note || '').trim().slice(0, 200) || null, nowIso(), admin.id, userId, amount).run();
    if (!r.meta.changes) return error('ব্যালেন্সে এত টাকা নেই।', 409);
    return json({ ok: true });
  },

  async set_amount(db, d) {
    const amount = validInviteAmount(d.amount);
    if (!amount) return error(`টাকার পরিমাণ ১ থেকে ${MAX_AMOUNT}-এর মধ্যে দিন।`);
    await db.prepare(`INSERT INTO invite_settings (key, value) VALUES ('amount', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .bind(String(amount)).run();
    return json({ ok: true, amount });
  },

  async delete_referral(db, d) {
    const r = await db.prepare('SELECT * FROM invite_referrals WHERE id = ?').bind(String(d.id || '')).first();
    if (!r) return error('এন্ট্রিটি পাওয়া যায়নি।', 404);
    // The credit goes only if the balance covers it (nothing of it is spent).
    const [, gone] = await db.batch([
      db.prepare(`DELETE FROM invite_ledger WHERE referral_id = ? AND ${BALANCE_SQL} >= amount`).bind(r.id, r.referrer_id),
      db.prepare('DELETE FROM invite_referrals WHERE id = ? AND NOT EXISTS (SELECT 1 FROM invite_ledger WHERE referral_id = ?)').bind(r.id, r.id),
    ]);
    if (!gone.meta.changes) return error('এই টাকা থেকে আগেই কাটা/পরিশোধ করা হয়েছে — আগে সেই এন্ট্রি মুছুন।', 409);
    return json({ ok: true });
  },

  async delete_payout(db, d) {
    const r = await db.prepare(`DELETE FROM invite_ledger WHERE id = ? AND kind = 'debit'`).bind(String(d.id || '')).run();
    if (!r.meta.changes) return error('এন্ট্রিটি পাওয়া যায়নি।', 404);
    return json({ ok: true });
  },
};

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  const run = d && Object.hasOwn(actions, d.action) && actions[d.action];
  if (!run) return error('কাজটি ঠিকমতো বলা হয়নি।');
  await ensureInvite(env);
  return run(env.EXAM_DB, d, a.user, env);
}
