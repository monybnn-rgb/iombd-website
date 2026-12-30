// Invite card on the student and teacher panels: my code, copy, WhatsApp
// share, and my balance (GET /api/invite). On the teacher's salary tab the
// same balance is shown as Due / Paid. Any problem here stays on the Invite page —
// the rest of the panel never depends on it.
(function () {
  'use strict';
  let d = null;
  const en = () => window.examLang() === 'en';
  const L = (b, e) => (en() ? e : b);
  const num = (n) => Number(n).toLocaleString(en() ? 'en-US' : 'bn-BD');
  const tk = (n) => `${num(n)} ${L('টাকা', 'taka')}`;
  const day = (iso) => new Date(iso).toLocaleDateString(en() ? 'en-GB' : 'bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric' });
  const month = (m) => new Date(m + '-01T00:00:00Z').toLocaleDateString(en() ? 'en-GB' : 'bn-BD', { timeZone: 'UTC', month: 'long', year: 'numeric' });

  function shareText() {
    const who = d.role === 'teacher' ? 'আমি ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশে পড়াই।' : 'আমি ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশে পড়ি।';
    return `আসসালামু আলাইকুম। ${who} আপনিও ঘরে বসে দ্বীনি ইলম শিখতে পারেন ইনশাআল্লাহ।

ভর্তির তথ্য: https://iombd.com/vorti/

ভর্তির পর তলাবা ক্যাম্পাসে প্রথম লগইনের সময় আমার Invite Code বসাবেন: ${d.code}
এই লিংকে ঢুকলে code নিজে থেকেই বসে যাবে: https://iombd.com/campus/?invite=${encodeURIComponent(d.code)}`;
  }

  async function copyCode(btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(d.code); ok = true; } catch {
      // Older phones / in-app browsers without the clipboard API.
      const t = document.createElement('textarea');
      t.value = d.code; t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch { /* ignore */ }
      t.remove();
    }
    if (!ok) { window.toast(L('কপি হয়নি — code-টি চেপে ধরে কপি করুন।', 'Could not copy — press and hold the code.'), true); return; }
    btn.textContent = L('✓ কপি হয়েছে', '✓ Copied');
    setTimeout(render, 1800);
  }

  function render() {
    const host = document.getElementById('inviteCard');
    if (!host || !d) return;
    const T = d.role === 'teacher', amt = tk(d.amount);
    const open = [...host.querySelectorAll('details')].map((x) => x.open);
    const usedWord = T ? L('পেয়েছেন', 'Received') : L('বেতনে কাটা হয়েছে', 'Used for fees');
    host.innerHTML = `
      <section class="inv-card">
        <span class="inv-pill">🎁 Invite — ${T ? L('শিক্ষার্থীকে ডাকুন', 'invite a student') : L('বন্ধুকে ডাকুন', 'invite a friend')}</span>
        <h2>${T ? L('শিক্ষার্থী ভর্তি করান,', 'Bring a student,') : L('বন্ধুকে ভর্তি করান,', 'Bring a friend,')} <b>${L(`${amt} ব্যালেন্স পান!`, `get ${amt} balance!`)}</b></h2>
        <p>${T
          ? L('নতুন শিক্ষার্থী আপনার code বসালে, অফিসের অনুমোদনের পর টাকা জমা হবে এবং বেতনের সাথে পাবেন।', 'When a new student gives your code and the office approves, the money is added and paid with your salary.')
          : L('নতুন শিক্ষার্থী আপনার code বসালে, অফিসের অনুমোদনের পর টাকা জমা হবে এবং আপনার মাসিক বেতন থেকে কাটা যাবে।', 'When a new student gives your code and the office approves, the money is added and used for your monthly fee.')}
          ${L('যাকে ইলমের পথে ডাকবেন, তার আমলের সওয়াবের অংশও ইনশাআল্লাহ আপনি পাবেন।', 'In sha Allah you also share in the reward of the one you call to knowledge.')}</p>
        <div class="inv-code"><div><small>${L('আপনার Invite Code', 'Your invite code')}</small><strong translate="no">${esc(d.code)}</strong></div>
          <button type="button" class="btn inv-copy">📋 ${L('কপি করুন', 'Copy')}</button></div>
        <a class="btn inv-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText())}">💬 ${L('WhatsApp-এ পাঠান', 'Send on WhatsApp')}</a>
      </section>
      ${d.pending ? `<div class="inv-wait">⏳ ${L(`${num(d.pending)} জন আপনার code বসিয়েছেন — অফিসের অনুমোদনের অপেক্ষায়।`, `${num(d.pending)} gave your code — waiting for the office.`)}</div>` : ''}
      <div class="inv-stats">
        <div><b>${num(d.joined)} ${L('জন', '')}</b>${L('আপনার মাধ্যমে ভর্তি', 'joined through you')}</div>
        <div><b>${tk(d.earned)}</b>${L('মোট জমা', 'Total added')}</div>
        <div><b>${tk(d.used)}</b>${usedWord}</div>
        <div class="left"><b>${tk(d.balance)}</b>${L('বাকি ব্যালেন্স', 'Balance left')}</div>
      </div>
      <details class="inv-more"><summary>📌 ${L('নিয়ম ও হিসাবের খাতা', 'Rules and history')}</summary>
        <ul>
          <li>${L('নতুন শিক্ষার্থী তলাবা ক্যাম্পাসে প্রথম লগইনে পাসওয়ার্ড তৈরির সময় code বসাবে। ভুলে গেলে অফিসে জানাতে বলুন।', 'A new student gives the code while making a password on the first login. If they forget, ask them to tell the office.')}</li>
          <li>${L(`প্রতি নতুন ভর্তির জন্য নির্দিষ্ট ${amt} ব্যালেন্স পাবেন — কোনো শতাংশের হিসাব নয়।`, `You get a fixed ${amt} balance for every new admission — it is not a percentage.`)}</li>
          <li>${L('অফিস অনুমোদন দেওয়ার আগে টাকা যোগ হয় না। একজন নতুন শিক্ষার্থীর জন্য একবারই যোগ হয়।', 'Nothing is added before the office approves, and only once per new student.')}</li>
          <li>${T ? L('ব্যালেন্স বেতনের সাথে পরিশোধ করা হয়।', 'The balance is paid with your salary.') : L('ব্যালেন্স শুধু মাসিক বেতনে কাটা যায়, নগদ তোলা যায় না।', 'The balance is only for the monthly fee; it cannot be taken as cash.')}</li>
        </ul>
        ${d.ledger.map((l) => `<div class="inv-line"><span>${l.kind === 'credit' ? L('নতুন ভর্তি', 'New student')
          : (T ? L('বেতনের সাথে পেয়েছেন', 'Paid with salary') : L('বেতনে কাটা', 'Used for fee')) + (l.month ? ' (' + esc(month(l.month)) + ')' : '')}<br><small>${esc(day(l.created_at))}</small></span>
          <b>${l.kind === 'credit' ? '+' : '−'}${tk(l.amount)}</b></div>`).join('')}
      </details>`;
    host.querySelectorAll('details').forEach((x, i) => { x.open = !!open[i]; });
    host.querySelector('.inv-copy').addEventListener('click', (e) => copyCode(e.currentTarget));

    // Short strip on the first page (the full card has its own menu).
    const strip = document.getElementById('inviteStrip');
    if (strip) {
      strip.innerHTML = `<div class="pn-inv"><div class="tx"><b>${T ? L(`শিক্ষার্থী ভর্তি করান, ${amt} ব্যালেন্স পান`, `Bring a student, get ${amt} balance`) : L(`বন্ধুকে ভর্তি করান, ${amt} ব্যালেন্স পান`, `Bring a friend, get ${amt} balance`)}</b>
        <p>${L('আপনার Invite Code', 'Your invite code')}: <strong translate="no">${esc(d.code)}</strong></p></div>
        <button type="button" class="btn inv-copy">${L('কপি করুন', 'Copy')}</button>
        <button type="button" class="adm-link" data-go="invite">${L('বিস্তারিত', 'Details')}</button></div>`;
      strip.querySelector('.inv-copy').addEventListener('click', (e) => copyCode(e.currentTarget));
    }

    const sal = document.getElementById('inviteSalary');
    if (sal) {
      sal.innerHTML = d.earned ? `<div class="card"><div class="row between"><h3>🎁 Invite ${L('ব্যালেন্স', 'balance')}</h3>${window.salBadge(d.balance ? (d.used ? 'partial' : 'due') : 'paid')}</div>
        <p>${L('পাওনা (Due)', 'Due')}: <b>${tk(d.balance)}</b> · Paid: <b>${tk(d.used)}</b></p>
        <p class="muted">${L('এটি নিচের ক্লাসের বেতনের হিসাবের বাইরে, আলাদা পাওনা।', 'This is separate from the class salary below.')}</p></div>` : '';
    }
  }

  window.onExamLangChange(render);
  window.me().then(() => window.api('/api/invite')).then((x) => {
    d = x; render();
    window.inviteInfo = x;
    document.dispatchEvent(new Event('campus-invite'));
  }).catch(() => {
    const host = document.getElementById('inviteCard');
    if (host && !d) host.innerHTML = `<p class="empty">${window.t('panel.fail')}</p>`;
  });
})();
