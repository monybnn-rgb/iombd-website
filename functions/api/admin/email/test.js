// POST /api/admin/email/test — send one test email, to check that email
// sending (Resend + the iombd.com domain + RESEND_API_KEY) works.
// Body: { to }. Returns { ok: true } or an error with Resend's reason.
import { json, error, auth, body, checkOrigin } from '../../_lib/util.js';
import { sendEmail, validateEmail } from '../../_lib/email.js';

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!checkOrigin(request)) return error('অনুমতি নেই।', 403);
  const a = await auth(env, request, ['admin']);
  if (a.response) return a.response;
  const d = await body(request);
  const v = validateEmail(d && d.to);
  if (!v.ok) return error(v.error, 400);
  if (!env.RESEND_API_KEY) return error('RESEND_API_KEY সেট করা নেই — Cloudflare-এ চাবি বসিয়ে সাইট আবার deploy করুন।', 500);
  const sent = await sendEmail({
    to: v.value,
    subject: 'IOMBD ক্যাম্পাস — পরীক্ষামূলক ইমেইল',
    text: `আসসালামু আলাইকুম,\n\nএটি IOMBD ক্যাম্পাসের অ্যাডমিন প্যানেল থেকে পাঠানো একটি পরীক্ষামূলক ইমেইল।\nএটি পেয়ে থাকলে ইমেইল পাঠানোর ব্যবস্থা ঠিকমতো কাজ করছে।\n\n— Islamic Online Madrasa Bangladesh`,
    env,
  });
  if (sent.ok) return json({ ok: true });
  return error(`ইমেইল যায়নি (Resend ${sent.status}): ${sent.error || ''}`.trim(), 502);
}
