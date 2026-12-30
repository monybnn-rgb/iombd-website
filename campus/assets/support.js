// Support chat on the student and teacher panels: a "চ্যাট করুন" button above
// the AI button. What is written here goes to the office (admin panel) only,
// and the answer comes back to the same window (GET/POST /api/support).
// It uses plain fetch, not window.api: a background check that meets an
// expired login must never throw the user out of a half-filled form.
(function () {
  'use strict';
  const L = (b, e) => (window.examLang && window.examLang() === 'en' ? e : b);
  const ICON = '<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4ZM8 9h8M8 12.4h5"/></svg>';
  const SEND = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l16-8-5 16-3.5-6.5ZM11.5 13.5L20 4"/></svg>';
  let fab, win, msgs = [], loaded = false, unread = 0, sending = false, loading = null;
  const $ = (s) => win.querySelector(s);

  async function call(path, data) {
    const r = await fetch('/api/support' + path, data
      ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }
      : { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || L('সমস্যা হয়েছে, আবার চেষ্টা করুন।', 'Something went wrong, please try again.'));
    return d;
  }

  // "সকাল ১০:১২": the browser's own Bengali format says "AM/PM".
  function clock(iso) {
    const [h, m] = new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' }).split(':');
    const n = +h, part = n < 4 ? 'রাত' : n < 6 ? 'ভোর' : n < 12 ? 'সকাল' : n < 15 ? 'দুপুর' : n < 18 ? 'বিকাল' : n < 20 ? 'সন্ধ্যা' : 'রাত';
    return `${part} ${window.bn(n % 12 || 12)}:${window.bn(m)}`;
  }
  function when(iso) {
    const t = new Date(iso), loc = L('bn-BD', 'en-GB');
    const time = L(clock(iso), t.toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit', hour12: true }));
    return window.dayKey(iso) === window.todayKey() ? time
      : t.toLocaleDateString(loc, { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long' }) + ', ' + time;
  }

  function setUnread(n) {
    unread = n;
    const b = fab.querySelector('.sup-badge');
    b.hidden = !n;
    b.textContent = L(window.bn(n), String(n));
    fab.setAttribute('aria-label', L('অফিসের সাথে চ্যাট করুন', 'Chat with the office') + (n ? L(`, ${window.bn(n)}টি নতুন উত্তর`, `, ${n} new`) : ''));
  }
  function fail(m) { const e = $('.sup-err'); e.hidden = !m; e.textContent = m || ''; }

  function draw(toEnd) {
    const box = $('.sup-msgs');
    const end = toEnd || box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = `<p class="sup-hello">${L('আসসালামু আলাইকুম! যেকোনো প্রশ্ন এখানে লিখুন। অফিস দেখে এখানেই উত্তর দেবে ইনশাআল্লাহ।', 'Assalamu alaikum! Write any question here. The office will answer here, in sha Allah.')}</p>`
      + msgs.map((m) => `<div class="sup-m${m.from_admin ? '' : ' own'}"><p translate="no">${window.esc(m.text)}</p><small>${m.from_admin ? L('অফিস', 'Office') + ' · ' : ''}${window.esc(when(m.created_at))}</small></div>`).join('');
    if (end) box.scrollTop = box.scrollHeight;
  }

  function add(list) {
    const have = new Set(msgs.map((m) => m.id));
    const fresh = list.filter((m) => !have.has(m.id));
    msgs = msgs.concat(fresh).sort((a, b) => a.id - b.id);
    return fresh.length;
  }
  // One request at a time, so two answers can never cross each other.
  function load() {
    if (!loading) loading = (async () => {
      const last = msgs.length ? msgs[msgs.length - 1].id : 0;
      const n = add((await call(last ? '?after=' + last : '')).messages);
      if (n || !loaded) draw(!loaded);
      loaded = true;
      const seen = msgs.filter((m) => m.from_admin).pop();
      if (!win.hidden && seen && (n || unread)) { await call('', { action: 'seen', id: seen.id }); setUnread(0); }
    })().finally(() => { loading = null; });
    return loading;
  }

  function open(yes) {
    win.hidden = !yes;
    document.body.classList.toggle('sup-open', yes);
    if (!yes) { fab.focus(); return; }
    fail('');
    draw(true);
    load().catch((ex) => fail(ex.message));
    if (matchMedia('(pointer: fine)').matches) $('textarea').focus();
  }

  function grow(t) { t.style.height = ''; t.style.height = Math.min(130, Math.max(48, t.scrollHeight + 3)) + 'px'; }

  async function send() {
    const t = $('textarea'), text = t.value.trim();
    if (!text || sending) return;
    sending = true; $('.sup-send').disabled = true; fail('');
    try {
      const d = await call('', { text });
      add([d.message]);
      if (t.value.trim() === text) { t.value = ''; grow(t); }
      draw(true);
    } catch (ex) { fail(ex.message); } // the text stays in the box
    sending = false; $('.sup-send').disabled = false;
  }

  function labels() {
    fab.querySelector('.txt').textContent = L('চ্যাট করুন', 'Chat with us');
    $('.sup-head b').textContent = L('অফিসের সাথে চ্যাট', 'Chat with the office');
    $('.sup-head span').textContent = L('আপনার কথা শুধু অফিস দেখবে', 'Only the office sees your messages');
    win.setAttribute('aria-label', L('অফিসের সাথে চ্যাট', 'Chat with the office'));
    $('.sup-x').setAttribute('aria-label', L('চ্যাট বন্ধ করুন', 'Close chat'));
    $('textarea').placeholder = L('আপনার প্রশ্ন লিখুন…', 'Write your question…');
    $('textarea').setAttribute('aria-label', L('আপনার প্রশ্ন', 'Your question'));
    $('.sup-send span').textContent = L('পাঠান', 'Send');
    setUnread(unread);
    draw();
  }

  async function init() {
    const user = await window.me();
    // Not for admins, and not while an admin only looks at a teacher's panel.
    if (!user || user.viewed_by || !['student', 'teacher'].includes(user.role)) return;
    fab = document.createElement('button');
    fab.type = 'button'; fab.id = 'supFab'; fab.className = 'sup-fab';
    fab.innerHTML = ICON + '<span class="txt"></span><span class="sup-badge" hidden></span>';
    win = document.createElement('section');
    win.id = 'supWin'; win.className = 'sup-win'; win.hidden = true;
    win.innerHTML = `<div class="sup-head">${ICON}<div><b></b><span></span></div><button type="button" class="sup-x">✕</button></div>
      <div class="sup-msgs" aria-live="polite"></div><p class="sup-err" role="alert" hidden></p>
      <form class="sup-form"><textarea rows="1" maxlength="2000"></textarea><button type="submit" class="sup-send">${SEND}<span></span></button></form>`;
    document.body.append(fab, win);
    labels();
    fab.addEventListener('click', () => open(true));
    $('.sup-x').addEventListener('click', () => open(false));
    win.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
    $('form').addEventListener('submit', (e) => { e.preventDefault(); send(); });
    $('textarea').addEventListener('input', (e) => grow(e.target));
    // Enter sends on a computer; on a phone it makes a new line.
    $('textarea').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); }
    });
    if (window.onExamLangChange) window.onExamLangChange(labels);

    const count = () => call('?count=1').then((d) => { if (win.hidden) setUnread(d.unread); });
    const check = () => { if (!document.hidden) (win.hidden ? count() : load()).catch(() => { /* next time */ }); };
    check();
    let tick = 0; // open window: every 8 seconds; closed: about every 90
    setInterval(() => { tick++; if (!win.hidden || tick % 11 === 0) check(); }, 8000);
    document.addEventListener('visibilitychange', check);
  }
  init().catch(() => { /* no chat; the panel itself does not depend on it */ });
})();
