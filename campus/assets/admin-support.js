// Admin panel, "সাপোর্ট চ্যাট" tab: what students and teachers wrote from
// their panels, with their real names, and the office's answers
// (/api/admin/support). admin.js calls window.loadSupportTab() when the tab
// opens and window.refreshSupportBadge() once at start.
(function () {
  'use strict';
  const FILTERS = [['all', 'সব'], ['wait', 'উত্তর বাকি'], ['student', 'শিক্ষার্থী'], ['teacher', 'শিক্ষক']];
  const ROLE = { student: 'শিক্ষার্থী', teacher: 'শিক্ষক' };
  const host = () => document.getElementById('tab-support');
  const $ = (s) => host().querySelector(s);
  let threads = [], cur = null, msgs = [], filter = 'all', search = '', built = false, sending = false, shown = '';
  const drafts = {};

  // "সকাল ১০:১২": the browser's own Bengali format says "AM/PM".
  function clock(iso) {
    const [h, m] = new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' }).split(':');
    const n = +h, part = n < 4 ? 'রাত' : n < 6 ? 'ভোর' : n < 12 ? 'সকাল' : n < 15 ? 'দুপুর' : n < 18 ? 'বিকাল' : n < 20 ? 'সন্ধ্যা' : 'রাত';
    return `${part} ${window.bn(n % 12 || 12)}:${window.bn(m)}`;
  }
  function when(iso, long) {
    const time = clock(iso);
    if (window.dayKey(iso) === window.todayKey()) return time;
    const day = new Date(iso).toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: long ? 'long' : 'short' });
    return long ? day + ', ' + time : day;
  }
  const tag = (r) => `<span class="sup-tag ${r === 'teacher' ? 'teacher' : ''}">${ROLE[r] || ''}</span>`;
  const post = (d) => window.api('/api/admin/support', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
  const lastId = () => (msgs.length ? msgs[msgs.length - 1].id : 0);

  function badge(n) {
    const b = document.getElementById('supportBadge');
    if (b) { b.hidden = !n; b.textContent = window.bn(n); }
    if (built) $('#supLeft').textContent = n ? `উত্তর বাকি ${window.bn(n)}টি` : 'সব বার্তার উত্তর দেওয়া হয়েছে';
  }

  function build() {
    built = true;
    host().innerHTML = `<p class="muted" id="supLeft"></p>
      <div class="sup-box"><div class="sup-side"><div class="sup-tools">
        <input type="search" id="supSearch" aria-label="নাম বা আইডি দিয়ে খুঁজুন" placeholder="নাম বা আইডি দিয়ে খুঁজুন…">
        <div class="sup-filters">${FILTERS.map(([k, n]) => `<button type="button" data-f="${k}" aria-pressed="${k === filter}">${n}</button>`).join('')}</div>
      </div><div class="sup-list"></div></div><div class="sup-chat"></div></div>`;
    host().addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.f) {
        filter = b.dataset.f;
        host().querySelectorAll('[data-f]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.f === filter));
        list();
      } else if (b.dataset.user) pick(b.dataset.user);
      else if (b.classList.contains('sup-back')) { cur = null; msgs = []; list(); chat(); }
      else if (b.classList.contains('sup-done')) done(b);
    });
    host().addEventListener('input', (e) => {
      if (e.target.id === 'supSearch') { search = e.target.value; list(); }
      if (e.target.matches('.sup-form textarea')) { drafts[cur] = e.target.value; grow(e.target); }
    });
    host().addEventListener('submit', (e) => { e.preventDefault(); send(); });
    host().addEventListener('keydown', (e) => {
      if (e.target.matches('.sup-form textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); }
    });
    chat();
  }
  function grow(t) { t.style.height = ''; t.style.height = Math.min(130, Math.max(48, t.scrollHeight + 3)) + 'px'; }

  function list() {
    const q = search.trim().toLowerCase().replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
    const rows = threads.filter((t) => (filter === 'all' || (filter === 'wait' ? t.waiting : t.role === filter))
      && (t.name.toLowerCase().includes(search.trim().toLowerCase()) || t.id.toLowerCase().includes(q)));
    const box = $('.sup-list'), top = box.scrollTop;
    const html = rows.map((t) => `<button type="button" class="sup-row${t.id === cur ? ' on' : ''}${t.waiting ? ' wait' : ''}" data-user="${esc(t.id)}">
        <span><b translate="no">${esc(t.name)}</b>${tag(t.role)}<time>${esc(when(t.last_at))}</time></span>
        <small class="id" translate="no">${esc(t.id)}${t.info ? ' · ' + esc(t.info) : ''}</small>
        <span><span class="last" translate="no">${t.last_from_admin ? 'আপনি: ' : ''}${esc(t.last_text)}</span>${t.waiting ? '<span class="sup-tag new">নতুন</span>' : ''}</span></button>`).join('')
      || `<p class="sup-none">${threads.length ? 'এখানে কোনো বার্তা নেই।' : 'এখনো কেউ বার্তা পাঠায়নি।'}</p>`;
    if (html === shown) return; // nothing new: keep the keyboard focus
    box.innerHTML = shown = html;
    box.scrollTop = top;
  }

  // The frame of the open chat; messages are filled in by draw().
  function chat() {
    const t = threads.find((x) => x.id === cur);
    $('.sup-box').classList.toggle('open', !!t);
    $('.sup-chat').innerHTML = !t ? '<p class="sup-none">বাঁদিকের তালিকা থেকে একজনের নাম চাপুন।</p>' : `
      <div class="sup-who"><button type="button" class="sup-x sup-back" aria-label="তালিকায় ফিরুন">←</button><b translate="no">${esc(t.name)}</b>${tag(t.role)}<span translate="no">${esc(t.id)}${t.info ? ' · ' + esc(t.info) : ''}</span>
        <button type="button" class="sup-done" hidden>উত্তর লাগবে না</button></div>
      <div class="sup-msgs" aria-live="polite"><p class="sup-none">লোড হচ্ছে…</p></div>
      <form class="sup-form"><textarea rows="1" maxlength="2000" aria-label="উত্তর" placeholder="উত্তর লিখুন…"></textarea><button type="submit" class="sup-send">পাঠান</button></form>`;
    if (t && drafts[cur]) { const x = $('.sup-form textarea'); x.value = drafts[cur]; grow(x); }
  }
  function draw(toEnd) {
    const box = $('.sup-chat .sup-msgs');
    if (!box) return;
    const end = toEnd || box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = msgs.map((m) => `<div class="sup-m${m.from_admin ? ' own' : ''}"><p translate="no">${esc(m.text)}</p><small>${m.from_admin ? 'অফিস · ' : ''}${esc(when(m.created_at, true))}</small></div>`).join('');
    if (end) box.scrollTop = box.scrollHeight;
  }
  function doneBtn() {
    const b = $('.sup-done'), t = threads.find((x) => x.id === cur);
    if (b) b.hidden = !(t && t.waiting);
  }

  async function loadChat(id, toEnd) {
    const d = await window.api('/api/admin/support?user=' + encodeURIComponent(id));
    if (id !== cur) return; // another name was pressed meanwhile
    msgs = d.messages;
    draw(toEnd);
  }
  async function pick(id) {
    cur = id; msgs = [];
    list(); chat(); doneBtn();
    try { await loadChat(id, true); } catch (ex) { window.toast(ex.message, true); }
    if (id === cur && matchMedia('(pointer: fine)').matches) $('.sup-form textarea').focus();
  }

  async function reload() {
    threads = (await window.api('/api/admin/support')).threads;
    badge(threads.filter((t) => t.waiting).length);
    list(); doneBtn();
    const t = threads.find((x) => x.id === cur);
    if (t && msgs.length && t.last_id > lastId()) await loadChat(cur);
  }

  async function send() {
    const box = $('.sup-form textarea'), id = cur, text = box ? box.value.trim() : '';
    if (!text || sending || !msgs.length) return;
    sending = true; $('.sup-send').disabled = true;
    try {
      await post({ action: 'reply', user_id: id, text, seen_id: lastId() });
      delete drafts[id];
      if (cur === id) { const x = $('.sup-form textarea'); x.value = ''; grow(x); }
      await reload();
      if (cur === id) draw(true);
    } catch (ex) { window.toast(ex.message, true); } // the text stays in the box
    sending = false;
    if ($('.sup-send')) $('.sup-send').disabled = false;
  }
  async function done(btn) {
    btn.disabled = true;
    try { await post({ action: 'done', user_id: cur, seen_id: lastId() }); } catch (ex) { window.toast(ex.message, true); }
    btn.disabled = false;
    reload().catch(() => { /* next check */ });
  }

  window.loadSupportTab = async function () {
    if (!built) build();
    try { await reload(); } catch (ex) { $('.sup-list').innerHTML = `<p class="sup-none">${esc(ex.message)}</p>`; }
  };
  // Background checks use plain fetch: an expired login must not throw the
  // admin out of a half-filled form.
  async function quiet() {
    if (document.hidden) return;
    const r = await fetch('/api/admin/support?count=1', { credentials: 'same-origin' });
    if (r.ok) badge((await r.json()).waiting);
  }
  let tick = 0;
  window.refreshSupportBadge = function () {
    quiet().catch(() => { /* next check */ });
    setInterval(() => {
      tick++;
      if (document.hidden) return;
      if (built && !host().hidden) { if (!sending) reload().catch(() => { /* next check */ }); }
      else if (tick % 6 === 0) quiet().catch(() => { /* next check */ });
    }, 10000);
  };
})();
