// IOMBD Exam App — shared frontend helpers (plain JS, no dependencies).
// Every exam page loads this first, then its own page script.
(function () {
  'use strict';

  const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
  window.bn = function (n) {
    return String(n).replace(/\d/g, (d) => BN_DIGITS[+d]);
  };
  window.esc = function (s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  window.fmtDT = function (iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('bn-BD', {
        timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric',
        hour: 'numeric', minute: '2-digit',
      });
    } catch { return iso; }
  };
  window.fmtTime = function (iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit' });
    } catch { return iso; }
  };

  // Routine dates (Asia/Dhaka): day key 'YYYY-MM-DD', Bengali day label,
  // and today's key. Exams are grouped by the date of their start_at.
  window.dayKey = function (iso) {
    if (!iso) return '';
    try {
      const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
      const g = (t) => p.find((x) => x.type === t).value;
      return `${g('year')}-${g('month')}-${g('day')}`;
    } catch { return String(iso).slice(0, 10); }
  };
  window.todayKey = function () { return window.dayKey(new Date().toISOString()); };
  window.fmtDay = function (iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    } catch { return iso; }
  };

  // Syllabus stored as a JSON string in the DB (admin detail API returns it raw).
  window.parseSyllabus = function (raw) {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch { return null; }
  };

  // Syllabus block (shared by student list, take page, teacher + admin panels).
  // s = {from_chapter, to_chapter, chapter_names?, pages_from?, pages_to?, advice?}
  window.syllabusHtml = function (s) {
    if (!s || !s.from_chapter || !s.to_chapter) return '';
    let rows = `<p><b>অধ্যায়:</b> ${esc(s.from_chapter)} — ${esc(s.to_chapter)}</p>`;
    if (s.chapter_names) rows += `<p><b>অধ্যায়ের নাম:</b> ${esc(s.chapter_names)}</p>`;
    if (s.pages_from && s.pages_to) rows += `<p><b>পৃষ্ঠা:</b> ${bn(s.pages_from)} — ${bn(s.pages_to)}</p>`;
    if (s.advice) rows += `<p><b>শিক্ষকের মতামত:</b> ${esc(s.advice)}</p>`;
    return `<div class="syllabus"><h4>📖 সিলেবাস</h4>${rows}</div>`;
  };

  let toastTimer = null;
  window.toast = function (msg, isErr) {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('translate', 'no'); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.toggle('err', !!isErr);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 3500);
  };

  // fetch with same-origin credentials; 401 -> login page.
  window.api = async function (path, opts) {
    const res = await fetch(path, { credentials: 'same-origin', ...(opts || {}) });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { /* non-JSON (CSV etc.) */ }
    if (res.status === 401 && !location.pathname.endsWith('/exam/') && !location.pathname.endsWith('/exam/index.html')) {
      location.href = '/exam/';
      throw new Error('লগইন করুন।');
    }
    if (!res.ok) throw new Error((data && data.error) || ('সমস্যা হয়েছে (' + res.status + ')'));
    return data;
  };
  window.apiRaw = async function (path, opts) {
    const res = await fetch(path, { credentials: 'same-origin', ...(opts || {}) });
    if (res.status === 401) { location.href = '/exam/'; throw new Error('লগইন করুন।'); }
    if (!res.ok) {
      let msg = 'সমস্যা হয়েছে (' + res.status + ')';
      try { const d = await res.clone().json(); if (d.error) msg = d.error; } catch { /* ignore */ }
      throw new Error(msg);
    }
    return res;
  };

  let _me = null;
  window.me = async function () {
    if (_me) return _me;
    const d = await window.api('/api/auth/me');
    _me = d.user;
    return _me;
  };

  window.logout = async function () {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch { /* ignore */ }
    location.href = '/exam/';
  };

  // Header chrome (same on every exam page). Call renderHeader() on load.
  window.renderHeader = function (user) {
    const host = document.getElementById('examHeader');
    if (!host) return;
    const links = [
      { href: '/exam/student.html', label: 'আমার পরীক্ষা', roles: ['student'] },
      { href: '/exam/teacher.html', label: 'খাতা দেখুন', roles: ['teacher'] },
      { href: '/exam/admin.html', label: 'অ্যাডমিন', roles: ['admin'] },
    ];
    const nav = user ? links.filter((l) => l.roles.includes(user.role))
      .map((l) => `<a href="${l.href}">${l.label}</a>`).join('') : '';
    host.innerHTML = `
      <div class="exam-head"><div class="wrap">
        <a class="brand2" href="/exam/">পরীক্ষা — IOMBD<small>ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশ</small></a>
        <nav class="exam-nav">${nav}
          ${user ? `<span class="exam-user">${esc(user.name)} (${esc(user.id)})</span>
          <a href="#" id="logoutLink">লগআউট</a>` : `<a href="/exam/">লগইন</a>`}
          <div class="lang-switch notranslate" id="langSwitch">
            <button class="lang-btn" id="langBtn" type="button" aria-haspopup="true" aria-expanded="false">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.9 5.7 3.9 9s-1.4 6.4-3.9 9c-2.5-2.6-3.9-5.7-3.9-9S9.5 5.6 12 3z"/></svg>
              <span id="langLabel">বাংলা / BD</span><span class="caret">▾</span>
            </button>
            <div class="lang-menu" id="langMenu" role="menu"></div>
          </div>
        </nav>
      </div></div>`;
    const lo = document.getElementById('logoutLink');
    if (lo) lo.addEventListener('click', (e) => { e.preventDefault(); window.logout(); });
    // Language switcher (Google Translate, same as the main website).
    if (window.initExamTranslate) window.initExamTranslate();
  };
  window.renderFooter = function () {
    const host = document.getElementById('examFooter');
    if (!host) return;
    host.innerHTML = `<footer class="exam-foot"><div class="wrap">
      <a href="https://iombd.com">iombd.com</a> · অফিস (কল ও WhatsApp): <a href="tel:+8801647399303">০১৬৪৭-৩৯৯৩০৩</a><br>
      পরীক্ষা সংক্রান্ত সমস্যা হলে অফিসে জানান।</div></footer>`;
  };

  // Guard a page: require login (+ optional roles). Returns the user.
  window.guard = async function (roles) {
    let user = null;
    try { user = await window.me(); } catch { location.href = '/exam/'; throw new Error('login'); }
    if (roles && roles.length && !roles.includes(user.role)) {
      location.href = '/exam/';
      throw new Error('role');
    }
    window.renderHeader(user);
    window.renderFooter();
    return user;
  };
})();
