// Notice bell + সারসংক্ষেপ card for the student and teacher panels
// (2026-12-31). The office posts notices from the admin panel; this file
// only shows the ones meant for the logged-in person (the server decides
// by role + year) and marks them read in the database, so the unread
// count is right on every device. Load after exam.js + i18n.js.
(function () {
  'use strict';
  const T = (k, fb) => (typeof window.t === 'function' ? window.t(k) : fb);
  const esc = (s) => window.esc(s);
  let list = [], unread = 0, open = false, els = null;

  const when = (iso) => (window.panel && window.panel.dateTime)
    ? window.panel.dateTime(iso) : window.fmtDT(iso);
  const num = (n) => (typeof window.examLang === 'function' && window.examLang() === 'en')
    ? String(n) : window.bn(n);

  function badge() {
    if (!els) return;
    els.badge.hidden = !unread;
    els.badge.textContent = num(unread);
    els.bell.setAttribute('aria-label',
      T('notice.bell', 'নোটিশ') + (unread ? ` (${num(unread)})` : ''));
  }

  function itemHtml(n) {
    return `<button type="button" class="ntc-item${n.read ? ' read' : ''}" data-ntc="${n.id}">
      <span class="ntc-title">${n.read ? '' : '<span class="ntc-dot"></span>'}<span>${esc(n.title)}</span>${n.urgent ? `<span class="ntc-urgent-tag">${T('notice.urgent', 'জরুরি')}</span>` : ''}</span>
      <span class="ntc-body">${esc(n.body)}</span>
      <span class="ntc-when">${esc(when(n.created_at))}</span>
    </button>`;
  }

  function renderPanel() {
    if (!els) return;
    els.panel.innerHTML = `<div class="ntc-panel-head"><b>${T('notice.title', 'নোটিশ')}</b>${
      unread ? `<button type="button" class="ntc-allread" data-ntc-all>${T('notice.markAll', 'সব পড়া হয়েছে')}</button>` : ''}</div>`
      + (list.length ? list.map(itemHtml).join('')
        : `<p class="ntc-empty">${T('notice.empty', 'এখনো কোনো নোটিশ নেই।')}</p>`);
  }

  // সারসংক্ষেপ: urgent notices stay pinned as red cards; the latest
  // notice shows as a card at the top. Reading from here clears the bell.
  function renderHome() {
    const host = document.getElementById('noticeHome');
    if (!host) return;
    const urgent = list.filter((n) => n.urgent).slice(0, 3);
    const latest = list.find((n) => !urgent.includes(n));
    const card = (n, isUrgent) => `<div class="ntc-home${isUrgent ? ' urgent' : ''}">
      <span class="ntc-kicker">🔔 ${isUrgent ? T('notice.urgentNotice', 'জরুরি নোটিশ') : T('notice.latest', 'সর্বশেষ নোটিশ')}</span>
      <h2>${esc(n.title)}</h2><p>${esc(n.body)}</p>
      <span class="ntc-when">${esc(when(n.created_at))}</span>
      ${list.length > 1 ? `<button type="button" class="ntc-more" data-ntc-open>${T('notice.seeAll', 'সব নোটিশ দেখুন')}</button>` : ''}
    </div>`;
    host.innerHTML = urgent.map((n) => card(n, true)).join('')
      + (latest ? card(latest, false) : '');
  }

  function render() { badge(); renderPanel(); renderHome(); }

  async function load() {
    const d = await window.api('/api/notices');
    list = d.notices || [];
    unread = d.unread || 0;
    render();
  }

  async function markRead(ids) {
    const wanted = ids.filter((id) => {
      const n = list.find((x) => x.id === id);
      return n && !n.read;
    });
    if (!wanted.length) return;
    wanted.forEach((id) => { list.find((x) => x.id === id).read = true; });
    unread = list.filter((n) => !n.read).length;
    render();
    try {
      const d = await window.api('/api/notices', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'read', ids: wanted }),
      });
      if (typeof d.unread === 'number') { unread = d.unread; badge(); }
    } catch { load().catch(() => { /* next poll fixes it */ }); }
  }

  function setOpen(v) {
    open = v;
    if (els) {
      els.panel.hidden = !open;
      els.bell.setAttribute('aria-expanded', String(open));
    }
    if (open) load().catch(() => { /* keep what we have */ });
  }

  function mount() {
    const bar = document.querySelector('.adm-topbar');
    if (!bar || document.getElementById('ntcBell')) return;
    const wrap = document.createElement('div');
    wrap.className = 'ntc-wrap';
    wrap.innerHTML = `<button type="button" class="ntc-bell" id="ntcBell" aria-haspopup="true" aria-expanded="false" title="${T('notice.bell', 'নোটিশ')}">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15ZM10 21a2.2 2.2 0 0 0 4 0"/></svg>
        <span class="ntc-badge" id="ntcBadge" hidden></span>
      </button>
      <div class="ntc-panel" id="ntcPanel" hidden></div>`;
    bar.appendChild(wrap);
    els = {
      bell: wrap.querySelector('#ntcBell'),
      badge: wrap.querySelector('#ntcBadge'),
      panel: wrap.querySelector('#ntcPanel'),
    };
    els.bell.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!open); });
    els.panel.addEventListener('click', (e) => {
      if (e.target.closest('[data-ntc-all]')) { markRead(list.map((n) => n.id)); return; }
      const b = e.target.closest('[data-ntc]');
      if (b) markRead([Number(b.dataset.ntc)]);
    });
    document.addEventListener('click', (e) => {
      if (open && !e.target.closest('.ntc-wrap')) setOpen(false);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) setOpen(false); });
    const home = document.getElementById('pv-home');
    if (home && !document.getElementById('noticeHome')) {
      const div = document.createElement('div');
      div.id = 'noticeHome';
      home.insertBefore(div, home.firstChild);
      div.addEventListener('click', (e) => {
        if (e.target.closest('[data-ntc-open]')) { setOpen(true); window.scrollTo(0, 0); }
      });
    }
    load().catch(() => { /* bell stays, badge empty */ });
    // Keep the badge fresh while the panel stays open.
    setInterval(() => {
      if (document.hidden || open) return;
      window.api('/api/notices?count=1')
        .then((d) => { if (d.unread !== unread) return load(); })
        .catch(() => { /* next time */ });
    }, 90000);
    if (window.onExamLangChange) window.onExamLangChange(render);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
