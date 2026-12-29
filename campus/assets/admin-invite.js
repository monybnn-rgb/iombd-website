// Admin "Invite" tab: approvals, balances, fee/salary entries, manual entry.
// Loaded before admin.js, which calls loadInviteTab / refreshInviteBadge /
// inviteDueHtml. All rules are enforced by /api/admin/invite, not here.
(function () {
  'use strict';
  let data = null;
  let search = '';
  let openPay = null; // user id whose payout form is open
  const num = (n) => Number(n).toLocaleString('bn-BD');
  const tk = (n) => num(n) + '৳';
  const day = (iso) => {
    // users.created_at may be "2026-12-29 18:05:00" (UTC, no zone).
    const s = String(iso || ''), t = new Date(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + (s.length > 10 ? 'Z' : ''));
    return Number.isNaN(t.getTime()) ? '—' : t.toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' });
  };
  const tag = (role) => `<span class="inv-tag ${role === 'teacher' ? 'teacher' : ''}">${role === 'teacher' ? 'শিক্ষক' : 'শিক্ষার্থী'}</span>`;
  const chip = (code) => `<span class="inv-chip" translate="no">${esc(code)}</span>`;
  const host = () => document.getElementById('tab-invite');

  function setBadge() {
    const b = document.getElementById('inviteBadge');
    if (!b || !data) return;
    b.hidden = !data.summary.pending;
    b.textContent = num(data.summary.pending);
  }
  async function fetchData() { data = await window.api('/api/admin/invite'); setBadge(); }
  window.refreshInviteBadge = () => fetchData().catch(() => { /* the tab itself shows the error */ });
  // One line on the salary tab, so a teacher's invite money is not forgotten.
  window.inviteDueHtml = () => (data && data.summary.teacher.balance
    ? `<div class="card"><p>🎁 শিক্ষকদের Invite ব্যালেন্স বাবদ আলাদা পাওনা (Due): <b>${tk(data.summary.teacher.balance)}</b>। উপরের বেতনের হিসাবে এটি ধরা নেই; পরিশোধের এন্ট্রি <b>Invite</b> ট্যাবে দিন।</p></div>` : '');

  function monthOptions() {
    const p = window.todayKey().split('-').map(Number), out = [];
    for (let i = -3; i <= 3; i++) {
      const t = new Date(Date.UTC(p[0], p[1] - 1 + i, 1)), key = t.toISOString().slice(0, 7);
      out.push(`<option value="${key}"${i === 0 ? ' selected' : ''}>${esc(t.toLocaleDateString('bn-BD', { timeZone: 'UTC', month: 'long', year: 'numeric' }))}</option>`);
    }
    return out.join('');
  }

  function pendingCard(r) {
    // An account much older than the code is probably not a new admission.
    const made = Date.parse(String(r.account_created_at || '').replace(' ', 'T').replace(/([^Z])$/, '$1Z'));
    const old = Number.isFinite(made) && Date.parse(r.created_at) - made > 60 * 864e5;
    return `<div class="card" data-ref="${esc(r.id)}">
      <div class="row between"><div><b>${esc(r.student_name)}</b> <span class="muted">${esc(r.student_id)}${r.student_year ? ' · ' + esc(r.student_year) : ''}</span></div><span class="muted">${esc(day(r.created_at))}</span></div>
      <p>কার code: <b>${esc(r.referrer_name)}</b> ${tag(r.referrer_role)} ${chip(r.code)}${r.source === 'office' ? ' <span class="muted">(অফিসের হাতে এন্ট্রি)</span>' : ''}</p>
      <p class="muted">অ্যাকাউন্ট তৈরি: ${esc(day(r.account_created_at))}</p>
      ${old ? '<p class="inv-warn">⚠️ অ্যাকাউন্টটি ৬০ দিনের বেশি পুরোনো — সত্যিই নতুন ভর্তি কিনা দেখে নিন।</p>' : ''}
      <div class="inv-act"><label>যোগ হবে ৳ <input type="number" min="1" step="1" value="${data.amount}" data-amount aria-label="টাকার পরিমাণ"></label>
        <button type="button" class="btn btn-em grow" data-do="approve">✔ অনুমোদন করুন</button>
        <button type="button" class="btn inv-no" data-do="reject" data-sure="নিশ্চিত? বাতিল">বাতিল</button></div>
    </div>`;
  }

  function accountCard(x) {
    const T = x.role === 'teacher';
    return `<div class="card" data-user="${esc(x.id)}">
      <div class="row between"><div><b>${esc(x.name)}</b> ${tag(x.role)}</div>${chip(x.code)}</div>
      <div class="inv-stats"><div><b>${num(x.joined)} জন</b>ভর্তি করিয়েছেন</div><div><b>${tk(x.earned)}</b>মোট জমা</div>
        <div><b>${tk(x.used)}</b>${T ? 'পরিশোধিত' : 'বেতনে কাটা'}</div><div class="left"><b>${tk(x.balance)}</b>বাকি</div></div>
      ${x.balance <= 0 ? '' : openPay === x.id ? `<div class="inv-act">
          <label>৳ <input type="number" min="1" max="${x.balance}" step="1" value="${T ? x.balance : Math.min(500, x.balance)}" data-amount aria-label="টাকার পরিমাণ"></label>
          <select data-month aria-label="কোন মাসের বেতন">${monthOptions()}</select>
          <input class="grow" data-note maxlength="200" placeholder="নোট (ঐচ্ছিক)">
          <button type="button" class="btn btn-em" data-do="payout">সংরক্ষণ করুন</button>
          <button type="button" class="btn btn-ghost" data-do="closepay">বন্ধ</button></div>`
        : `<button type="button" class="btn btn-em" style="width:100%" data-do="openpay">${T ? '💵 পরিশোধের এন্ট্রি দিন (বেতনের সাথে)' : '✂ বেতনে কাটার এন্ট্রি দিন'}</button>`}
      <details data-ledger><summary>ব্যালেন্স খাতা</summary><div class="muted">লোড হচ্ছে…</div></details>
    </div>`;
  }

  function accountsHtml() {
    const q = search.trim().toLowerCase();
    const list = data.accounts.filter((x) => !q || x.name.toLowerCase().includes(q) || x.code.toLowerCase().includes(q));
    return list.length ? list.map(accountCard).join('') : `<p class="empty">${q ? 'কাউকে পাওয়া যায়নি।' : 'এখনো কারো ব্যালেন্সে টাকা যোগ হয়নি।'}</p>`;
  }

  function render() {
    const s = data.summary;
    host().innerHTML = `<h2>🎁 Invite ব্যবস্থাপনা</h2>
      <p class="muted">কার code দিয়ে কে ভর্তি হলো, কার কত ব্যালেন্স — সব হিসাব এখানে। অনুমোদনের আগে কারো ব্যালেন্সে টাকা যোগ হয় না।</p>
      <div class="inv-stats three"><div><b>${num(s.joined)} জন</b>মোট Invite ভর্তি</div>
        <div class="${s.pending ? 'wait' : ''}"><b>${num(s.pending)}টি</b>অপেক্ষমাণ অনুমোদন</div>
        <div class="left"><b>${tk(s.balance)}</b>মোট ব্যালেন্স পাওনা</div></div>
      <h2>⏳ অপেক্ষমাণ অনুমোদন</h2>
      ${data.pending.length ? data.pending.map(pendingCard).join('') : '<p class="empty">অনুমোদনের অপেক্ষায় কেউ নেই।</p>'}
      <div class="card"><h3>✍️ হাতে এন্ট্রি</h3>
        <p class="muted">নতুন শিক্ষার্থী প্রথম লগইনে code বসাতে ভুলে গেলে এখানে দিন। এটিও উপরের অপেক্ষমাণ তালিকায় যাবে।</p>
        <form id="invManual" class="grid2"><div class="field"><label for="invStu">নতুন শিক্ষার্থীর আইডি</label><input id="invStu" required maxlength="100" placeholder="যেমন: 27000425"></div>
          <div class="field"><label for="invRef">কার Invite Code</label><input id="invRef" required maxlength="100" placeholder="যেমন: IOMBD-27000406"></div>
          <div><button class="btn btn-em" type="submit">তালিকায় যোগ করুন</button></div></form></div>
      <h2>🎟 কার কত ব্যালেন্স</h2>
      <p class="muted">শিক্ষার্থী: জমা ${tk(s.student.earned)} · কাটা ${tk(s.student.used)} · বাকি ${tk(s.student.balance)}<br>শিক্ষক: জমা ${tk(s.teacher.earned)} · পরিশোধিত ${tk(s.teacher.used)} · বাকি ${tk(s.teacher.balance)}</p>
      <div class="field"><input id="invSearch" type="search" value="${esc(search)}" placeholder="নাম বা code দিয়ে খুঁজুন…" aria-label="নাম বা code দিয়ে খুঁজুন"></div>
      <div id="invAccounts">${accountsHtml()}</div>
      ${data.decided.length ? `<h2>📋 আগের সিদ্ধান্ত</h2><div class="card">${data.decided.map((r) => `<div class="inv-line" data-ref="${esc(r.id)}">
        <span><b>${esc(r.student_name)}</b> (${esc(r.student_id)}) ← ${esc(r.referrer_name)} ${tag(r.referrer_role)}<br>
        <small>${esc(day(r.decided_at))} · ${r.status === 'approved' ? '✔ অনুমোদিত, ' + tk(r.amount) : '✖ বাতিল'}</small></span>
        <button type="button" class="btn btn-sm inv-no" data-do="delete_referral" data-sure="নিশ্চিত? মুছুন">মুছুন</button></div>`).join('')}
        <p class="muted">অনুমোদিত এন্ট্রি মুছলে সেই টাকাও ব্যালেন্স থেকে বাদ যাবে। বাতিল হওয়া শিক্ষার্থীর জন্য আবার হাতে এন্ট্রি দেওয়া যায়।</p></div>` : ''}
      <div class="card"><h3>⚙️ প্রতি ভর্তিতে কত টাকা</h3>
        <p class="muted">এখন থেকে নতুন অনুমোদনে এই অঙ্ক বসবে, শিক্ষার্থী ও শিক্ষকের কার্ডেও এটিই দেখাবে। আগের হিসাব বদলাবে না।</p>
        <form id="invAmount" class="inv-act"><label>৳ <input type="number" min="1" max="100000" step="1" required value="${data.amount}" aria-label="প্রতি ভর্তিতে কত টাকা"></label>
        <button class="btn btn-em" type="submit">সংরক্ষণ করুন</button></form></div>`;
  }

  async function reload() { await fetchData(); render(); }
  const post = (payload) => window.api('/api/admin/invite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  async function act(payload, msg, btn) {
    if (btn) btn.disabled = true;
    try {
      await post(payload);
      window.toast(msg);
      openPay = null;
      await reload();
      return true;
    } catch (ex) {
      if (btn) btn.disabled = false;
      window.toast(ex.message, true);
      return false;
    }
  }

  // Delete / reject need a second press on the same button (no native
  // confirm(), which embedded browsers dismiss by themselves).
  function sure(btn) {
    if (!btn.dataset.sure || btn.classList.contains('sure')) return true;
    const old = btn.textContent;
    btn.classList.add('sure');
    btn.textContent = btn.dataset.sure;
    setTimeout(() => { btn.classList.remove('sure'); btn.textContent = old; }, 4000);
    return false;
  }

  function onClick(e) {
    const btn = e.target.closest('[data-do]');
    if (!btn || !sure(btn)) return;
    const what = btn.dataset.do;
    const ref = btn.closest('[data-ref]'), card = btn.closest('[data-user]');
    const amount = () => Number(btn.closest('.card').querySelector('[data-amount]').value);
    if (what === 'openpay' || what === 'closepay') {
      openPay = what === 'openpay' ? card.dataset.user : null;
      document.getElementById('invAccounts').innerHTML = accountsHtml();
    } else if (what === 'approve') act({ action: 'approve', id: ref.dataset.ref, amount: amount() }, `অনুমোদন হয়েছে — ${tk(amount())} যোগ হলো।`, btn);
    else if (what === 'reject') act({ action: 'reject', id: ref.dataset.ref }, 'বাতিল করা হয়েছে।', btn);
    else if (what === 'delete_referral') act({ action: what, id: ref.dataset.ref }, 'এন্ট্রি মোছা হয়েছে।', btn);
    else if (what === 'delete_payout') act({ action: what, id: btn.dataset.id }, 'এন্ট্রি মোছা হয়েছে, টাকা ব্যালেন্সে ফিরেছে।', btn);
    else if (what === 'payout') {
      act({ action: 'payout', user_id: card.dataset.user, amount: amount(), month: card.querySelector('[data-month]').value, note: card.querySelector('[data-note]').value }, 'এন্ট্রি সংরক্ষণ হয়েছে।', btn);
    }
  }

  async function openLedger(det) {
    const box = det.querySelector('div');
    const id = det.closest('[data-user]').dataset.user;
    try {
      const { ledger } = await window.api('/api/admin/invite?user=' + encodeURIComponent(id));
      box.innerHTML = ledger.map((l) => `<div class="inv-line"><span>${l.kind === 'credit' ? 'ভর্তি: ' + esc(l.student_name || '—') + ' (' + esc(l.student_id || '') + ')' : 'বেতন: ' + esc(window.salMonthLabel(l.month)) + (l.note ? ' — ' + esc(l.note) : '')}<br><small>${esc(day(l.created_at))}</small></span>
        <span><b>${l.kind === 'credit' ? '+' : '−'}${tk(l.amount)}</b>${l.kind === 'debit' ? ` <button type="button" class="btn btn-sm inv-no" data-do="delete_payout" data-id="${esc(l.id)}" data-sure="নিশ্চিত?">মুছুন</button>` : ''}</span></div>`).join('');
    } catch (ex) { box.textContent = ex.message; }
  }

  let bound = false;
  window.loadInviteTab = async function () {
    if (!bound) {
      bound = true;
      host().addEventListener('click', onClick);
      host().addEventListener('toggle', (e) => { if (e.target.matches('[data-ledger]') && e.target.open) openLedger(e.target); }, true);
      host().addEventListener('input', (e) => {
        if (e.target.id !== 'invSearch') return;
        search = e.target.value;
        document.getElementById('invAccounts').innerHTML = accountsHtml();
      });
      host().addEventListener('submit', (e) => {
        e.preventDefault();
        const btn = e.target.querySelector('[type=submit]');
        if (e.target.id === 'invManual') act({ action: 'manual', student_id: document.getElementById('invStu').value, code: document.getElementById('invRef').value }, 'অপেক্ষমাণ তালিকায় যোগ হয়েছে।', btn);
        if (e.target.id === 'invAmount') act({ action: 'set_amount', amount: Number(e.target.querySelector('input').value) }, 'নতুন অঙ্ক সংরক্ষণ হয়েছে।', btn);
      });
    }
    if (!data) host().innerHTML = '<p class="empty">লোড হচ্ছে…</p>';
    try { await reload(); } catch (ex) { host().innerHTML = `<p class="empty">${esc(ex.message)}</p>`; }
  };
})();
