// IOMBD Exam App — email sending via Resend.
// Resend is the app's email provider (swapped from the previous provider
// 2026-12-06: its free Cloudflare Workers service had ended June 2024
// and its cfid domain lockdown was retired Aug 2024, so it could no
// longer send).
//   POST https://api.resend.com/emails
//   Authorization: Bearer <RESEND_API_KEY>
//   { from: 'IOMBD <noreply@iombd.com>', to: [email], subject,
//     text, reply_to: 'info@iombd.com' }
// Success = HTTP 200. The API key comes from the Cloudflare Pages env var
// RESEND_API_KEY (set in the dashboard — never hard-code it here) and is
// passed in via context.env. The deployed Pages Function is the only place
// that sends: local dev / this VM cannot reach api.resend.com, so delivery
// can only be verified from the deployed function, after iombd.com is
// verified in Resend (DNS records).
// A failed send must NEVER block the caller's work (e.g. a salary payment):
// callers catch errors and record email_sent=false instead.
export const MAIL_FROM = 'noreply@iombd.com';
export const MAIL_FROM_NAME = 'IOMBD';
export const MAIL_REPLY_TO = 'info@iombd.com';
export const RESEND_URL = 'https://api.resend.com/emails';

// Loose email check: something@something.tld — enough to catch typos at
// the admin panel; Resend / the inbox does the real validation.
export function validateEmail(raw) {
  const v = String(raw || '').trim();
  if (!v) return { ok: false, value: '', error: 'ইমেইল দিন।' };
  if (/\s/.test(v)) return { ok: false, value: '', error: 'সঠিক ইমেইল দিন (যেমন: name@example.com)।' };
  const at = v.indexOf('@');
  if (at < 1 || v.indexOf('@', at + 1) !== -1) return { ok: false, value: '', error: 'সঠিক ইমেইল দিন (যেমন: name@example.com)।' };
  const domain = v.slice(at + 1);
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) {
    return { ok: false, value: '', error: 'সঠিক ইমেইল দিন (যেমন: name@example.com)।' };
  }
  return { ok: true, value: v };
}

// Western digits -> Bengali digits (for subjects / bodies shown in Bengali).
export function toBnDigits(value) {
  return String(value).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}

const MONTHS_BN = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

// 'YYYY-MM' -> 'নভেম্বর ২০২৬'. Anything else is returned unchanged.
export function bnMonthLabel(yyyymm) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(yyyymm || ''));
  if (!m) return String(yyyymm || '');
  const month = MONTHS_BN[Number(m[2]) - 1];
  if (!month) return String(yyyymm || '');
  return `${month} ${toBnDigits(m[1])}`;
}

// The salary-payment email (Bengali). periodStart/periodEnd are YYYY-MM-DD;
// the month shown is the month the payment period starts in (payments are
// made per month in practice).
export function buildSalaryPaymentEmail({ teacherName, periodStart, periodEnd, classCount, total }) {
  const month = bnMonthLabel(String(periodStart || '').slice(0, 7));
  const subject = `আপনার ${month}-এর বেতন পরিশোধ করা হয়েছে — ৳${toBnDigits(total)}`;
  const text = `আসসালামু আলাইকুম ${teacherName},\n\nআপনার ${month} মাসের ${toBnDigits(classCount)}টি ক্লাসের বেতন ৳${toBnDigits(total)} পরিশোধ করা হয়েছে।\nআপনার বেতন প্যানেলে (আমার বেতন) বিস্তারিত দেখতে পাবেন।\n\n— Islamic Online Madrasa Bangladesh\nঅফিস: 01647399303`;
  return { subject, text };
}

// Send one plain-text email via Resend. env is the Pages Function context
// env (for RESEND_API_KEY); apiKey overrides it (used by tests). fetchFn
// is injectable for tests (defaults to the global fetch — available in
// Workers/Pages Functions and Node 18+). toName is accepted for callers
// that pass it but unused: Resend takes a plain address list for `to`.
// Returns { ok: true, status } on HTTP 2xx (Resend answers 200), otherwise
// { ok: false, status, error } — callers must NOT throw on a failed send.
// A missing API key returns { ok: false, status: 0 } without calling the
// API, so the caller can report 'failed' and carry on.
export async function sendEmail({ to, toName, subject, text, fetchFn, env, apiKey }) {
  const key = apiKey || env?.RESEND_API_KEY;
  if (!key) return { ok: false, status: 0, error: 'RESEND_API_KEY is not set' };
  const f = fetchFn || fetch;
  const res = await f(RESEND_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: `${MAIL_FROM_NAME} <${MAIL_FROM}>`,
      to: [to],
      reply_to: MAIL_REPLY_TO,
      subject,
      text,
    }),
  });
  let bodyText = '';
  try { bodyText = await res.text(); } catch { /* ignore */ }
  if (res.ok) return { ok: true, status: res.status };
  return { ok: false, status: res.status, error: String(bodyText || '').slice(0, 300) };
}

// Salary memo email (Quran monthly or Alim per-class payment with a memo).
// lines: [{ label, amount }] as printed on the memo. Failure never blocks
// the payment — callers report email_status only.
export function buildSalaryMemoEmail({ teacherName, memo }) {
  const kindBn = memo.kind === 'quran' ? 'কোরআন ক্লাসের' : 'আলেম ক্লাসের';
  const subject = `আপনার ${kindBn} বেতন পরিশোধ করা হয়েছে — ৳${toBnDigits(memo.total_amount)} (Memo ${memo.memo_no})`;
  const lines = (memo.items || []).map((i) => `- ${i.label}: ৳${toBnDigits(i.amount)}`).join('\n');
  const text = `আসসালামু আলাইকুম ${teacherName},\n\nআপনার ${kindBn} বেতন ৳${toBnDigits(memo.total_amount)} পরিশোধ করা হয়েছে।\nMemo নং: ${memo.memo_no}${memo.method ? `\nমাধ্যম: ${memo.method}` : ''}\n\nবিস্তারিত:\n${lines}\n\nবাকি (Due): ৳${toBnDigits(memo.due_after || 0)}\nআপনার বেতন প্যানেলে (আমার বেতন) memo-টি দেখতে ও download করতে পারবেন।\n\n— Islamic Online Madrasa Bangladesh\nঅফিস: 01647399303`;
  return { subject, text };
}

// Send the memo email if the teacher has an email; never throws.
// Returns 'sent' | 'failed' | 'no-email'.
export async function sendSalaryMemoEmail(env, user, memo) {
  const to = String((user && user.email) || '').trim();
  if (!to) return 'no-email';
  try {
    const mail = buildSalaryMemoEmail({ teacherName: user.name, memo });
    const sent = await sendEmail({ to, toName: user.name, subject: mail.subject, text: mail.text, env });
    return sent.ok ? 'sent' : 'failed';
  } catch { return 'failed'; }
}
