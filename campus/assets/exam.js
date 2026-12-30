// IOMBD Exam App — shared frontend helpers (plain JS, no dependencies).
// Every exam page loads this first, then its own page script.
//
// Language: the exam pages use the IN-APP Bengali/English toggle
// (exam/assets/i18n.js — window.t / window.examLang / window.applyExamLang).
// The old Google Translate switcher (translate.js) is NOT loaded by exam
// pages anymore: it cannot work on logged-in pages (the translate.goog
// proxy drops the session). t() falls back to the Bengali string when a
// key is missing, so a missing key never breaks the page. T() below is a
// local guard so exam.js still works if i18n.js has not loaded yet.
(function () {
  'use strict';

  function T(key, fb) { return (typeof window.t === 'function') ? window.t(key) : fb; }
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

  // Exam time range (Asia/Dhaka): same day -> "start date+time — end time";
  // different days -> the full end date+time too. Without this, a long
  // window (e.g. the demo exam, 2026-01-01 06:00 to 2027-12-31 05:59) reads
  // as "end before start" because only the end TIME is shown.
  window.fmtRange = function (startIso, endIso) {
    if (!startIso) return '—';
    if (!endIso) return window.fmtDT(startIso);
    return window.dayKey(startIso) === window.dayKey(endIso)
      ? window.fmtDT(startIso) + ' — ' + window.fmtTime(endIso)
      : window.fmtDT(startIso) + ' — ' + window.fmtDT(endIso);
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
    let rows = `<p><b>${T('common.sylChapters', 'অধ্যায়:')}</b> ${esc(s.from_chapter)} — ${esc(s.to_chapter)}</p>`;
    if (s.chapter_names) rows += `<p><b>${T('common.sylChapterNames', 'অধ্যায়ের নাম:')}</b> ${esc(s.chapter_names)}</p>`;
    if (s.pages_from && s.pages_to) rows += `<p><b>${T('common.sylPages', 'পৃষ্ঠা:')}</b> ${bn(s.pages_from)} — ${bn(s.pages_to)}</p>`;
    if (s.advice) rows += `<p><b>${T('common.sylAdvice', 'শিক্ষকের মতামত:')}</b> ${esc(s.advice)}</p>`;
    return `<div class="syllabus"><h4>${T('common.sylTitle', '📖 সিলেবাস')}</h4>${rows}</div>`;
  };

  // ---------- books (Google Drive downloads) ----------
  // Used by the student panel. books = [{id, title, year,
  // year_name, download_url}] sorted by year. Groups by year with a heading
  // per year; each row is the book name + a download button only (no cover
  // image, no description). The download URL is the direct-download form,
  // so clicking it starts the download from Google Drive at once.
  // (Teachers never see books — GET /api/books rejects them with 403.)
  window.YEAR_NAMES = ['১ম বর্ষ', '২য় বর্ষ', '৩য় বর্ষ', '৪র্থ বর্ষ', '৫ম বর্ষ'];
  window.yearName = function (n) {
    return window.YEAR_NAMES[n - 1] || '';
  };
  // Each year's books are shown in two sections: মূল বই (text books) and
  // শরাহ (commentaries). The book's name decides the section: "শরাহ: কুদুরি"
  // or "কাফিয়া (শরাহ)" goes under শরাহ, everything else under মূল বই.
  window.splitBooks = function (books) {
    const isSharah = (b) => {
      const t = String(b.title || '').trim();
      return t.startsWith('শরাহ') || t.includes('(শরাহ)');
    };
    return { main: books.filter((b) => !isSharah(b)), sharah: books.filter(isSharah) };
  };
  window.booksHtml = function (books) {
    if (!books || !books.length) return `<p class="empty">${T('common.booksEmpty', 'এখনো কোনো বই দেওয়া হয়নি — অফিস বই দিলে এখানে আসবে।')}</p>`;
    const groups = {};
    books.forEach((b) => { (groups[b.year] = groups[b.year] || []).push(b); });
    const years = Object.keys(groups).map(Number).sort((x, y) => x - y);
    const oneYear = years.length === 1;
    const section = (title, list) => (list.length ? `<h3 class="book-sec">${title}</h3>${list.map((b) => `<div class="card">
        <div class="row between">
          <div><h3>${esc(b.title)}</h3>${oneYear ? '' : `<p class="muted">${esc(b.year_name || window.yearName(b.year))}</p>`}</div>
          <a class="btn btn-em btn-sm" href="${esc(b.download_url)}" target="_blank" rel="noopener">⬇️ ডাউনলোড</a>
        </div>
      </div>`).join('')}` : '');
    return years.map((y) => {
      const { main, sharah } = window.splitBooks(groups[y]);
      const list = section(T('common.booksMain', '📘 মূল বই'), main) + section(T('common.booksSharah', '📖 শরাহ'), sharah);
      return oneYear ? list : `<h2>${esc(groups[y][0].year_name || window.yearName(y))}</h2>${list}`;
    }).join('');
  };

  // ---------- class recordings (YouTube links only) ----------
  // Used by the student panel. recordings = [{id, book, year, year_name,
  // class_date, youtube_link, teacher_id, teacher_name}] for ONE book,
  // sorted class_date DESC (newest first — the API already sorts this
  // way). Each row is the class date + teacher name + a "রেকর্ড দেখুন"
  // button that opens the YouTube link in a new tab. No thumbnail, no
  // image. (Teachers never see recordings — GET /api/recordings rejects
  // them with 403.)
  // Class rating: ratingsMap (optional) = { recording_id: { stars,
  // comment } } — the student's own ratings. Each row shows either a
  // "⭐ রেটিং দিন" button (opens the rating form in [data-ratebox]) or
  // the rating they already gave (a rating can never be re-submitted).
  window.recordingsHtml = function (recordings, ratingsMap) {
    if (!recordings || !recordings.length) return `<p class="empty">${T('common.recEmpty', 'এই কিতাবের কোনো রেকর্ড এখনো দেওয়া হয়নি — অফিস রেকর্ড দিলে এখানে আসবে।')}</p>`;
    const rated = ratingsMap || {};
    return recordings.map((r) => {
      const my = rated[r.id];
      const teacher = r.teacher_name ? `<p class="muted">👨‍🏫 ${esc(r.teacher_name)}</p>` : '';
      const rateArea = my
        ? window.ratedBadgeHtml(my)
        : `<button class="btn btn-gold btn-sm" type="button" data-rate-rec="${esc(r.id)}">${T('student.rateBtn', '⭐ রেটিং দিন')}</button>`;
      return `<div class="card">
      <div class="row between">
        <div><h3>${esc(window.fmtDay(r.class_date + 'T00:00:00Z'))}</h3>${teacher}</div>
        <a class="btn btn-em btn-sm" href="${esc(r.youtube_link)}" target="_blank" rel="noopener">${T('student.recWatch', '▶️ রেকর্ড দেখুন')}</a>
      </div>
      <div class="row" data-rate-area="${esc(r.id)}">${rateArea}</div>
      <div data-ratebox="${esc(r.id)}"></div>
    </div>`;
    }).join('');
  };

  // ---------- class ratings (stars) ----------
  // Render 1–5 stars: filled ★ up to the (rounded) value, the rest dimmed.
  // Used by the student recordings list, the teacher ratings tab and the
  // admin ratings tab. stars may be fractional (an average) — it is
  // rounded for display; the number itself is shown beside it.
  window.starsHtml = function (stars) {
    const full = Math.max(0, Math.min(5, Math.round(Number(stars) || 0)));
    let h = '';
    for (let i = 1; i <= 5; i++) h += i <= full ? '★' : '<span class="star-off">★</span>';
    return `<span class="stars">${h}</span>`;
  };

  // Badge shown on a recording row when the student already rated it
  // (my = { stars, comment }).
  window.ratedBadgeHtml = function (my) {
    const c = my.comment ? ` — ${esc(my.comment)}` : '';
    return `<span class="muted">${window.starsHtml(my.stars)} ${bn(my.stars)} / ${bn(5)}${c}</span>`;
  };


  // ---------- teacher salary / Quran class helpers ----------
  window.DAY_NAMES_BN = ['শনিবার', 'রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার'];
  window.routineTime = function (r) {
    return r.time || (r.hour + ':' + String(r.minute).padStart(2, '0') + ' ' + r.ampm);
  };
  window.salMonthLabel = function (monthKey) {
    try {
      return new Date(monthKey + '-01T00:00:00Z').toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', month: 'long', year: 'numeric' });
    } catch { return monthKey; }
  };
  window.salBadge = function (status) {
    if (status === 'paid') return '<span class="badge badge-done">Paid ✓</span>';
    if (status === 'partial') return '<span class="badge badge-gold">আংশিক</span>';
    return '<span class="badge badge-red">Due</span>';
  };
  // Printable salary memo/invoice (generated on demand, never stored).
  window.salaryMemoHtml = function (memo) {
    const kindBn = memo.kind === 'quran' ? 'কোরআন ক্লাস (মাসিক)' : 'আলেম ক্লাস (ক্লাসভিত্তিক)';
    const rows = (memo.items || []).map((i) =>
      `<tr><td>${esc(i.label)}${i.detail ? `<br><small>${esc(i.detail)}</small>` : ''}</td><td style="text-align:right">৳${bn(i.amount)}</td></tr>`).join('');
    return `<div style="font-family:sans-serif;color:#1d2b25;max-width:640px;margin:0 auto;padding:20px">
      <div style="text-align:center;border-bottom:2px solid #c9a227;padding-bottom:10px;margin-bottom:12px">
        <div style="font-size:20px;font-weight:800;color:#0e4d33">ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশ</div>
        <div style="color:#7a6200;font-weight:700">শিক্ষকের বেতন পরিশোধের Memo</div>
        <small>Memo নং: ${esc(memo.memo_no)} · তারিখ: ${esc(window.fmtDay(memo.paid_at))}</small>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:15px">
        <tr><td>শিক্ষক</td><td style="text-align:right"><b>${esc(memo.teacher_name || memo.teacher_id || '')}</b></td></tr>
        <tr><td>ধরন</td><td style="text-align:right"><b>${kindBn}</b></td></tr>
        ${memo.method ? `<tr><td>মাধ্যম</td><td style="text-align:right"><b>${esc(memo.method)}</b></td></tr>` : ''}
        ${rows}
        <tr style="border-top:2px solid #0e4d33"><td><b>মোট পরিশোধিত</b></td><td style="text-align:right"><b>৳${bn(memo.total_amount)}</b></td></tr>
        <tr><td>বাকি (Due)</td><td style="text-align:right"><b>৳${bn(memo.due_after || 0)}</b></td></tr>
      </table>
      ${memo.note ? `<p>নোট: ${esc(memo.note)}</p>` : ''}
      <p style="color:#555;font-size:13px">তলাবা ক্যাম্পাস · iombd.com · অফিস: 01647399303</p>
    </div>`;
  };
  window.printSalaryMemo = function (memo) {
    const w = window.open('', '_blank');
    if (!w) { window.toast('Memo খুলতে পারলাম না — popup allow করুন।', true); return; }
    w.document.write('<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>' +
      esc(memo.memo_no) + '</title></head><body>' + window.salaryMemoHtml(memo) +
      '<script>window.onload=function(){window.print()}<\/script></body></html>');
    w.document.close();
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
  // Admin viewing a teacher's panel (read-only): teacher.html?view=<id>.
  // Kept per browser tab, so the script page works too and the admin's other
  // tabs are untouched. The server allows it for admins only, GET only.
  const VIEW_KEY = 'campus-view-teacher';
  let viewId = '';
  try {
    if (/\/campus\/(teacher|mark)(\.html)?$/.test(location.pathname)) {
      const q = new URLSearchParams(location.search).get('view');
      if (q) sessionStorage.setItem(VIEW_KEY, q);
      viewId = sessionStorage.getItem(VIEW_KEY) || '';
    } else sessionStorage.removeItem(VIEW_KEY);
  } catch { /* storage blocked: no view mode */ }
  function withView(opts) {
    const o = { credentials: 'same-origin', ...(opts || {}) };
    if (viewId) o.headers = { ...(o.headers || {}), 'x-view-teacher': viewId };
    return o;
  }

  window.api = async function (path, opts) {
    const res = await fetch(path, withView(opts));
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { /* non-JSON (CSV etc.) */ }
    if (res.status === 401 && !location.pathname.endsWith('/campus/') && !location.pathname.endsWith('/campus/index.html')) {
      location.href = '/campus/';
      throw new Error('লগইন করুন।');
    }
    if (!res.ok) throw new Error((data && data.error) || ('সমস্যা হয়েছে (' + res.status + ')'));
    return data;
  };
  window.apiRaw = async function (path, opts) {
    const res = await fetch(path, withView(opts));
    if (res.status === 401) { location.href = '/campus/'; throw new Error('লগইন করুন।'); }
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
    location.href = '/campus/';
  };

  // Header chrome (same on every exam page). Call renderHeader() on load.
  window.renderHeader = function (user) {
    const host = document.getElementById('examHeader');
    if (!host) return;
    const links = [
      { href: '/campus/student.html', key: 'common.navStudent', label: T('common.navStudent', 'আমার পরীক্ষা'), roles: ['student'] },
      { href: '/campus/teacher.html', key: 'common.navTeacher', label: T('common.navTeacher', 'খাতা দেখুন'), roles: ['teacher'] },
      { href: '/campus/admin.html', key: 'common.navAdmin', label: T('common.navAdmin', 'অ্যাডমিন'), roles: ['admin'] },
    ];
    const nav = user ? links.filter((l) => l.roles.includes(user.role))
      .map((l) => `<a href="${l.href}" data-i18n="${l.key}">${l.label}</a>`).join('') : '';
    // In-app language toggle (i18n.js): one button, "EN" while Bengali,
    // "বাংলা" while English. Instant, same page, no session loss — the
    // Google Translate switcher used to live here and is gone (it cannot
    // work on logged-in pages; see i18n.js header).
    const langLabel = (typeof window.examLang === 'function' && window.examLang() === 'en') ? 'বাংলা' : 'EN';
    host.innerHTML = `
      <div class="exam-head"><div class="wrap">
        <a class="brand2" href="/campus/"><span data-i18n="common.brand">${T('common.brand', 'তলাবা ক্যাম্পাস — IOMBD')}</span><small data-i18n="common.brandSub">${T('common.brandSub', 'ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশ')}</small></a>
        <nav class="exam-nav">${nav}
          ${user ? `<span class="exam-user">${esc(user.name)} (${esc(user.id)})</span>
          ${user.viewed_by ? '' : `<a href="#" id="logoutLink" data-i18n="common.navLogout">${T('common.navLogout', 'লগআউট')}</a>`}` : `<a href="/campus/" data-i18n="common.navLogin">${T('common.navLogin', 'লগইন')}</a>`}
          <button class="lang-btn" id="langToggle" type="button" title="English / বাংলা">${langLabel}</button>
        </nav>
      </div></div>${user && user.viewed_by ? `
      <div role="status" style="position:sticky;top:0;z-index:50;background:#c9a864;color:#1d2b25;padding:10px 0"><div class="wrap" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap">
        <span>👁️ আপনি <b>${esc(user.name)}</b>-এর প্যানেল দেখছেন — <b>শুধু দেখার জন্য</b>, কিছু বদলানো যাবে না।</span>
        <a href="/campus/admin.html" class="btn btn-em btn-sm">← অ্যাডমিনে ফিরুন</a></div></div>` : ''}`;
    const lo = document.getElementById('logoutLink');
    if (lo) lo.addEventListener('click', (e) => { e.preventDefault(); window.logout(); });
  };
  window.renderFooter = function () {
    const host = document.getElementById('examFooter');
    if (!host) return;
    host.innerHTML = `<footer class="exam-foot"><div class="wrap">
      <a href="https://iombd.com">iombd.com</a> · <span data-i18n="common.footOffice">${T('common.footOffice', 'অফিস (কল ও WhatsApp)')}</span>: <a href="tel:+8801647399303">০১৬৪৭-৩৯৯৩০৩</a><br>
      <span data-i18n="common.footNote">${T('common.footNote', 'পরীক্ষা সংক্রান্ত সমস্যা হলে অফিসে জানান।')}</span></div></footer>`;
  };

  // Guard a page: require login (+ optional roles). Returns the user.
  window.guard = async function (roles) {
    let user = null;
    try { user = await window.me(); } catch { location.href = '/campus/'; throw new Error('login'); }
    if (roles && roles.length && !roles.includes(user.role)) {
      location.href = '/campus/';
      throw new Error('role');
    }
    window.renderHeader(user);
    window.renderFooter();
    return user;
  };

  // Panel guide video (Nazrin, 2026-12-31): shown once right after login
  // ("আগে ভিডিওটা দেখুন", skippable), then never auto-shown again on this
  // browser (localStorage per role+user). A permanent sidebar/card link
  // in the panel HTML keeps the video reachable any time.
  window.guideVideo = function (cfg) {
    try { if (localStorage.getItem(cfg.storageKey)) return; } catch (e) { /* private mode: still show */ }
    const wrap = document.createElement('div');
    wrap.className = 'guide-modal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', cfg.title);
    wrap.innerHTML = `<div class="guide-card">
      <h2>${esc(cfg.title)}</h2>
      <p>${esc(cfg.desc)}</p>
      <div class="guide-frame"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(cfg.videoId)}?rel=0" title="${esc(cfg.title)}" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>
      <div class="guide-actions">
        <button type="button" class="btn btn-gold" data-guide-close>দেখা হয়েছে, প্যানেলে যান</button>
        <button type="button" class="btn btn-ghost" data-guide-close>এড়িয়ে যান (Skip)</button>
      </div>
      <p class="guide-note">পরে আবার দেখতে চাইলে বাম দিকের মেনুতে “ভিডিও গাইড” লিংকটি সবসময় থাকবে।</p>
    </div>`;
    function close() {
      try { localStorage.setItem(cfg.storageKey, '1'); } catch (e) { /* ignore */ }
      wrap.remove();
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap || e.target.closest('[data-guide-close]')) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
  };
})();
