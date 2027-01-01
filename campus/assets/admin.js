// Admin dashboard: exams, Excel import, question bank, users, results.
(function () {
  'use strict';

  const SUBJECTS = ['এসো আরবী শিখি', 'ছফওয়াতুল মাছাদির', 'মীযান ও মুনশাইব', 'এসো উর্দূ শিখি', 'এসো ফিক্বহ শিখি', 'আল ফিকহুল মুয়াস্সার', 'শরহে মিয়াতে আমেল', 'এসো নাহব শিখি', 'আত তামরীন আল কিতাবী', 'তালীমুল ইসলাম ১ম খণ্ড', 'আদাবুল মুতাল্লিমিন', 'সহজ নাহ্-বেমীর', 'শরহে বেকায়া', 'কুদুরী', 'হেদায়াতুন নাহু', 'এসো ছরফ শিখি', 'এসো আরবী শিখি ৩য় খণ্ড', 'আত-তারীক ইলাল ইনশা', 'কাসাসুন নাবিয়্যিন', 'তারিখুল ইসলাম', 'কাফিয়া', 'হেদায়া', 'কুরআন তরজমা', 'উসূলুশ শাশী', 'মাবাদীউল উসুল', 'এসো বালাগাত শিখি', 'যাদুত তালেবীন', 'এসো নাহব শিখি ও শরহে মিয়াতে আমেল', 'আত-তামরীনুল কিতাবী', 'তারিখুল ইসলাম ও আল ফিকহুল মুয়াস্সার', 'এসো বালাগাত শিখি ও যাদুত তালিবিন'];
  // Year → subjects (from the class routine). A subject taught in more than one
  // year appears in each of those years. Years with no mapping (৪র্থ/৫ম বর্ষ)
  // fall back to the full list so exams can still be created for them.
  const SUBJECTS_BY_YEAR = {
    '১ম বর্ষ': ['এসো আরবী শিখি', 'ছফওয়াতুল মাছাদির', 'মীযান ও মুনশাইব', 'এসো উর্দূ শিখি', 'এসো ফিক্বহ শিখি', 'শরহে মিয়াতে আমেল', 'এসো নাহব শিখি', 'আত তামরীন আল কিতাবী', 'তালীমুল ইসলাম ১ম খণ্ড', 'আদাবুল মুতাল্লিমিন', 'এসো নাহব শিখি ও শরহে মিয়াতে আমেল', 'আত-তামরীনুল কিতাবী'],
    '২য় বর্ষ': ['সহজ নাহ্-বেমীর', 'কুদুরী', 'হেদায়াতুন নাহু', 'এসো ছরফ শিখি', 'এসো আরবী শিখি ৩য় খণ্ড', 'আত-তারীক ইলাল ইনশা', 'কাসাসুন নাবিয়্যিন', 'তারিখুল ইসলাম', 'আল ফিকহুল মুয়াস্সার', 'তারিখুল ইসলাম ও আল ফিকহুল মুয়াস্সার'],
    '৩য় বর্ষ': ['শরহে বেকায়া', 'কাফিয়া', 'হেদায়া', 'কুরআন তরজমা', 'উসূলুশ শাশী', 'মাবাদীউল উসুল', 'এসো বালাগাত শিখি', 'যাদুত তালেবীন', 'এসো বালাগাত শিখি ও যাদুত তালিবিন', 'এসো ছরফ শিখি'],
  };
  function subjectsForYear(year) { return SUBJECTS_BY_YEAR[year] || SUBJECTS; }
  const DEFAULTS = {
    'মাসিক': { marks_mcq: 3, marks_typed: 6, marks_khata: 14, req_mcq: 8, req_typed: 2, req_khata: 1, duration_min: 60 },
    'প্রথম সাময়িক': { marks_mcq: 4, marks_typed: 5, marks_khata: 10, req_mcq: 10, req_typed: 4, req_khata: 4, duration_min: 120 },
    'দ্বিতীয় সাময়িক': { marks_mcq: 4, marks_typed: 5, marks_khata: 10, req_mcq: 10, req_typed: 4, req_khata: 4, duration_min: 120 },
    'বার্ষিক পরীক্ষা': { marks_mcq: 4, marks_typed: 5, marks_khata: 10, req_mcq: 10, req_typed: 4, req_khata: 4, duration_min: 120 },
  };
  function typeBn(t) { return t === 'mcq' ? window.t('teacher.qMcq') : t === 'typed' ? window.t('teacher.qTyped') : window.t('teacher.qKhata'); }

  let detailExamId = null;
  let currentTab = 'exams'; // for the language listener
  let importPreview = null;
  let uFilterState = null; // users-tab search, kept across table reloads

  function dtLocal(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function toISO(local) {
    const t = Date.parse(local);
    return Number.isFinite(t) ? new Date(t).toISOString() : '';
  }


  // ---------- inline ask modal (replaces native prompt()) ----------
  // Native prompt() is auto-dismissed in automated/embedded browsers, so
  // the button looked dead. This shows an in-page modal instead and
  // resolves with the typed value, or null on cancel.
  // opts: { title, hint, value, inputType, validate(v)->errorText|null }
  function askModal(opts) {
    return new Promise((resolve) => {
      const old = document.getElementById('askModalOverlay');
      if (old) old.remove();
      const ov = document.createElement('div');
      ov.id = 'askModalOverlay';
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(6,32,22,.55);z-index:400;display:flex;align-items:center;justify-content:center;padding:16px';
      ov.innerHTML = `
        <div style="background:#fdf8ec;color:#123528;border-radius:14px;max-width:420px;width:100%;padding:22px;box-shadow:0 18px 50px rgba(0,0,0,.35);border-top:5px solid #c9a86a">
          <div style="font-weight:800;font-size:1.05rem;margin-bottom:6px"></div>
          <div class="ask-hint" style="font-size:.9rem;opacity:.85;margin-bottom:12px;white-space:pre-line"></div>
          <input class="ask-input" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #c9a86a;border-radius:9px;font-size:1rem;background:#fff;color:#123528">
          <div class="ask-err" style="color:#8c1d1d;font-weight:700;font-size:.88rem;min-height:1.2em;margin:6px 0"></div>
          <div style="display:flex;gap:10px;justify-content:flex-end">
            <button type="button" class="ask-cancel" style="padding:10px 18px;border-radius:9px;border:1.5px solid #00623e;background:transparent;color:#00623e;font-weight:700;cursor:pointer">বাতিল</button>
            <button type="button" class="ask-save" style="padding:10px 22px;border-radius:9px;border:none;background:#00623e;color:#f5efdd;font-weight:800;cursor:pointer">সেভ করুন</button>
          </div>
        </div>`;
      ov.querySelector('div').firstElementChild.textContent = opts.title || '';
      ov.querySelector('.ask-hint').textContent = opts.hint || '';
      const input = ov.querySelector('.ask-input');
      input.type = opts.inputType || 'text';
      input.value = opts.value || '';
      if (opts.placeholder) input.placeholder = opts.placeholder;
      const err = ov.querySelector('.ask-err');
      const done = (v) => { ov.remove(); resolve(v); };
      ov.querySelector('.ask-cancel').addEventListener('click', () => done(null));
      ov.addEventListener('click', (e) => { if (e.target === ov) done(null); });
      const save = () => {
        const v = input.value;
        const msg = opts.validate ? opts.validate(v) : null;
        if (msg) { err.textContent = msg; input.focus(); return; }
        done(v);
      };
      ov.querySelector('.ask-save').addEventListener('click', save);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); save(); }
        if (e.key === 'Escape') done(null);
      });
      document.body.appendChild(ov);
      input.focus(); input.select();
    });
  }

  // ---------- inline confirm modal (replaces native confirm()) ----------
  // Native confirm() is auto-dismissed in automated/embedded browsers, so
  // the action silently never happened (e.g. deleting a book). This shows
  // an in-page modal instead and resolves true only on the confirm button.
  function confirmModal(message, okLabel) {
    return new Promise((resolve) => {
      const old = document.getElementById('confirmModalOverlay');
      if (old) old.remove();
      const danger = okLabel === 'মুছুন' || okLabel === 'সরান';
      const ov = document.createElement('div');
      ov.id = 'confirmModalOverlay';
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(6,32,22,.55);z-index:400;display:flex;align-items:center;justify-content:center;padding:16px';
      ov.innerHTML = `
        <div style="background:#fdf8ec;color:#123528;border-radius:14px;max-width:440px;width:100%;padding:22px;box-shadow:0 18px 50px rgba(0,0,0,.35);border-top:5px solid ${danger ? '#b3261e' : '#c9a86a'}">
          <div style="font-weight:800;font-size:1.05rem;margin-bottom:8px">নিশ্চিত করুন</div>
          <div class="confirm-msg" style="font-size:.95rem;line-height:1.55;margin-bottom:16px;white-space:pre-line"></div>
          <div style="display:flex;gap:10px;justify-content:flex-end">
            <button type="button" class="confirm-cancel" style="padding:10px 18px;border-radius:9px;border:1.5px solid #00623e;background:transparent;color:#00623e;font-weight:700;cursor:pointer">বাতিল</button>
            <button type="button" class="confirm-ok" style="padding:10px 22px;border-radius:9px;border:none;background:${danger ? '#b3261e' : '#00623e'};color:#f5efdd;font-weight:800;cursor:pointer"></button>
          </div>
        </div>`;
      ov.querySelector('.confirm-msg').textContent = message || '';
      const ok = ov.querySelector('.confirm-ok');
      ok.textContent = okLabel || 'হ্যাঁ, নিশ্চিত';
      const done = (v) => { document.removeEventListener('keydown', onKey); ov.remove(); resolve(v); };
      const onKey = (e) => {
        if (e.key === 'Escape') done(false);
        if (e.key === 'Enter') { e.preventDefault(); done(true); }
      };
      document.addEventListener('keydown', onKey);
      ov.querySelector('.confirm-cancel').addEventListener('click', () => done(false));
      ok.addEventListener('click', () => done(true));
      ov.addEventListener('click', (e) => { if (e.target === ov) done(false); });
      document.body.appendChild(ov);
      ok.focus();
    });
  }

  // ---------- tabs ----------
  function showTab(name) {
    currentTab = name;
    window.admMenuSync(name, name === 'salary' ? salSubTab : null); // left menu (admin-menu.js)
    ['home', 'support', 'notice', 'exams', 'bank', 'users', 'import', 'results', 'sheet', 'books', 'orders', 'recordings', 'ratings', 'salary', 'invite', 'live', 'password'].forEach((t) => {
      document.getElementById('tab-' + t).hidden = t !== name;
    });
    if (name === 'home') window.loadHomeTab();
    if (name === 'support') window.loadSupportTab(); // admin-support.js
    if (name === 'notice') window.loadNoticeTab(); // admin-notice.js
    if (name === 'bank') loadBank();
    if (name === 'users') loadUsers();
    if (name === 'import') loadImport();
    if (name === 'results') loadResultsTab();
    if (name === 'sheet') loadSheetTab();
    if (name === 'books') loadBooksTab();
    if (name === 'orders') loadOrdersTab();
    if (name === 'recordings') loadRecordingsTab();
    if (name === 'ratings') loadRatingsTab();
    if (name === 'salary') loadSalaryTab();
    if (name === 'invite') window.loadInviteTab();
    if (name === 'live') loadLiveTab();
    if (name === 'password') loadPasswordTab();
  }
  document.getElementById('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b && b.dataset.sal) salSubTab = b.dataset.sal; // কোরআন / আলেম sub-menu
    if (b) showTab(b.dataset.tab);
  });


  // ---------- password tab ----------
  function loadPasswordTab() {
    const host = document.getElementById('tab-password');
    host.innerHTML = `<div class="card"><h3>${window.t('student.pwTitle')}</h3>
      <p class="muted">${window.t('student.pwNote')}</p>
      <form id="adminPwForm">
        <div class="field"><label>${window.t('student.pwCurrent')}</label><input type="password" name="current_password" required autocomplete="current-password"></div>
        <div class="field"><label>${window.t('student.pwNew')}</label><input type="password" name="new_password" required minlength="6" autocomplete="new-password"></div>
        <div class="field"><label>${window.t('student.pwConfirm')}</label><input type="password" name="confirm" required minlength="6" autocomplete="new-password"></div>
        <button class="btn btn-em" type="submit">${window.t('student.pwBtn')}</button>
      </form></div>
      <div class="card"><h3>📧 ইমেইল পরীক্ষা</h3>
      <p class="muted">ইমেইল পাঠানোর ব্যবস্থা ঠিকমতো কাজ করছে কি না দেখতে নিজের ইমেইলে একটি পরীক্ষামূলক ইমেইল পাঠান। Inbox-এ না পেলে Spam ফোল্ডারও দেখুন।</p>
      <form id="testMailForm">
        <div class="field"><label>যে ঠিকানায় পাঠাবেন</label><input type="email" name="to" required placeholder="name@gmail.com" autocomplete="email"></div>
        <button class="btn btn-em" type="submit">পরীক্ষামূলক ইমেইল পাঠান</button>
        <p class="muted" id="testMailMsg"></p>
      </form></div>`;
    document.getElementById('testMailForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const msg = document.getElementById('testMailMsg');
      const btn = ev.target.querySelector('button');
      const to = String(new FormData(ev.target).get('to') || '').trim();
      btn.disabled = true; msg.textContent = 'পাঠানো হচ্ছে…';
      try {
        await window.api('/api/admin/email/test', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ to }),
        });
        msg.textContent = `✅ ${to}-এ ইমেইল পাঠানো হয়েছে। কয়েক মিনিটের মধ্যে inbox (বা Spam) দেখুন।`;
      } catch (ex) { msg.textContent = '❌ ' + ex.message; }
      btn.disabled = false;
    });
    document.getElementById('adminPwForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const np = String(f.get('new_password') || '');
      if (np !== String(f.get('confirm') || '')) { window.toast(window.t('student.pwMismatch'), true); return; }
      try {
        await window.api('/api/student/password', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ current_password: f.get('current_password'), new_password: np }),
        });
        window.toast(window.t('student.pwChanged'));
        ev.target.reset();
      } catch (ex) { window.toast(ex.message, true); }
    });
  }

  // ---------- exams tab ----------
  function examFormHtml() {
    return `<div id="draftWrap"></div>
    <div class="card"><h3 data-i18n="admin.newExam">নতুন পরীক্ষা তৈরি করুন</h3>
    <form id="examForm">
      <div class="field"><label data-i18n="admin.examName">পরীক্ষার নাম</label>
        <input name="title" id="f_title" placeholder="যেমন: আত-তামরীনুল কিতাবী - বার্ষিক পরীক্ষা ২০২৬" required></div>
      <div class="grid2">
        <div class="field"><label data-i18n="admin.examType">পরীক্ষার ধরণ</label>
          <select name="type" id="examType">
            <option>মাসিক</option><option>প্রথম সাময়িক</option><option>দ্বিতীয় সাময়িক</option><option>বার্ষিক পরীক্ষা</option>
          </select></div>
        <div class="field"><label data-i18n="admin.examSubject">বিষয় (বই)</label>
          <select name="subject" id="examSubject">${subjectsForYear('১ম বর্ষ').map((s) => `<option>${s}</option>`).join('')}</select></div>
        <div class="field"><label>বর্ষ</label>
          <select name="year" id="examYear"><option>১ম বর্ষ</option><option>২য় বর্ষ</option><option>৩য় বর্ষ</option><option>৪র্থ বর্ষ</option><option>৫ম বর্ষ</option></select></div>
      </div>
      <div class="grid2">
        <div class="field"><label data-i18n="admin.start">শুরু (তারিখ ও সময়)</label><input type="datetime-local" name="start_at" required></div>
        <div class="field"><label data-i18n="admin.end">শেষ (তারিখ ও সময়)</label><input type="datetime-local" name="end_at" required></div>
      </div>
      <div class="grid2">
        <div class="field"><label data-i18n="admin.duration">সময় (মিনিট)</label><input type="number" name="duration_min" id="f_duration" value="60" min="10" max="240"></div>
        <div class="field"><label data-i18n="admin.reqLabel">উত্তর দিতে হবে — টিক / টাইপ / খাতা</label>
          <div class="row">
            <input type="number" name="req_mcq" id="f_req_mcq" value="8" min="0" style="width:70px">
            <input type="number" name="req_typed" id="f_req_typed" value="2" min="0" style="width:70px">
            <input type="number" name="req_khata" id="f_req_khata" value="1" min="0" style="width:70px">
          </div></div>
      </div>
      <div class="field"><label data-i18n="admin.marksLabel">প্রতি প্রশ্নের নম্বর — টিক / টাইপ / খাতা</label>
        <div class="row">
          <input type="number" name="marks_mcq" id="f_mcq" value="3" min="0" style="width:70px">
          <input type="number" name="marks_typed" id="f_typed" value="6" min="0" style="width:70px">
          <input type="number" name="marks_khata" id="f_khata" value="14" min="0" style="width:70px">
          <span class="muted">মাসিক: ৩/৬/১৪ (=৫০) · সাময়িক: ৪/৫/১০ (=১০০)</span>
        </div></div>
      <button class="btn btn-em" type="submit" data-i18n="admin.createExam">পরীক্ষা তৈরি করুন</button>
      <p class="muted">পরীক্ষা তৈরি করার পর প্রশ্ন বসানোর ফর্ম আপনা-আপনি খুলে যাবে — হাতে লিখে বা Excel দিয়ে প্রশ্ন বসান।</p>
    </form></div>
    <div id="examList"></div>
    <div id="examDetail"></div>
    <div class="card"><h3 data-i18n="admin.purgePhotos">খাতার ছবি — পুরোনো ছবি মোছা</h3>
      <p class="muted">খাতার ছবি ১ মাস পর আপনা-আপনি মুছে যায়। ১ মাসের বেশি পুরোনো ছবি এখনই মুছতে নিচের বোতাম চাপুন — নম্বর, মন্তব্য আর ফলাফল মোছা হবে না, শুধু ছবি মুছবে।</p>
      <button class="btn btn-ghost" id="purgeBtn" data-i18n="admin.purgePhotosBtn">পুরোনো খাতার ছবি মুছুন (১ মাসের বেশি পুরোনো)</button>
      <span class="muted" id="purgeMsg"></span>
    </div>
    <div class="card"><h3 data-i18n="admin.purgeData">পরীক্ষার তথ্য — ১ বছরের পুরোনো তথ্য মোছা</h3>
      <p class="muted">পরীক্ষার তথ্য ১ বছর পর আপনা-আপনি মুছে যায় — রেজাল্ট Edufy-তে থাকে। ১ বছরের বেশি পুরোনো পরীক্ষা, তার প্রশ্ন, জমা দেওয়া উত্তর আর খাতার ছবি এখনই মুছতে নিচের বোতাম চাপুন — ছাত্র-শিক্ষকের অ্যাকাউন্ট মোছা হবে না।</p>
      <button class="btn btn-ghost" id="purgeDataBtn" data-i18n="admin.purgeDataBtn">১ বছরের পুরোনো পরীক্ষার তথ্য মুছুন</button>
      <span class="muted" id="purgeDataMsg"></span>
    </div>`;
  }

  function applyDefaults() {
    const t = document.getElementById('examType').value;
    const d = DEFAULTS[t];
    if (!d) return;
    document.getElementById('f_duration').value = d.duration_min;
    document.getElementById('f_req_mcq').value = d.req_mcq;
    document.getElementById('f_req_typed').value = d.req_typed;
    document.getElementById('f_req_khata').value = d.req_khata;
    document.getElementById('f_mcq').value = d.marks_mcq;
    document.getElementById('f_typed').value = d.marks_typed;
    document.getElementById('f_khata').value = d.marks_khata;
  }

  // Exam title format (Nazrin 2026-12-06): term exams "<subject> - <type> <year>"
  // (e.g. "আত-তামরীনুল কিতাবী - বার্ষিক পরীক্ষা ২০২৬"), monthly exams
  // "<subject> <month> <year>" (e.g. "এসো আরবী শিখি (১ম খণ্ড) ডিসেম্বর ২০২৬").
  // The title is only SUGGESTED — typing in the title box stops the
  // auto-suggest for that exam, and the office can always edit it.
  let titleAuto = true;
  function suggestTitle() {
    if (!titleAuto) return;
    const titleEl = document.getElementById('f_title');
    const subjEl = document.getElementById('examSubject');
    const typeEl = document.getElementById('examType');
    const startEl = document.querySelector('#examForm [name="start_at"]');
    if (!titleEl || !subjEl || !typeEl || !startEl || !startEl.value) return;
    const d = new Date(startEl.value);
    if (!Number.isFinite(d.getTime())) return;
    const year = bn(d.getFullYear());
    const type = typeEl.value;
    titleEl.value = type === 'মাসিক'
      ? `${subjEl.value} ${MONTH_BN[d.getMonth()]} ${year}`
      : `${subjEl.value} - ${type} ${year}`;
  }

  async function loadExams() {
    const el = document.getElementById('examList');
    const d = await window.api('/api/admin/exams');
    el.innerHTML = d.exams.length ? `<div class="tbl-wrap"><table class="tbl card"><thead><tr>
      <th>পরীক্ষা</th><th>ধরণ</th><th>বিষয়</th><th>সময়</th><th>প্রশ্ন</th><th>সিলেবাস</th><th>জমা</th><th>ফলাফল</th><th></th>
    </tr></thead><tbody>` + d.exams.map((e) => `<tr>
      <td><b>${esc(e.title)}</b>${e.status === 'draft' ? (String(e.start_at||'').startsWith('2099') ? ' <span class="badge badge-soon">' + window.t('admin.draftBadge') + '</span>' : ' <span class="badge badge-closed">🙈 লুকানো — শিক্ষার্থীরা দেখে না</span>') : ''}${e.marks_locked ? ' <span class="badge badge-closed">🔒 লক</span>' : ''}</td><td>${esc(e.type)}</td><td>${esc(e.subject)}</td>
      <td>${e.status === 'draft' && String(e.start_at||'').startsWith('2099') ? '<span class="muted">' + window.t('admin.draftTimeNotSet') + '</span>' : fmtDT(e.start_at) + '<br><span class="muted">— ' + fmtDT(e.end_at) + '</span>'}</td>
      <td>টিক ${bn(e.n_mcq)} · টাইপ ${bn(e.n_typed)} · খাতা ${bn(e.n_khata)}</td>
      <td>${parseSyllabus(e.syllabus) ? '<span class="badge badge-done">আছে ✓</span>' : '<span class="badge badge-closed">নেই</span>'}</td>
      <td>${bn(e.n_submitted)} / ${bn(e.n_attempts)}</td>
      <td>${e.published ? '<span class="badge badge-open">' + window.t('teacher.published') + '</span>' : (e.publish_at ? '<span class="badge badge-soon">প্রকাশ হবে: ' + fmtDT(e.publish_at) + '</span>' : '<span class="badge badge-closed">' + window.t('teacher.unpublished') + '</span>')}</td>
      <td style="white-space:normal;min-width:210px">${e.status === 'draft' && String(e.start_at||'').startsWith('2099') ? `<button class="btn btn-em btn-sm" data-draft-detail="${e.id}">${window.t('admin.draftReview')}</button>` : `<button class="btn btn-em btn-sm" data-questions="${e.id}">প্রশ্ন যোগ করুন</button> <button class="btn btn-ghost btn-sm" data-detail="${e.id}">${window.t('admin.view')}</button>
        <br>${e.status === 'draft' ? `<button class="btn btn-em btn-sm" data-show-exam="${e.id}">👁 শিক্ষার্থীদের দেখান</button>` : `<button class="btn btn-ghost btn-sm" data-hide-exam="${e.id}">🙈 শিক্ষার্থীদের কাছ থেকে লুকান</button>`}
        <br>${e.published ? `<button class="btn btn-ghost btn-sm" data-unpub-res="${e.id}">ফলাফল প্রকাশ বন্ধ</button>` : `<button class="btn btn-ghost btn-sm" data-pub-res="${e.id}">ফলাফল প্রকাশ করুন</button>`}
        <button class="btn btn-ghost btn-sm" data-lock-exam="${e.id}">${e.marks_locked ? '🔓 লক খুলুন' : '🔒 নম্বর লক'}</button>`}
        <br><button class="btn btn-ghost btn-sm" style="color:#8c1d1d" data-del-exam="${e.id}" data-attempts="${e.n_attempts}" data-title="${esc(e.title)}">🗑 পরীক্ষা মুছুন</button></td>
    </tr>`).join('') + '</tbody></table></div>' : '<p class="empty">এখনো কোনো পরীক্ষা তৈরি হয়নি।</p>';
    el.querySelectorAll('[data-detail]').forEach((b) => b.addEventListener('click', () => openExamDetail(b.dataset.detail)));
    el.querySelectorAll('[data-draft-detail]').forEach((b) => b.addEventListener('click', () => openDraftReview(b.dataset.draftDetail)));
    el.querySelectorAll('[data-questions]').forEach((b) => b.addEventListener('click', () => openExamDetail(b.dataset.questions, true)));
    // Full office control from the list itself: show/hide an exam from
    // students at any time, publish/unpublish results, lock marks, and
    // delete any exam (a taken exam asks twice, then force-deletes).
    const ctl = async (fn, msg) => { try { await fn(); window.toast(msg); loadExams(); } catch (ex) { window.toast(ex.message, true); } };
    el.querySelectorAll('[data-hide-exam]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmModal('এই পরীক্ষা শিক্ষার্থীদের প্যানেল থেকে লুকানো হবে — পরীক্ষা ও ফলাফল কিছুই তারা দেখতে পাবে না। তথ্য মুছবে না, পরে আবার দেখানো যাবে। নিশ্চিত তো?', 'হ্যাঁ, লুকান'))) return;
      ctl(() => window.api(`/api/admin/exams/${b.dataset.hideExam}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'draft' }) }), 'পরীক্ষা লুকানো হয়েছে — শিক্ষার্থীরা আর দেখতে পাবে না।');
    }));
    el.querySelectorAll('[data-show-exam]').forEach((b) => b.addEventListener('click', () =>
      ctl(() => window.api(`/api/admin/exams/${b.dataset.showExam}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'published' }) }), 'পরীক্ষা আবার শিক্ষার্থীদের প্যানেলে দেখা যাবে।')));
    el.querySelectorAll('[data-pub-res]').forEach((b) => b.addEventListener('click', () =>
      ctl(() => window.api(`/api/admin/exams/${b.dataset.pubRes}/publish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ published: true }) }), 'ফলাফল প্রকাশ হয়েছে।')));
    el.querySelectorAll('[data-unpub-res]').forEach((b) => b.addEventListener('click', () =>
      ctl(() => window.api(`/api/admin/exams/${b.dataset.unpubRes}/publish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ published: false }) }), 'ফলাফল প্রকাশ বন্ধ হয়েছে।')));
    el.querySelectorAll('[data-lock-exam]').forEach((b) => b.addEventListener('click', () => {
      const e = d.exams.find((x) => String(x.id) === b.dataset.lockExam);
      ctl(() => window.api(`/api/admin/exams/${b.dataset.lockExam}/lock`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locked: !(e && e.marks_locked) }) }), e && e.marks_locked ? 'নম্বরের লক খোলা হয়েছে।' : 'নম্বর লক করা হয়েছে।');
    }));
    el.querySelectorAll('[data-del-exam]').forEach((b) => b.addEventListener('click', async () => {
      const n = Number(b.dataset.attempts || 0);
      if (!(await confirmModal(`“${b.dataset.title}” — এই পরীক্ষা ও এর প্রশ্ন মুছে যাবে। নিশ্চিত তো?`, 'মুছুন'))) return;
      if (n > 0 && !(await confirmModal(`সাবধান: এই পরীক্ষা ${n} জন শিক্ষার্থী দিয়েছেন। মুছলে তাঁদের খাতা, উত্তর ও নম্বর — সব চিরতরে মুছে যাবে, ফেরত আনা যাবে না। সত্যিই মুছবেন?`, 'মুছুন'))) return;
      ctl(() => window.api(`/api/admin/exams/${b.dataset.delExam}?force=1`, { method: 'DELETE' }), 'পরীক্ষা মোছা হয়েছে।');
    }));
  }

  // ---------- teacher drafts (question papers awaiting review) ----------
  async function loadDrafts() {
    const el = document.getElementById('draftWrap');
    if (!el) return;
    let d;
    try {
      d = await window.api('/api/admin/drafts');
    } catch (ex) {
      el.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      return;
    }
    if (!d.drafts.length) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = `<div class="card"><h3>${window.t('admin.draftTitle')}</h3>
      <p class="muted">${window.t('admin.draftNote')}</p>` + d.drafts.map((x) => `<div class="card"><div class="row between"><div>
        <h3>${esc(x.title)} <span class="badge badge-soon">${window.t('admin.draftBadge')}</span></h3>
        <p class="muted">${esc(x.subject)} · ${esc(x.type)} · ${esc(x.year)} · ${window.t('teacher.paperQuestionsWord')}: টিক ${bn(x.counts.mcq)} · টাইপ ${bn(x.counts.typed)} · খাতা ${bn(x.counts.khata)}</p>
        <p class="muted">${esc(x.teacher_name || '')} · ${fmtDT(x.created_at)}</p></div>
        <button class="btn btn-em btn-sm" data-draft-open="${x.id}">${window.t('admin.draftReview')}</button>
      </div></div>`).join('') + `</div>`;
    el.querySelectorAll('[data-draft-open]').forEach((b) => b.addEventListener('click', () => openDraftReview(b.dataset.draftOpen)));
  }

  async function openDraftReview(id) {
    const host = document.getElementById('examDetail');
    const d = await window.api(`/api/admin/exams/${id}`);
    const e = d.exam;
    const qs = d.questions || [];
    const byType = { mcq: [], typed: [], khata: [] };
    qs.forEach((q) => byType[q.type].push(q));
    const qRow = (q) => {
      let extra = '';
      if (q.type === 'mcq') {
        const o = JSON.parse(q.options_json || '{}');
        extra = `<br><span class="muted">ক) ${esc(o['ক'] || '')} · খ) ${esc(o['খ'] || '')} · গ) ${esc(o['গ'] || '')} · ঘ) ${esc(o['ঘ'] || '')} · সঠিক: ${esc(q.correct_answer)}</span>`;
      }
      return `<tr><td>${esc(q.question)}${extra}</td><td>${typeBn(q.type)}</td><td>${bn(q.marks)}</td></tr>`;
    };
    const isPlaceholder = (iso) => String(iso || '').startsWith('2099-01-01');
    host.innerHTML = `<div class="card">
      <div class="row between"><h3>${esc(e.title)} <span class="badge badge-soon">${window.t('admin.draftBadge')}</span></h3>
      <button class="btn btn-ghost btn-sm" id="closeDetail" data-i18n="admin.close">বন্ধ করুন</button></div>
      <p class="muted">${esc(e.type)} · ${esc(e.subject)} · ${esc(e.year)} · ${window.t('teacher.paperQuestionsWord')}: টিক ${bn(byType.mcq.length)} · টাইপ ${bn(byType.typed.length)} · খাতা ${bn(byType.khata.length)}</p>
      <p class="muted">${window.t('admin.draftReviewNote')}</p>
      <form id="draftPubForm">
        <div class="field"><label data-i18n="admin.examName">পরীক্ষার নাম</label><input name="title" id="draftTitle" value="${esc(e.title)}" required></div>
        <div class="grid2">
          <div class="field"><label>বর্ষ</label><select name="year" id="draftYear">${window.YEAR_NAMES.map((n) => `<option ${n === (e.year || '১ম বর্ষ') ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="field"><label data-i18n="admin.duration">সময় (মিনিট)</label><input type="number" name="duration_min" value="${e.duration_min}" min="10" max="240" style="width:110px"></div>
        </div>
        <div class="grid2">
          <div class="field"><label data-i18n="admin.start">শুরু (তারিখ ও সময়)</label><input type="datetime-local" name="start_at" id="draftStart" value="${isPlaceholder(e.start_at) ? '' : dtLocal(e.start_at)}" required></div>
          <div class="field"><label data-i18n="admin.end">শেষ (তারিখ ও সময়)</label><input type="datetime-local" name="end_at" id="draftEnd" value="${isPlaceholder(e.end_at) ? '' : dtLocal(e.end_at)}" required></div>
        </div>
        <div class="field"><label data-i18n="admin.marksLabel">প্রতি প্রশ্নের নম্বর — টিক / টাইপ / খাতা</label>
          <div class="row">
            <input type="number" name="marks_mcq" value="${e.marks_mcq}" min="0" style="width:70px">
            <input type="number" name="marks_typed" value="${e.marks_typed}" min="0" style="width:70px">
            <input type="number" name="marks_khata" value="${e.marks_khata}" min="0" style="width:70px">
            <span class="muted">${window.t('admin.draftMarksNote')}</span>
          </div></div>
        <div class="row">
          <button class="btn btn-em" type="submit">${window.t('admin.draftPublish')}</button>
          <button class="btn btn-ghost" type="button" id="draftDelete" style="color:#8c1d1d">${window.t('admin.draftDelete')}</button>
        </div>
        <p class="muted" id="draftMsg"></p>
      </form>
      <h2>প্রশ্ন (${bn(qs.length)}টি)</h2>
      ${qs.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${window.t('teacher.qLabel')}</th><th>${window.t('teacher.qType')}</th><th>${window.t('mark.marksLabel')}</th></tr></thead><tbody>
        ${byType.mcq.map(qRow).join('')}${byType.typed.map(qRow).join('')}${byType.khata.map(qRow).join('')}</tbody></table></div>` : '<p class="empty">এই খসড়ায় কোনো প্রশ্ন নেই।</p>'}
    </div>`;
    if (window.applyExamLang) window.applyExamLang();
    // Title suggestion, same format as the exam-create form: term exams
    // "<subject> - <type> <year>", monthly "<subject> <month> <year>".
    // Only while the office has not typed a title of their own.
    let draftTitleAuto = true;
    const titleEl = document.getElementById('draftTitle');
    titleEl.addEventListener('input', () => { draftTitleAuto = false; });
    document.getElementById('draftStart').addEventListener('change', () => {
      if (!draftTitleAuto) return;
      const v = document.getElementById('draftStart').value;
      if (!v) return;
      const dd = new Date(v);
      if (!Number.isFinite(dd.getTime())) return;
      const year = bn(dd.getFullYear());
      titleEl.value = e.type === 'মাসিক'
        ? `${e.subject} ${MONTH_BN[dd.getMonth()]} ${year}`
        : `${e.subject} - ${e.type} ${year}`;
    });
    document.getElementById('closeDetail').addEventListener('click', () => { host.innerHTML = ''; });
    document.getElementById('draftDelete').addEventListener('click', async () => {
      if (!(await confirmModal(window.t('admin.draftDeleteConfirm'), 'মুছুন'))) return;
      try {
        await window.api(`/api/admin/exams/${id}?force=1`, { method: 'DELETE' });
        window.toast(window.t('admin.draftDeleted'));
        host.innerHTML = '';
        loadDrafts(); loadExams();
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.getElementById('draftPubForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const start = toISO(f.get('start_at')), end = toISO(f.get('end_at'));
      const msg = document.getElementById('draftMsg');
      if (!start || !end || Date.parse(end) <= Date.parse(start)) { msg.textContent = window.t('admin.draftBadTime'); return; }
      if (!Number(f.get('duration_min')) || Number(f.get('duration_min')) <= 0) { msg.textContent = window.t('admin.draftBadDuration'); return; }
      try {
        await window.api(`/api/admin/exams/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
          title: f.get('title'), year: f.get('year'), start_at: start, end_at: end,
          duration_min: Number(f.get('duration_min')),
          marks_mcq: Number(f.get('marks_mcq')), marks_typed: Number(f.get('marks_typed')), marks_khata: Number(f.get('marks_khata')),
          status: 'published',
        }) });
        window.toast(window.t('admin.draftPublished'));
        host.innerHTML = '';
        loadDrafts(); loadExams();
      } catch (ex) { window.toast(ex.message, true); }
    });
  }

  async function openExamDetail(id, toQuestions) {
    detailExamId = id;
    importPreview = null;
    const host = document.getElementById('examDetail');
    const d = await window.api(`/api/admin/exams/${id}`);
    const e = d.exam;
    const qs = d.questions || [];
    const byType = { mcq: [], typed: [], khata: [] };
    qs.forEach((q) => byType[q.type].push(q));
    const qRow = (q) => {
      let extra = '';
      if (q.type === 'mcq') {
        const o = JSON.parse(q.options_json || '{}');
        extra = `<br><span class="muted">ক) ${esc(o['ক'] || '')} · খ) ${esc(o['খ'] || '')} · গ) ${esc(o['গ'] || '')} · ঘ) ${esc(o['ঘ'] || '')} · সঠিক: ${esc(q.correct_answer)}</span>`;
      }
      return `<tr><td>${esc(q.question)}${extra}</td><td>${typeBn(q.type)}</td><td>${bn(q.marks)}</td>
        <td><button class="btn btn-ghost btn-sm" data-del-q="${q.id}">${window.t('admin.delete')}</button></td></tr>`;
    };
    host.innerHTML = `<div class="card">
      <div class="row between"><h3>${esc(e.title)}</h3>
      <button class="btn btn-ghost btn-sm" id="closeDetail" data-i18n="admin.close">বন্ধ করুন</button></div>
      <p class="muted">${esc(e.type)} · ${esc(e.subject)} · ${fmtDT(e.start_at)} — ${fmtDT(e.end_at)} · ${bn(e.duration_min)} মিনিট</p>
      <p class="muted">নম্বর: টিক ${bn(e.marks_mcq)} · টাইপ ${bn(e.marks_typed)} · খাতা ${bn(e.marks_khata)} · উত্তর দিতে হবে: টিক ${bn(e.req_mcq)} · টাইপ ${bn(e.req_typed)} · খাতা ${bn(e.req_khata)}</p>
      <div class="row">
        <button class="btn btn-em btn-sm" id="pubNow">ফলাফল এখনই প্রকাশ করুন</button>
        <input type="datetime-local" id="pubAt" style="padding:8px;border:1.5px solid #ddd2b8;border-radius:8px;font:inherit">
        <button class="btn btn-ghost btn-sm" id="pubSched">এই সময়ে প্রকাশ করুন</button>
        <button class="btn btn-ghost btn-sm" id="pubHide">প্রকাশ বন্ধ করুন</button>
        <button class="btn btn-ghost btn-sm" id="delExam" style="color:#8c1d1d">পরীক্ষা মুছুন</button>
      </div>
      <p class="muted" id="pubMsg">${e.published ? 'ফলাফল প্রকাশিত।' : (e.publish_at ? 'প্রকাশের সময় ঠিক করা আছে: ' + fmtDT(e.publish_at) : 'ফলাফল এখনো প্রকাশ হয়নি।')}</p>
      <div class="row">
        <button class="btn btn-ghost btn-sm" id="lockBtn">${e.marks_locked ? '🔓 নম্বর পরিবর্তনের লক খুলুন' : '🔒 নম্বর পরিবর্তন বন্ধ করুন (লক)'}</button>
      </div>
      <p class="muted" id="lockMsg">${e.marks_locked ? '🔒 নম্বর লক করা আছে — হুজুররা খাতা দেখতে পারবেন, কিন্তু নম্বর বদলাতে পারবেন না। শুধু অফিস (অ্যাডমিন) বদলাতে পারবে।' : 'নম্বর এখনো খোলা আছে — হুজুররা নম্বর দিতে ও বদলাতে পারবেন। সব খাতা দেখা হয়ে গেলে আর ফলাফল প্রকাশের পর এখানে লক করুন।'}</p>
      <h2>পরীক্ষার তথ্য বদলান (রুটিন)</h2>
      <p class="muted">তারিখ, সময়, বিষয়, ধরণ বদলানো যাবে। পরীক্ষা শুরু হয়ে গেলে বিষয়/ধরণ আর বদলানো যাবে না — শুধু সময় বদলানো যাবে।</p>
      <form id="editForm">
        <div class="field"><label data-i18n="admin.examName">পরীক্ষার নাম</label><input name="title" value="${esc(e.title)}" required></div>
        <div class="grid2">
          <div class="field"><label data-i18n="admin.examType">পরীক্ষার ধরণ</label><select name="type">${['মাসিক', 'প্রথম সাময়িক', 'দ্বিতীয় সাময়িক', 'বার্ষিক পরীক্ষা'].map((t) => `<option ${t === e.type ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="field"><label data-i18n="admin.examSubject">বিষয় (বই)</label><select name="subject" id="editSubject">${subjectsForYear(e.year || '১ম বর্ষ').map((s) => `<option ${s === e.subject ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="field"><label>বর্ষ</label><select name="year" id="editYear">${window.YEAR_NAMES.map((n) => `<option ${n === (e.year || '১ম বর্ষ') ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        </div>
        <div class="grid2">
          <div class="field"><label data-i18n="admin.start">শুরু (তারিখ ও সময়)</label><input type="datetime-local" name="start_at" value="${dtLocal(e.start_at)}" required></div>
          <div class="field"><label data-i18n="admin.end">শেষ (তারিখ ও সময়)</label><input type="datetime-local" name="end_at" value="${dtLocal(e.end_at)}" required></div>
        </div>
        <div class="field"><label data-i18n="admin.duration">সময় (মিনিট)</label><input type="number" name="duration_min" value="${e.duration_min}" min="10" max="240" style="width:110px"></div>
        <button class="btn btn-em btn-sm" type="submit">তথ্য জমা দিন</button>
      </form>
      <h2>সিলেবাস</h2>
      ${parseSyllabus(e.syllabus) ? syllabusHtml(parseSyllabus(e.syllabus)) : '<p class="muted">সিলেবাস দেওয়া হয়নি — শিক্ষক তাঁর প্যানেল থেকে দিতে পারেন, বা অফিস এখানে দিতে পারে।</p>'}
      <form id="sylForm">
        <div class="grid2">
          <div class="field"><label data-i18n="teacher.sylFrom">অধ্যায় (থেকে)</label><input name="from_chapter" required value="${esc((parseSyllabus(e.syllabus) || {}).from_chapter || '')}" placeholder="যেমন: ১ম অধ্যায়"></div>
          <div class="field"><label data-i18n="teacher.sylTo">অধ্যায় (পর্যন্ত)</label><input name="to_chapter" required value="${esc((parseSyllabus(e.syllabus) || {}).to_chapter || '')}" placeholder="যেমন: ৩য় অধ্যায়"></div>
        </div>
        <div class="field"><label data-i18n="teacher.sylNames">অধ্যায়ের নাম (ঐচ্ছিক)</label><input name="chapter_names" value="${esc((parseSyllabus(e.syllabus) || {}).chapter_names || '')}" placeholder="যেমন: আলিফ-বা ও হারাকাত, তানবীন, জযম"></div>
        <div class="grid2">
          <div class="field"><label data-i18n="teacher.sylPagesFrom">পৃষ্ঠা (থেকে, ঐচ্ছিক)</label><input name="pages_from" type="number" min="1" value="${(parseSyllabus(e.syllabus) || {}).pages_from || ''}" placeholder="১"></div>
          <div class="field"><label data-i18n="teacher.sylPagesTo">পৃষ্ঠা (পর্যন্ত, ঐচ্ছিক)</label><input name="pages_to" type="number" min="1" value="${(parseSyllabus(e.syllabus) || {}).pages_to || ''}" placeholder="১০"></div>
        </div>
        <div class="field"><label data-i18n="teacher.sylAdvice">শিক্ষকের মতামত — কীভাবে পড়তে হবে (ঐচ্ছিক)</label><textarea name="advice" placeholder="যেমন: প্রতিদিন ১০ মিনিট করে পড়ুন।">${esc((parseSyllabus(e.syllabus) || {}).advice || '')}</textarea></div>
        <div class="row">
          <button class="btn btn-em btn-sm" type="submit" data-i18n="teacher.sylSubmit">সিলেবাস জমা দিন</button>
          ${parseSyllabus(e.syllabus) ? '<button class="btn btn-ghost btn-sm" type="button" id="sylClear" data-i18n="teacher.sylClear">সিলেবাস মুছুন</button>' : ''}
        </div>
      </form>
      <h2>প্রশ্ন (${bn(qs.length)}টি)</h2>
      ${qs.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${window.t('teacher.qLabel')}</th><th>${window.t('teacher.qType')}</th><th>${window.t('mark.marksLabel')}</th><th></th></tr></thead><tbody>
        ${byType.mcq.map(qRow).join('')}${byType.typed.map(qRow).join('')}${byType.khata.map(qRow).join('')}</tbody></table></div>` : '<p class="empty">এখনো কোনো প্রশ্ন বসানো হয়নি — নিচে Excel দিয়ে বসান, বা হাতে লিখুন।</p>'}
      <h2>Excel দিয়ে প্রশ্ন বসান</h2>
      <p class="muted">নমুনা ফাইল: <a href="/campus/assets/IOMBD_Exam_Question_Template.xlsx" download>Excel নমুনা ফাইল ডাউনলোড করুন</a> — ওই ফাইলে প্রশ্ন লিখে এখানে আপলোড করুন।</p>
      <div class="row"><input type="file" id="xlsxFile" accept=".xlsx">
      <button class="btn btn-em btn-sm" id="xlsxUpload">আপলোড ও যাচাই করুন</button></div>
      <div id="xlsxPreview"></div>
      <h2 id="manualQHead">হাতে প্রশ্ন লিখুন</h2>
      <form id="manualQ">
        <div class="field"><label>ধরণ</label><select id="mqType" name="type">
          <option value="mcq">টিক-মার্ক</option><option value="typed">টাইপ</option><option value="khata">খাতা (ছবি)</option>
        </select></div>
        <div class="field"><label>প্রশ্ন</label><textarea name="question" required placeholder="প্রশ্ন লিখুন…"></textarea></div>
        <div id="mqOpts">
          <div class="grid2">
            <div class="field"><label>অপশন ক</label><input name="ok"></div>
            <div class="field"><label>অপশন খ</label><input name="okh"></div>
            <div class="field"><label>অপশন গ</label><input name="og"></div>
            <div class="field"><label>অপশন ঘ</label><input name="ogh"></div>
          </div>
          <div class="field"><label>সঠিক উত্তর</label><select name="correct_answer">
            <option value="ক">ক</option><option value="খ">খ</option><option value="গ">গ</option><option value="ঘ">ঘ</option>
          </select></div>
        </div>
        <div class="field"><label>নম্বর</label><input type="number" name="marks" value="4" min="0" step="0.5" style="width:110px"></div>
        <button class="btn btn-em" type="submit">প্রশ্ন যোগ করুন</button>
      </form>
    </div>`;
    document.getElementById('closeDetail').addEventListener('click', () => { host.innerHTML = ''; detailExamId = null; });
    document.getElementById('pubNow').addEventListener('click', async () => {
      await window.api(`/api/admin/exams/${id}/publish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ published: true }) });
      window.toast('ফলাফল প্রকাশ হয়েছে।'); openExamDetail(id); loadExams();
    });
    document.getElementById('pubHide').addEventListener('click', async () => {
      await window.api(`/api/admin/exams/${id}/publish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ published: false }) });
      window.toast('ফলাফল প্রকাশ বন্ধ হয়েছে।'); openExamDetail(id); loadExams();
    });
    document.getElementById('pubSched').addEventListener('click', async () => {
      const v = document.getElementById('pubAt').value;
      if (!v) { window.toast('প্রকাশের সময় দিন।', true); return; }
      await window.api(`/api/admin/exams/${id}/publish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ publish_at: toISO(v) }) });
      window.toast('প্রকাশের সময় ঠিক হয়েছে।'); openExamDetail(id); loadExams();
    });
    document.getElementById('lockBtn').addEventListener('click', async () => {
      const locked = !e.marks_locked;
      await window.api(`/api/admin/exams/${id}/lock`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locked }) });
      window.toast(locked ? 'নম্বর লক করা হয়েছে — হুজুররা আর বদলাতে পারবেন না।' : 'নম্বরের লক খোলা হয়েছে।'); openExamDetail(id); loadExams();
    });
    document.getElementById('delExam').addEventListener('click', async () => {
      if (!(await confirmModal('এই পরীক্ষা, এর প্রশ্ন ও জমা দেওয়া খাতা — সব মুছে যাবে। নিশ্চিত তো?', 'মুছুন'))) return;
      try {
        await window.api(`/api/admin/exams/${id}?force=1`, { method: 'DELETE' });
        window.toast('পরীক্ষা মোছা হয়েছে।'); host.innerHTML = ''; loadExams();
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.getElementById('editForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const payload = {
        title: f.get('title'), type: f.get('type'), subject: f.get('subject'), year: f.get('year'),
        start_at: toISO(f.get('start_at')), end_at: toISO(f.get('end_at')),
        duration_min: Number(f.get('duration_min')),
      };
      try {
        const d = await window.api(`/api/admin/exams/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        window.toast(d.note || 'পরীক্ষার তথ্য বদলানো হয়েছে।'); openExamDetail(id); loadExams();
      } catch (ex) { window.toast(ex.message, true); }
    });
    // Subject dropdown follows the year in the edit form too.
    document.getElementById('editYear').addEventListener('change', () => {
      const y = document.getElementById('editYear');
      const s = document.getElementById('editSubject');
      if (!y || !s) return;
      const prev = s.value;
      const list = subjectsForYear(y.value);
      s.innerHTML = list.map((v) => `<option>${v}</option>`).join('');
      if (list.includes(prev)) s.value = prev;
    });
    document.getElementById('sylForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const syllabus = {
        from_chapter: f.get('from_chapter'),
        to_chapter: f.get('to_chapter'),
        chapter_names: f.get('chapter_names'),
        pages_from: f.get('pages_from') ? Number(f.get('pages_from')) : undefined,
        pages_to: f.get('pages_to') ? Number(f.get('pages_to')) : undefined,
        advice: f.get('advice'),
      };
      try {
        await window.api(`/api/admin/exams/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ syllabus }) });
        window.toast('সিলেবাস জমা হয়েছে।'); openExamDetail(id); loadExams();
      } catch (ex) { window.toast(ex.message, true); }
    });
    const sylClear = document.getElementById('sylClear');
    if (sylClear) sylClear.addEventListener('click', async () => {
      if (!(await confirmModal('এই পরীক্ষার সিলেবাস মুছবেন তো?', 'মুছুন'))) return;
      try {
        await window.api(`/api/admin/exams/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ syllabus: null }) });
        window.toast('সিলেবাস মোছা হয়েছে।'); openExamDetail(id); loadExams();
      } catch (ex) { window.toast(ex.message, true); }
    });
    host.querySelectorAll('[data-del-q]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmModal('এই প্রশ্ন মুছবেন তো?', 'মুছুন'))) return;
      await window.api(`/api/admin/questions/${b.dataset.delQ}`, { method: 'DELETE' });
      window.toast('প্রশ্ন মোছা হয়েছে।'); openExamDetail(id); loadExams();
    }));
    document.getElementById('mqType').addEventListener('change', (e) => {
      document.getElementById('mqOpts').style.display = e.target.value === 'mcq' ? '' : 'none';
    });
    document.getElementById('manualQ').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const type = f.get('type');
      const payload = { type, question: f.get('question'), marks: Number(f.get('marks')) };
      if (type === 'mcq') {
        payload.options = { 'ক': f.get('ok'), 'খ': f.get('okh'), 'গ': f.get('og'), 'ঘ': f.get('ogh') };
        payload.correct_answer = f.get('correct_answer');
      }
      try {
        await window.api(`/api/admin/exams/${id}/questions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        window.toast('প্রশ্ন যোগ হয়েছে।'); openExamDetail(id, true); loadExams();
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.getElementById('xlsxUpload').addEventListener('click', async () => {
      const file = document.getElementById('xlsxFile').files[0];
      if (!file) { window.toast(window.t('admin.chooseFile'), true); return; }
      const fd = new FormData();
      fd.append('file', file);
      try {
        const d = await window.apiRaw(`/api/admin/exams/${id}/import`, { method: 'POST', body: fd }).then((r) => r.json());
        importPreview = d.questions || [];
        const prev = document.getElementById('xlsxPreview');
        prev.innerHTML = `<div class="card" style="margin-top:12px">
          <h3>যাচাই শেষ — ${bn(importPreview.length)}টি প্রশ্ন পাওয়া গেছে</h3>
          ${d.errors && d.errors.length ? `<p style="color:#8c1d1d">${d.errors.map(esc).join('<br>')}</p>` : '<p class="muted">' + window.t('admin.noErrors') + '</p>'}
          ${importPreview.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>${window.t('teacher.qLabel')}</th><th>${window.t('teacher.qType')}</th><th>${window.t('mark.marksLabel')}</th></tr></thead><tbody>
            ${importPreview.map((q) => `<tr><td>${esc(q.question)}</td><td>${typeBn(q.type)}</td><td>${bn(q.marks)}</td></tr>`).join('')}</tbody></table></div>
          <button class="btn btn-em" id="xlsxConfirm" style="margin-top:12px">নিশ্চিত করুন — ${bn(importPreview.length)}টি প্রশ্ন বসান</button>` : ''}
        </div>`;
        const c = document.getElementById('xlsxConfirm');
        if (c) c.addEventListener('click', async () => {
          const r = await window.api(`/api/admin/exams/${id}/import-confirm`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ questions: importPreview }) });
          window.toast(`${bn(r.inserted)}টি প্রশ্ন বসানো হয়েছে${r.skipped ? `, ${bn(r.skipped)}টি বাদ গেছে (আগে থেকেই ছিল)` : ''}।`);
          openExamDetail(id); loadExams();
        });
      } catch (ex) { window.toast(ex.message, true); }
    });
    if (window.applyExamLang) window.applyExamLang();
    if (toQuestions) {
      const qf = document.getElementById('manualQHead');
      if (qf) qf.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else host.scrollIntoView({ behavior: 'smooth' });
    } else {
      host.scrollIntoView({ behavior: 'smooth' });
    }
  }

  // ---------- bank tab ----------
  async function loadBank() {
    const host = document.getElementById('tab-bank');
    const subj = document.getElementById('bankSubject') ? document.getElementById('bankSubject').value : '';
    const type = document.getElementById('bankType') ? document.getElementById('bankType').value : '';
    const year = document.getElementById('bankYear') ? document.getElementById('bankYear').value : '';
    // A subject chosen for another year means "all subjects of this year".
    const effSubj = (!year || !subj || subjectsForYear(year).includes(subj)) ? subj : '';
    const q = new URLSearchParams();
    if (effSubj) q.set('subject', effSubj);
    if (type) q.set('type', type);
    const d = await window.api('/api/admin/bank?' + q.toString());
    const exams = await window.api('/api/admin/exams');
    // Bank questions carry no year; a question belongs to a year when its
    // subject is taught in that year.
    let questions = d.questions;
    if (year) {
      const ys = subjectsForYear(year);
      questions = questions.filter((x) => ys.includes(x.subject));
    }
    const yearExams = year ? exams.exams.filter((e) => e.year === year) : exams.exams;
    const examOpts = yearExams.map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join('');
    const subjOpts = (year ? subjectsForYear(year) : SUBJECTS).map((s) => `<option ${s === effSubj ? 'selected' : ''}>${s}</option>`).join('');
    host.innerHTML = `<div class="card"><h3>${window.t('admin.bankTitle')} (${bn(questions.length)}টি প্রশ্ন)</h3>
      <p class="muted">একবার আপলোড করা প্রশ্ন এখানে জমা থাকে — পরের পরীক্ষায় আবার ব্যবহার করতে পারবেন।</p>
      <div class="row">
        <select id="bankYear"><option value="">সব শ্রেণী</option>${window.YEAR_NAMES.map((n) => `<option ${n === year ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <select id="bankSubject"><option value="">সব বিষয়</option>${subjOpts}</select>
        <select id="bankType"><option value="">সব ধরণ</option>
          <option value="mcq" ${type === 'mcq' ? 'selected' : ''}>টিক-মার্ক</option>
          <option value="typed" ${type === 'typed' ? 'selected' : ''}>টাইপ</option>
          <option value="khata" ${type === 'khata' ? 'selected' : ''}>খাতা (ছবি)</option></select>
        <button class="btn btn-ghost btn-sm" id="bankFilter">দেখুন</button>
      </div></div>
      ${questions.length ? `<div class="tbl-wrap"><table class="tbl card"><thead><tr><th>${window.t('teacher.qLabel')}</th><th>বিষয়</th><th>${window.t('teacher.qType')}</th><th>${window.t('mark.marksLabel')}</th><th>পরীক্ষায় বসান</th><th></th></tr></thead><tbody>
        ${questions.map((x) => `<tr><td>${esc(x.question)}</td><td>${esc(x.subject)}</td><td>${typeBn(x.type)}</td><td>${bn(x.marks)}</td>
        <td><div class="row"><select data-copy-exam="${x.id}">${examOpts}</select>
        <button class="btn btn-em btn-sm" data-copy="${x.id}">বসান</button></div></td>
        <td><button class="btn btn-ghost btn-sm" data-unbank="${x.id}">সরান</button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">ব্যাংকে এখনো কোনো প্রশ্ন নেই।</p>'}`;
    document.getElementById('bankFilter').addEventListener('click', loadBank);
    document.getElementById('bankYear').addEventListener('change', loadBank);
    host.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      const sel = host.querySelector(`select[data-copy-exam="${b.dataset.copy}"]`);
      try {
        await window.api(`/api/admin/bank/${b.dataset.copy}/copy`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ examId: sel.value }) });
        window.toast('প্রশ্ন পরীক্ষায় বসানো হয়েছে।');
      } catch (ex) { window.toast(ex.message, true); }
    }));
    host.querySelectorAll('[data-unbank]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmModal('ব্যাংক থেকে এই প্রশ্ন সরাবেন তো?', 'সরান'))) return;
      await window.api(`/api/admin/bank?qid=${b.dataset.unbank}`, { method: 'DELETE' });
      window.toast('সরানো হয়েছে।'); loadBank();
    }));
  }

  // ---------- users tab ----------
  // The subjects editor offers the DISTINCT subjects of all exams (so the
  // office ticks the ones a teacher teaches) plus a custom-subject input
  // for a subject with no exam yet. A teacher's own saved subjects are
  // always offered too, even when no exam has that subject any more.
  async function loadUsers() {
    const host = document.getElementById('tab-users');
    const [d, ex] = await Promise.all([window.api('/api/admin/users'), window.api('/api/admin/exams')]);
    const examSubjects = [...new Set((ex.exams || []).map((e) => e.subject).filter(Boolean))];
    const subjCheckboxes = (subjects, checked) => subjects.map((s) => `<label style="white-space:nowrap"><input type="checkbox" name="subjects" value="${esc(s)}" ${checked.includes(s) ? 'checked' : ''}> ${esc(s)}</label>`).join(' ');
    host.innerHTML = `<div class="card"><h3 data-i18n="admin.usersTitle">নতুন ব্যবহারকারী বানান</h3>
      <form id="userForm">
        <div class="grid2">
          <div class="field"><label>আইডি (লগইনের জন্য)</label><input name="id" required placeholder="ছাত্র: S101 · শিক্ষক: T101"></div>
          <div class="field"><label>নাম</label><input name="name" required></div>
        </div>
        <div class="grid2">
          <div class="field"><label>ভূমিকা</label><select name="role" id="uRole">
            <option value="student">শিক্ষার্থী</option><option value="teacher">শিক্ষক</option><option value="admin">অ্যাডমিন (অফিস)</option>
          </select></div>
          <div class="field"><label>পাসওয়ার্ড — শিক্ষার্থীর জন্য খালি রাখা যায় (সে প্রথম লগইনে নিজে তৈরি করবে); শিক্ষক/অ্যাডমিনের জন্য আবশ্যক, কমপক্ষে ৬ অক্ষর</label><input name="password" minlength="6"></div>
        </div>
        <div class="grid2">
          <div class="field" id="uYearWrap"><label>বর্ষ</label><select name="year"><option>১ম বর্ষ</option><option>২য় বর্ষ</option><option>৩য় বর্ষ</option><option>৪র্থ বর্ষ</option><option>৫ম বর্ষ</option><option>কোরআন ক্লাস</option></select></div>
          <div class="field" id="uSubjectWrap" hidden><label data-i18n="admin.teacherSubjects">বিষয়সমূহ</label>
            <span id="uSubjBox">${subjCheckboxes([...new Set([...examSubjects, 'কোরআন ক্লাস'])], [])}</span>
            <p class="muted">কোরআন ক্লাসের শিক্ষক হলে শুধু “কোরআন ক্লাস” টিক দিন — তিনি লগইন করলে শুধু নিজের কোরআন ক্লাস (শিক্ষার্থী, রুটিন, বই) আর বেতন দেখবেন।</p>
            ${examSubjects.length ? '' : `<p class="muted" data-i18n="admin.noExamSubjects">এখনো কোনো পরীক্ষা তৈরি হয়নি — নিচে নতুন বিষয় লিখে যোগ করুন।</p>`}
            <span class="row"><input id="uSubjCustom" data-i18n-ph="admin.subjectAddPh" placeholder="নতুন বিষয় লিখুন…"> <button type="button" class="btn btn-ghost btn-sm" id="uSubjAdd" data-i18n="admin.subjectAdd">যোগ করুন</button></span></div>
        </div>
        <div class="field" id="uRateWrap" hidden><label data-i18n="admin.rateLabel">প্রতি ক্লাস বেতন (টাকা)</label><input name="per_class_rate" type="number" min="0" step="1" value="200"></div>
        <div class="field" id="uEmailWrap"><label>ইমেইল (ঐচ্ছিক — নোটিশ ও লগইন তথ্য পাঠাতে)</label><input name="email" type="email" placeholder="name@example.com"></div>
        <button class="btn btn-em" type="submit">ব্যবহারকারী বানান</button>
      </form></div>
      <div class="card" id="bulkCard"><h3>একসাথে অনেককে বাছাই করে কাজ করুন</h3>
        <p class="muted">টেবিলের বাম পাশের ঘরে টিক দিয়ে, অথবা নিচের বোতাম দিয়ে শিক্ষার্থী/শিক্ষক বাছাই করুন — তারপর Active, Inactive, মুছুন, অথবা ইমেইলে লগইন তথ্য বা নোটিশ পাঠান। অ্যাডমিন অ্যাকাউন্ট কখনো বাছাই হয় না।</p>
        <div class="row" style="flex-wrap:wrap;gap:.4rem">
          <button type="button" class="btn btn-ghost btn-sm" data-pick="students">সব শিক্ষার্থী বাছুন</button>
          <button type="button" class="btn btn-ghost btn-sm" data-pick="teachers">সব শিক্ষক বাছুন</button>
          <button type="button" class="btn btn-ghost btn-sm" data-pick="none">বাছাই বাতিল</button>
        </div>
        <div class="field" style="margin-top:.7rem">
          <label for="uFilterText"><b>🔍 খুঁজুন</b> — নাম, ID, বর্ষ, বিষয়, ইমেইল, শিক্ষার্থী/শিক্ষক, Active/Inactive — যেকোনো কিছু লিখুন</label>
          <input id="uFilterText" type="search" placeholder="যেমন: ২৭০০ · করিম · ২য় বর্ষ · কাফিয়া · inactive" style="width:100%" autocomplete="off">
          <p class="muted" style="margin:.2rem 0 0">কয়েকটা শব্দ লিখলে সবগুলো মিলে এমনদের দেখাবে (যেমন: <b>২য় বর্ষ inactive</b>)। বাংলা বা ইংরেজি সংখ্যা — দুটোই চলে।</p>
        </div>
        <div class="row" style="flex-wrap:wrap;gap:.4rem;margin-top:.4rem;align-items:center">
          <select id="uFilterRole" aria-label="ভূমিকা"><option value="">সবাই</option><option value="student">শুধু শিক্ষার্থী</option><option value="teacher">শুধু শিক্ষক</option><option value="admin">শুধু অ্যাডমিন</option></select>
          <select id="uFilterYear" aria-label="বর্ষ"><option value="">সব বর্ষ</option>${[1, 2, 3, 4, 5].map((y) => `<option value="${y}">${window.yearName ? window.yearName(y) : y}</option>`).join('')}<option value="quran">কোরআন ক্লাস</option></select>
          <select id="uFilterActive" aria-label="অবস্থা"><option value="">Active ও Inactive</option><option value="1">শুধু Active</option><option value="0">শুধু Inactive</option></select>
          <button type="button" class="btn btn-ghost btn-sm" id="uFilterClear">খোঁজা মুছুন</button>
        </div>
        <p id="uShownCount" class="muted" style="margin:.4rem 0 0"></p>
        <div class="row" style="flex-wrap:wrap;gap:.4rem;margin-top:.3rem">
          <button type="button" class="btn btn-ghost btn-sm" data-pick="shown-add">➕ দেখানো সবাইকে বাছাইয়ে যোগ করুন</button>
          <button type="button" class="btn btn-ghost btn-sm" data-pick="shown-remove">➖ দেখানো সবাইকে বাছাই থেকে বাদ দিন</button>
        </div>
        <p id="bulkCount" style="margin:.6rem 0 .3rem;font-weight:600">কেউ বাছাই হয়নি।</p>
        <div class="row" style="flex-wrap:wrap;gap:.4rem">
          <button type="button" class="btn btn-em btn-sm" data-bulk="activate" disabled>✅ বাছাইকৃতদের Active করুন</button>
          <button type="button" class="btn btn-ghost btn-sm" data-bulk="deactivate" disabled>⛔ বাছাইকৃতদের Inactive করুন</button>
          <button type="button" class="btn btn-ghost btn-sm" data-bulk="delete" disabled style="color:#8c1d1d">🗑 বাছাইকৃতদের মুছুন</button>
        </div>
        <div class="row" style="flex-wrap:wrap;gap:.4rem;margin-top:.4rem">
          <button type="button" class="btn btn-ghost btn-sm" data-mail="login" disabled>📧 বাছাইকৃতদের লগইন তথ্য ইমেইলে পাঠান</button>
          <button type="button" class="btn btn-ghost btn-sm" data-mail="notice" disabled>📢 বাছাইকৃতদের নোটিশ ইমেইলে পাঠান</button>
          <button type="button" class="btn btn-ghost btn-sm" id="mailLogBtn">📜 পাঠানো ইমেইলের তালিকা</button>
        </div>
        <div id="mailPanel" hidden style="margin-top:.7rem;padding:.8rem;border:2px solid #1d6b3a;border-radius:10px;background:rgba(29,107,58,.05)"></div>
        <div id="mailLog" hidden style="margin-top:.7rem"></div>
        <div id="bulkConfirm" hidden style="margin-top:.7rem;padding:.8rem;border:2px solid #8c1d1d;border-radius:10px;background:rgba(140,29,29,.06)"></div>
      </div>
      <div class="tbl-wrap"><table class="tbl card users-tbl"><thead><tr><th><input type="checkbox" id="uPickVisible" title="এখন দেখানো সবাইকে বাছুন" aria-label="এখন দেখানো সবাইকে বাছুন"></th><th>আইডি</th><th>নাম</th><th>ভূমিকা</th><th>অবস্থা</th><th>বর্ষ / বিষয়</th><th data-i18n="admin.teacherSubjects">বিষয়সমূহ</th><th data-i18n="admin.teachYearsLabel">পড়ানোর বর্ষ</th><th data-i18n="admin.rateCol">বেতন/ক্লাস</th><th data-i18n="admin.emailLabel">ইমেইল</th><th>পাসওয়ার্ড</th><th></th></tr></thead><tbody>
      ${d.users.map((u) => `<tr data-urow="${esc(u.id)}" data-role="${esc(u.role)}" data-active="${u.active === false ? '0' : '1'}"${u.active === false ? ' style="opacity:.6"' : ''}>
        <td>${u.role === 'admin' ? '' : `<input type="checkbox" data-pick-user="${esc(u.id)}" aria-label="${esc(u.id)} বাছুন">`}</td>
        <td><b>${esc(u.id)}</b></td><td><span data-name-cell><span data-name-text title="নামে চাপ দিলে পুরো সারিটা রঙিন হবে" style="cursor:pointer">${esc(u.name)}</span> <button type="button" class="btn btn-ghost btn-sm" data-edit-name="${esc(u.id)}" style="padding:.1rem .45rem" title="নাম ঠিক করুন" aria-label="${esc(u.id)} — নাম ঠিক করুন">✏️</button></span>${u.role === 'teacher' ? `<br><a class="btn btn-ghost btn-sm" data-view-teacher href="/campus/teacher.html?view=${encodeURIComponent(u.id)}" target="_blank" rel="noopener" title="এই শিক্ষকের প্যানেল যেমন দেখায় — শুধু দেখার জন্য" style="white-space:nowrap">👁️ প্যানেল দেখুন</a>` : ''}</td>
        <td>${u.role === 'admin' ? 'অ্যাডমিন' : u.role === 'teacher' ? 'শিক্ষক' : 'শিক্ষার্থী'}</td>
        <td>${u.role === 'admin' ? '<span class="badge badge-done">সবসময় Active</span>'
          : `<button type="button" class="btn btn-sm ${u.active === false ? 'btn-ghost' : 'btn-em'}" data-toggle-active="${esc(u.id)}" data-now="${u.active === false ? '0' : '1'}" title="${u.active === false ? 'চাপলে Active হবে — লগইন করতে পারবে' : 'চাপলে Inactive হবে — লগইন করতে পারবে না'}" style="white-space:nowrap">${u.active === false ? '⛔ Inactive' : '✅ Active'}</button>`}</td>
        <td>${u.role === 'student' ? `<select data-year-user="${esc(u.id)}">${['১ম বর্ষ','২য় বর্ষ','৩য় বর্ষ','৪র্থ বর্ষ','৫ম বর্ষ','কোরআন ক্লাস'].map((y) => `<option ${y === u.year ? 'selected' : ''}>${y}</option>`).join('')}</select>` : esc(u.year || u.subject || '—')}</td>
        <td>${u.role === 'teacher'
          ? `<span class="subjBox" data-subj-user="${esc(u.id)}">${[...new Set([...examSubjects, ...(u.subjects || [])])].map((s) => `<label style="white-space:nowrap"><input type="checkbox" data-subj="${esc(s)}" ${((u.subjects || []).includes(s)) ? 'checked' : ''}> ${esc(s)}</label>`).join(' ')}</span>
             <span class="row"><input data-subj-custom data-i18n-ph="admin.subjectAddPh" placeholder="নতুন বিষয় লিখুন…"> <button type="button" class="btn btn-ghost btn-sm" data-subj-add data-i18n="admin.subjectAdd">যোগ করুন</button></span>
             <span class="muted" data-subj-saved></span>`
          : '—'}</td>
        <td>${u.role === 'teacher'
          ? `<span class="tyBox" data-ty-user="${esc(u.id)}">${[1, 2, 3, 4, 5].map((y) => `<label style="white-space:nowrap"><input type="checkbox" data-ty-year="${y}" ${((u.teaching_years || []).includes(y)) ? 'checked' : ''}> ${window.yearName(y)}</label>`).join(' ')}</span> <span class="muted" data-ty-saved></span>`
          : '—'}</td>
        <td>${u.role === 'teacher'
          ? `<span class="row"><input type="number" min="0" step="1" value="${u.per_class_rate ?? 200}" data-rate-user="${esc(u.id)}" style="width:6.5em"> <span class="muted" data-rate-saved></span></span>`
          : '—'}</td>
        <td>${u.role !== 'admin'
          ? `<span class="row"><input type="email" value="${esc(u.email || '')}" data-email-user="${esc(u.id)}" placeholder="name@example.com" style="width:11em"> <span class="muted" data-email-saved></span></span>`
          : '—'}</td>
        <td>${u.has_password ? '<span class="badge badge-done">আছে ✓</span>' : '<span class="badge badge-closed">তৈরি হয়নি</span>'}</td>
        <td><button class="btn btn-ghost btn-sm" data-clear="${u.id}">পাসওয়ার্ড মুছুন</button>
        <button class="btn btn-ghost btn-sm" data-reset="${u.id}">অস্থায়ী পাসওয়ার্ড</button>
        <button class="btn btn-ghost btn-sm" data-del-user="${u.id}" style="color:#8c1d1d">${window.t('admin.delete')}</button></td></tr>`).join('')}
      </tbody></table></div>`;
    document.getElementById('uRole').addEventListener('change', (e) => {
      const r = e.target.value;
      document.getElementById('uYearWrap').hidden = r !== 'student';
      document.getElementById('uSubjectWrap').hidden = r !== 'teacher';
      document.getElementById('uRateWrap').hidden = r !== 'teacher';
      document.getElementById('uEmailWrap').hidden = r === 'admin';
    });
    // Custom subject for the create form: adds a ticked checkbox to the
    // picker (so it is sent with the form); duplicates just tick the box.
    document.getElementById('uSubjAdd').addEventListener('click', () => {
      const input = document.getElementById('uSubjCustom');
      const val = (input.value || '').trim();
      if (!val) return;
      const box = document.getElementById('uSubjBox');
      const existing = [...box.querySelectorAll('input[type="checkbox"]')].find((x) => x.value === val);
      if (existing) { existing.checked = true; }
      else {
        const label = document.createElement('label');
        label.style.whiteSpace = 'nowrap';
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.name = 'subjects'; cb.value = val; cb.checked = true;
        label.append(cb, document.createTextNode(' ' + val));
        box.append(' ', label);
      }
      input.value = '';
    });
    document.getElementById('userForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const payload = { id: f.get('id'), name: f.get('name'), role: f.get('role'), password: f.get('password') };
      if (payload.role === 'student') payload.year = f.get('year');
      if (payload.role === 'teacher') payload.subjects = f.getAll('subjects');
      if (payload.role === 'teacher') {
        const r = f.get('per_class_rate');
        if (r !== '' && r !== null && r !== undefined) payload.per_class_rate = Number(r);
      }
      if (payload.role !== 'admin') {
        const em = String(f.get('email') || '').trim();
        if (em) payload.email = em;
      }
      try {
        await window.api('/api/admin/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        window.toast('ব্যবহারকারী বানানো হয়েছে।'); loadUsers();
      } catch (ex) { window.toast(ex.message, true); }
    });
    // ✏️ Name editor (every role): the name turns into an input with
    // save / cancel. Only the name is sent; lists, results and routines
    // read it from the users table, so they show the new one.
    host.querySelectorAll('[data-edit-name]').forEach((b) => b.addEventListener('click', () => {
      const cell = b.closest('[data-name-cell]');
      const text = cell.querySelector('[data-name-text]');
      const u = d.users.find((x) => x.id === b.dataset.editName);
      if (!u || cell.querySelector('form')) return;
      const form = document.createElement('form');
      form.style.cssText = 'display:flex;flex-wrap:wrap;gap:.3rem;width:15em;max-width:58vw';
      form.innerHTML = `<input name="name" maxlength="100" required autocomplete="off" aria-label="নতুন নাম" style="flex:1 1 100%">
        <button type="submit" class="btn btn-em btn-sm">সেভ করুন</button>
        <button type="button" class="btn btn-ghost btn-sm" data-name-cancel>বাতিল</button>`;
      const input = form.elements.name;
      const close = () => { form.remove(); text.hidden = false; b.hidden = false; b.focus(); };
      input.value = u.name;
      text.hidden = true; b.hidden = true;
      cell.append(form);
      input.focus();
      form.querySelector('[data-name-cancel]').addEventListener('click', close);
      form.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = input.value.trim().replace(/\s+/g, ' ');
        if (!name) { window.toast('নাম খালি রাখা যাবে না।', true); input.focus(); return; }
        if (name === u.name) { close(); return; }
        const btn = form.querySelector('[type="submit"]');
        btn.disabled = true;
        try {
          await window.api(`/api/admin/users/${encodeURIComponent(u.id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
          u.name = name;
          text.textContent = name;
          haystack.set(u.id, userHay(u));
          close();
          window.toast('নাম ঠিক করা হয়েছে — ' + name);
        } catch (ex) { btn.disabled = false; window.toast(ex.message, true); }
      });
    }));
    // Student year editor: promote/move a student manually, saves at once.
    host.querySelectorAll('[data-year-user]').forEach((sel) => sel.addEventListener('change', async () => {
      try {
        await window.api(`/api/admin/users/${encodeURIComponent(sel.dataset.yearUser)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ year: sel.value }) });
        window.toast('বর্ষ বদলানো হয়েছে — শিক্ষার্থী এখন ' + sel.value + '।');
      } catch (ex) { window.toast(ex.message, true); loadUsers(); }
    }));
    // Teaching years (teachers only): checkboxes ১ম–৫ম save on change.
    // A ticked year means the teacher teaches that year, so they see that
    // year's live-class link; unticking removes it. The tiny "সেভ হয়েছে"
    // note confirms each save — no page reload, no toast spam.
    host.querySelectorAll('.tyBox input[type="checkbox"]').forEach((cb) => cb.addEventListener('change', async () => {
      const box = cb.closest('.tyBox');
      const uid = box.dataset.tyUser;
      const years = [...box.querySelectorAll('input[type="checkbox"]:checked')].map((x) => Number(x.dataset.tyYear));
      const saved = cb.closest('tr').querySelector('[data-ty-saved]');
      try {
        await window.api(`/api/admin/users/${encodeURIComponent(uid)}/teaching-years`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teaching_years: years }) });
        if (saved) {
          saved.textContent = window.t('admin.teachYearsSaved');
          setTimeout(() => { if (saved.isConnected) saved.textContent = ''; }, 2500);
        }
      } catch (ex) { window.toast(ex.message, true); }
    }));
    // Per-class rate (teachers only): a number input per row, saved on
    // change (PUT /api/admin/users/:id). This is THE way the teacher's
    // stored rate is set — the salary tab only uses the rate for one
    // payment and never changes the stored rate. The tiny "সেভ হয়েছে"
    // note confirms each save — no page reload, no toast spam.
    host.querySelectorAll('[data-rate-user]').forEach((input) => input.addEventListener('change', async () => {
      const uid = input.dataset.rateUser;
      const n = Number(input.value);
      const saved = input.closest('tr').querySelector('[data-rate-saved]');
      if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
        window.toast(window.t('admin.rateInvalid'), true);
        return;
      }
      try {
        await window.api(`/api/admin/users/${encodeURIComponent(uid)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ per_class_rate: n }) });
        if (saved) {
          saved.textContent = window.t('admin.salRateSaved');
          setTimeout(() => { if (saved.isConnected) saved.textContent = ''; }, 2500);
        }
      } catch (ex) { window.toast(ex.message, true); }
    }));
    // Email (teachers only): an input per row, saved on change
    // (PUT /api/admin/users/:id). The salary-payment email goes to this
    // address; clearing it means no email is sent. The tiny "সেভ হয়েছে"
    // note confirms each save — same pattern as the rate input.
    host.querySelectorAll('[data-email-user]').forEach((input) => input.addEventListener('change', async () => {
      const uid = input.dataset.emailUser;
      const val = (input.value || '').trim();
      const saved = input.closest('tr').querySelector('[data-email-saved]');
      if (val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        window.toast(window.t('admin.emailInvalid'), true);
        return;
      }
      try {
        await window.api(`/api/admin/users/${encodeURIComponent(uid)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: val }) });
        if (saved) {
          saved.textContent = window.t('admin.emailSaved');
          setTimeout(() => { if (saved.isConnected) saved.textContent = ''; }, 2500);
        }
      } catch (ex) { window.toast(ex.message, true); }
    }));
    // Subjects (teachers only): the same save-on-change pattern. A ticked
    // subject means the teacher teaches it, so that subject's scripts,
    // bank questions and syllabus all appear in their panel; unticking
    // removes it. The "যোগ করুন" button adds a custom subject (one with
    // no exam yet) as a ticked box and saves it at once.
    async function saveSubjects(box) {
      const uid = box.dataset.subjUser;
      const subjects = [...box.querySelectorAll('input[type="checkbox"]:checked')].map((x) => x.dataset.subj);
      const saved = box.closest('td').querySelector('[data-subj-saved]');
      try {
        await window.api(`/api/admin/users/${encodeURIComponent(uid)}/subjects`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subjects }) });
        if (saved) {
          saved.textContent = window.t('admin.subjectsSaved');
          setTimeout(() => { if (saved.isConnected) saved.textContent = ''; }, 2500);
        }
      } catch (ex) { window.toast(ex.message, true); }
    }
    host.querySelectorAll('.subjBox input[type="checkbox"]').forEach((cb) => cb.addEventListener('change', async () => {
      await saveSubjects(cb.closest('.subjBox'));
    }));
    host.querySelectorAll('[data-subj-add]').forEach((b) => b.addEventListener('click', async () => {
      const td = b.closest('td');
      const input = td.querySelector('[data-subj-custom]');
      const val = (input.value || '').trim();
      if (!val) return;
      const box = td.querySelector('.subjBox');
      const existing = [...box.querySelectorAll('input[type="checkbox"]')].find((x) => x.dataset.subj === val);
      if (existing) {
        existing.checked = true;
      } else {
        const label = document.createElement('label');
        label.style.whiteSpace = 'nowrap';
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.dataset.subj = val; cb.checked = true;
        label.append(cb, document.createTextNode(' ' + val));
        box.append(' ', label);
        cb.addEventListener('change', async () => { await saveSubjects(box); });
      }
      input.value = '';
      await saveSubjects(box);
    }));
    // Two-step inline confirm (no native confirm()): a native dialog is
    // auto-dismissed in automated/embedded browsers, so the button looked
    // dead and the user was never deleted. First click arms the button
    // (label + red fill); second click within 5 s clears the password.
    host.querySelectorAll('[data-clear]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.armed !== '1') {
        b.dataset.armed = '1';
        b.dataset.label = b.textContent;
        b.textContent = window.t('admin.clearPwConfirm');
        b.style.background = '#8c1d1d'; b.style.color = '#fff';
        setTimeout(() => {
          if (b.isConnected && b.dataset.armed === '1') {
            b.dataset.armed = '';
            b.textContent = b.dataset.label || 'পাসওয়ার্ড মুছুন';
            b.style.background = ''; b.style.color = '';
          }
        }, 5000);
        return;
      }
      try {
        await window.api(`/api/admin/users/${b.dataset.clear}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clear_password: true }) });
        window.toast('পাসওয়ার্ড মোছা হয়েছে — ব্যবহারকারী পরের লগইনে নতুন পাসওয়ার্ড তৈরি করবে।');
        loadUsers();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    host.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', async () => {
      const pw = await askModal({
        title: 'অস্থায়ী পাসওয়ার্ড দিন',
        hint: 'কমপক্ষে ৬ অক্ষর। ব্যবহারকারীকে জানিয়ে দিন — সে পরে নিজে বদলাতে পারবে।',
        placeholder: 'পাসওয়ার্ড লিখুন',
        validate: (v) => (v && v.length >= 6 ? null : 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে।'),
      });
      if (!pw) return;
      try {
        await window.api(`/api/admin/users/${b.dataset.reset}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) });
        window.toast('অস্থায়ী পাসওয়ার্ড দেওয়া হয়েছে।');
      } catch (ex) { window.toast(ex.message, true); }
    }));
    // Two-step inline confirm (no native confirm()): a native dialog is
    // auto-dismissed in automated/embedded browsers, so the button looked
    // dead — the live test clicked "মুছুন" four times and nothing happened.
    // First click arms the button (label + red fill); second click within
    // 5 s deletes the user (and their sessions, server-side).
    host.querySelectorAll('[data-del-user]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.armed !== '1') {
        b.dataset.armed = '1';
        b.dataset.label = b.textContent;
        b.textContent = window.t('admin.deleteConfirm');
        b.style.background = '#8c1d1d'; b.style.color = '#fff';
        setTimeout(() => {
          if (b.isConnected && b.dataset.armed === '1') {
            b.dataset.armed = '';
            b.textContent = b.dataset.label || window.t('admin.delete');
            b.style.background = ''; b.style.color = '#8c1d1d';
          }
        }, 5000);
        return;
      }
      try {
        await window.api(`/api/admin/users/${b.dataset.delUser}`, { method: 'DELETE' });
        window.toast('মোছা হয়েছে।'); loadUsers();
      } catch (ex) { window.toast(ex.message, true); }
    }));

    // ---------- Active / Inactive switch (one user) ----------
    // ✅ Active = may log in. ⛔ Inactive = cannot log in; an open session
    // ends at once (server deletes it). Admin rows have no switch.
    host.querySelectorAll('[data-toggle-active]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.toggleActive;
      const makeActive = b.dataset.now === '0';
      b.disabled = true;
      try {
        await window.api(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ active: makeActive }) });
        window.toast(makeActive ? `${id} এখন Active — লগইন করতে পারবে।` : `${id} এখন Inactive — আর লগইন করতে পারবে না।`);
        loadUsers();
      } catch (ex) { b.disabled = false; window.toast(ex.message, true); }
    }));

    // ---------- bulk select + Active / Inactive / delete ----------
    const people = d.users.filter((u) => u.role === 'student' || u.role === 'teacher');
    const byId = new Map(people.map((u) => [u.id, u]));
    const picked = new Set();
    const roleBn = (r) => (r === 'teacher' ? 'শিক্ষক' : 'শিক্ষার্থী');
    const bnN = (n) => (window.bnNum ? window.bnNum(n) : String(n).replace(/\d/g, (x) => '০১২৩৪৫৬৭৮৯'[x]));
    const confirmBox = document.getElementById('bulkConfirm');
    function hideConfirm() { confirmBox.hidden = true; confirmBox.innerHTML = ''; }
    function refreshPicked() {
      host.querySelectorAll('[data-pick-user]').forEach((cb) => { cb.checked = picked.has(cb.dataset.pickUser); });
      // Highlight every picked row end to end, so after scrolling right
      // (password/edit columns) it is still clear whose row it is.
      host.querySelectorAll('tr[data-urow]').forEach((tr) => tr.classList.toggle('row-hl', picked.has(tr.dataset.urow)));
      let s = 0, t = 0;
      picked.forEach((id) => { const u = byId.get(id); if (u && u.role === 'teacher') t++; else s++; });
      document.getElementById('bulkCount').textContent = picked.size
        ? `বাছাই করা হয়েছে: ${bnN(picked.size)} জন (শিক্ষার্থী ${bnN(s)}, শিক্ষক ${bnN(t)})`
        : 'কেউ বাছাই হয়নি।';
      host.querySelectorAll('[data-bulk], [data-mail]').forEach((b) => { b.disabled = picked.size === 0; });
      hideConfirm();
      const mp = document.getElementById('mailPanel');
      if (mp) { mp.hidden = true; mp.innerHTML = ''; }
    }
    // Clicking a name highlights that whole row (one at a time); clicking
    // another name moves the highlight. Independent of checkbox picking.
    host.querySelectorAll('tr[data-urow] [data-name-text]').forEach((el) => el.addEventListener('click', () => {
      const tr = el.closest('tr[data-urow]');
      const was = tr.classList.contains('row-focus');
      host.querySelectorAll('tr.row-focus').forEach((r) => r.classList.remove('row-focus'));
      if (!was) tr.classList.add('row-focus');
    }));
    host.querySelectorAll('[data-pick-user]').forEach((cb) => cb.addEventListener('change', () => {
      if (cb.checked) picked.add(cb.dataset.pickUser); else picked.delete(cb.dataset.pickUser);
      refreshPicked();
    }));
    host.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      const how = b.dataset.pick;
      if (how === 'none') { picked.clear(); refreshPicked(); return; }
      if (how === 'students') people.filter((u) => u.role === 'student').forEach((u) => picked.add(u.id));
      if (how === 'teachers') people.filter((u) => u.role === 'teacher').forEach((u) => picked.add(u.id));
      if (how === 'shown-add' || how === 'shown-remove') {
        // Act on the rows the search is showing right now (admins never).
        const shown = shownPeople();
        if (!shown.length) { window.toast('এখন কেউ দেখানো হচ্ছে না — আগে খুঁজুন।', true); return; }
        shown.forEach((id) => (how === 'shown-add' ? picked.add(id) : picked.delete(id)));
        window.toast(how === 'shown-add' ? `দেখানো ${bnN(shown.length)} জন বাছাইয়ে যোগ হয়েছে।` : `দেখানো ${bnN(shown.length)} জন বাছাই থেকে বাদ গেছে।`);
      }
      refreshPicked();
    }));

    // ---------- search anything ----------
    // One text box searches every field of a row: ID, name, role, year
    // (students) / teaching years and subjects (teachers), email, and
    // Active/Inactive. Several words = all must match. Bengali and English
    // digits are treated the same (২৭০০ = 2700); '১ম' also matches '1ম'.
    // Bengali text can be stored two ways that look identical: e.g. 'য়' as
    // one letter (U+09DF, common in Bijoy/Excel/Edufy data) or as য + nukta
    // (U+09AF U+09BC, Avro). Same for ড়/ঢ়. NFKC turns both into one form;
    // invisible joiners (ZWJ/ZWNJ), soft hyphens and non-breaking spaces are
    // dropped too — so what the admin types always matches what is stored.
    const BN_DIG = '০১২৩৪৫৬৭৮৯';
    const norm = (s) => String(s == null ? '' : s).normalize('NFKC').toLowerCase()
      .replace(/[​-‍­﻿]/g, '')
      .replace(/[০-৯]/g, (c) => String(BN_DIG.indexOf(c)))
      .replace(/[\s ]+/g, ' ').trim();
    // Student year as 1–5 from the stored text ('২য় বর্ষ', '2য় বর্ষ', '2', …).
    const yearNum = (text) => {
      const t = norm(text);
      const m = t.match(/[1-5]/);
      if (m) return Number(m[0]);
      const words = { 'প্রথম': 1, 'দ্বিতীয়': 2, 'তৃতীয়': 3, 'চতুর্থ': 4, 'পঞ্চম': 5 };
      for (const [w, n] of Object.entries(words)) if (t.includes(norm(w))) return n;
      return null;
    };
    const userHay = (u) => {
      const parts = [
        u.id, u.name, u.email,
        u.role === 'admin' ? 'অ্যাডমিন admin' : u.role === 'teacher' ? 'শিক্ষক teacher ওস্তাদ উস্তাদ' : 'শিক্ষার্থী ছাত্র ছাত্রী student',
        u.year, u.subject, (u.subjects || []).join(' '),
        // Other ways to say the year: দ্বিতীয় বর্ষ, year 2, class 2.
        u.role === 'student' && yearNum(u.year)
          ? `${['', '১ম বর্ষ', '২য় বর্ষ', '৩য় বর্ষ', '৪র্থ বর্ষ', '৫ম বর্ষ'][yearNum(u.year)]} ${['', 'প্রথম', 'দ্বিতীয়', 'তৃতীয়', 'চতুর্থ', 'পঞ্চম'][yearNum(u.year)]} বর্ষ year ${yearNum(u.year)} class ${yearNum(u.year)}`
          : '',
        (u.teaching_years || []).map((y) => (window.yearName ? window.yearName(y) : y) + ' ' + y).join(' '),
        u.active === false ? 'inactive ইনঅ্যাক্টিভ বন্ধ' : 'active অ্যাক্টিভ চালু',
        u.has_password ? 'পাসওয়ার্ড আছে' : 'পাসওয়ার্ড তৈরি হয়নি',
      ];
      return norm(parts.filter(Boolean).join(' | '));
    };
    const haystack = new Map(d.users.map((u) => [u.id, userHay(u)]));
    function rowMatches(u) {
      const role = document.getElementById('uFilterRole').value;
      const yr = document.getElementById('uFilterYear').value;
      const act = document.getElementById('uFilterActive').value;
      if (role && u.role !== role) return false;
      if (act && (u.active === false ? '0' : '1') !== act) return false;
      if (yr === 'quran') {
        if (!(u.role === 'student' && u.year === 'কোরআন ক্লাস')) return false;
      } else if (yr) {
        const n = Number(yr);
        const sy = u.role === 'student' ? yearNum(u.year) : null;
        const ty = u.role === 'teacher' ? (u.teaching_years || []) : [];
        if (sy !== n && !ty.includes(n)) return false;
      }
      const q = norm(document.getElementById('uFilterText').value);
      if (!q) return true;
      const hay = haystack.get(u.id) || '';
      // Keep "২য় বর্ষ" together as one phrase when typed together.
      const words = q.match(/\d+\S*\s+বর্ষ|\S+/g) || [];
      return words.every((w) => hay.includes(w));
    }
    function shownPeople() {
      return [...host.querySelectorAll('tr[data-urow]')].filter((tr) => !tr.hidden && byId.has(tr.dataset.urow)).map((tr) => tr.dataset.urow);
    }
    function applyFilters() {
      let shown = 0;
      host.querySelectorAll('tr[data-urow]').forEach((tr) => {
        const u = d.users.find((x) => x.id === tr.dataset.urow);
        const ok = !!u && rowMatches(u);
        tr.hidden = !ok;
        if (ok) shown++;
      });
      document.getElementById('uPickVisible').checked = false;
      uFilterState = {};
      ['uFilterText', 'uFilterRole', 'uFilterYear', 'uFilterActive'].forEach((id) => { uFilterState[id] = document.getElementById(id).value; });
      const filtering = document.getElementById('uFilterText').value.trim() || document.getElementById('uFilterRole').value
        || document.getElementById('uFilterYear').value || document.getElementById('uFilterActive').value;
      document.getElementById('uShownCount').textContent = filtering
        ? `খোঁজার ফল: ${bnN(shown)} জন দেখানো হচ্ছে (মোট ${bnN(d.users.length)} জনের মধ্যে)`
        : `মোট ${bnN(d.users.length)} জন দেখানো হচ্ছে`;
    }
    ['uFilterRole', 'uFilterYear', 'uFilterActive'].forEach((id) => document.getElementById(id).addEventListener('change', applyFilters));
    document.getElementById('uFilterText').addEventListener('input', applyFilters);
    document.getElementById('uFilterClear').addEventListener('click', () => {
      ['uFilterText', 'uFilterRole', 'uFilterYear', 'uFilterActive'].forEach((id) => { document.getElementById(id).value = ''; });
      applyFilters();
    });
    if (uFilterState) Object.entries(uFilterState).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v; });
    applyFilters();
    document.getElementById('uPickVisible').addEventListener('change', (e) => {
      host.querySelectorAll('tr[data-urow]').forEach((tr) => {
        if (tr.hidden || !byId.has(tr.dataset.urow)) return;
        if (e.target.checked) picked.add(tr.dataset.urow); else picked.delete(tr.dataset.urow);
      });
      refreshPicked();
    });
    const postBulk = (payload) => window.api('/api/admin/users/bulk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    async function runBulk(action, extra) {
      const ids = [...picked];
      host.querySelectorAll('[data-bulk]').forEach((b) => { b.disabled = true; });
      try {
        const r = await postBulk({ action, ids, ...(extra || {}) });
        const what = action === 'delete' ? 'মোছা হয়েছে' : action === 'activate' ? 'Active করা হয়েছে' : 'Inactive করা হয়েছে';
        const sk = r.skipped || [];
        const nEx = sk.filter((s) => s.reason === 'exams').length;
        const nPay = sk.filter((s) => s.reason === 'payments').length;
        const nQuran = sk.filter((s) => s.reason === 'quran').length;
        let msg = `${bnN(r.done)} জনকে ${what}।`;
        if (nEx) msg += ` পরীক্ষার রেকর্ড থাকায় ${bnN(nEx)} জন শিক্ষার্থীকে মোছা হয়নি।`;
        if (nPay) msg += ` বেতনের রেকর্ড থাকায় ${bnN(nPay)} জন শিক্ষককে মোছা হয়নি।`;
        if (nQuran) msg += ` কোরআন ক্লাসের হিসাব থাকায় ${bnN(nQuran)} জনকে মোছা হয়নি।`;
        const nInv = sk.filter((s) => s.reason === 'invite').length;
        if (nInv) msg += ` Invite ব্যালেন্সের হিসাব থাকায় ${bnN(nInv)} জনকে মোছা হয়নি।`;
        const nRest = sk.length - nEx - nPay - nQuran - nInv;
        if (nRest > 0) msg += ` ${bnN(nRest)} জন বাদ গেছে।`;
        window.toast(msg);
        loadUsers();
      } catch (ex) {
        window.toast(ex.message, true);
        refreshPicked();
      }
    }
    // Every bulk action shows a summary box first; nothing happens until the
    // admin presses the confirm button in that box (no native confirm(),
    // which embedded browsers auto-dismiss). For delete, the server is asked
    // first who has exam records (students) or salary records (teachers):
    // those accounts are tied to their records in the database.
    host.querySelectorAll('[data-bulk]').forEach((b) => b.addEventListener('click', () => openBulkConfirm(b.dataset.bulk)));
    async function openBulkConfirm(action) {
      const ids = [...picked];
      if (!ids.length) return;
      let exams = {}, payments = {}, quranRec = {};
      if (action === 'delete') {
        try {
          const c = await postBulk({ action: 'check', ids });
          exams = c.exams || {}; payments = c.payments || {}; quranRec = c.quran || {};
        } catch (ex) { window.toast(ex.message, true); return; }
      }
      const withExams = ids.filter((id) => exams[id]);
      const withPay = ids.filter((id) => payments[id]);
      const withQuran = ids.filter((id) => quranRec[id] && !payments[id]);
      const list = ids.slice(0, 60).map((id) => {
        const u = byId.get(id);
        return `<li><b>${esc(id)}</b> — ${esc(u ? u.name : '')} <span class="muted">(${roleBn(u && u.role)})</span></li>`;
      }).join('') + (ids.length > 60 ? `<li class="muted">… আরও ${bnN(ids.length - 60)} জন</li>` : '');
      let head;
      if (action === 'delete') {
        head = `<p><b style="color:#8c1d1d">সাবধান: অ্যাকাউন্ট মুছলে চিরতরে মুছে যায় — ফেরত আনা যায় না।</b><br>তাঁরা আর লগইন করতে পারবেন না। আবার দরকার হলে নতুন করে যোগ করতে হবে, আর তাঁরা নতুন পাসওয়ার্ড তৈরি করবেন। শুধু ঢোকা বন্ধ করতে চাইলে <b>Inactive</b> করাই ভালো — পরে এক চাপে আবার Active করা যায়।</p>`;
        if (withExams.length) {
          head += `<p style="padding:.5rem;border-radius:8px;background:rgba(140,29,29,.08)"><b>${bnN(withExams.length)} জন শিক্ষার্থীর পরীক্ষার খাতা ও নম্বর আছে।</b> ডাটাবেজে এই রেকর্ড অ্যাকাউন্টের সাথে বাঁধা, তাই অ্যাকাউন্ট মুছতে হলে তাঁদের খাতা, উত্তর, নম্বর আর খাতার ছবিও মুছে যাবে — ফলাফলের তালিকা ও শিটে তাঁদের নম্বর আর থাকবে না। ফলাফলের শিট দরকার হলে আগে নামিয়ে রাখুন।<br>
            <label style="display:inline-flex;gap:.4rem;align-items:center;margin-top:.4rem"><input type="checkbox" id="bulkWithExams"> হ্যাঁ, এই ${bnN(withExams.length)} জনকে পরীক্ষার খাতা ও নম্বরসহ মুছুন</label><br>
            <span class="muted">টিক না দিলে এই ${bnN(withExams.length)} জন বাদ থাকবেন, বাকিরা মুছবে।</span></p>`;
        }
        if (withPay.length) {
          head += `<p class="muted">${bnN(withPay.length)} জন শিক্ষকের বেতনের রেকর্ড আছে — বেতনের হিসাব রাখতে তাঁদের মোছা হবে না (Inactive করতে পারেন)।</p>`;
        }
        if (withQuran.length) {
          head += `<p class="muted">${bnN(withQuran.length)} জনের কোরআন ক্লাসের হিসাব/রুটিন আছে — তাঁদের মোছা হবে না (Inactive করতে পারেন)।</p>`;
        }
      } else if (action === 'deactivate') {
        head = `<p><b>${bnN(ids.length)} জন Inactive হবেন</b> — তাঁরা আর লগইন করতে পারবেন না, এখন লগইন করা থাকলে বের হয়ে যাবেন। পরে Active করলে আগের মতোই লগইন করতে পারবেন (পাসওয়ার্ড ও নম্বর সব থাকে)।</p>`;
      } else {
        head = `<p><b>${bnN(ids.length)} জন Active হবেন</b> — তাঁরা আবার লগইন করতে পারবেন।</p>`;
      }
      const deleteCount = (withExamsOk) => ids.length - withPay.length - withQuran.length - (withExamsOk ? 0 : withExams.filter((id) => !payments[id] && !quranRec[id]).length);
      const label = (withExamsOk) => (action === 'delete' ? `হ্যাঁ, ${bnN(deleteCount(withExamsOk))} জনকে চিরতরে মুছুন`
        : action === 'deactivate' ? `হ্যাঁ, ${bnN(ids.length)} জনকে Inactive করুন` : `হ্যাঁ, ${bnN(ids.length)} জনকে Active করুন`);
      confirmBox.innerHTML = `${head}<details${ids.length <= 15 ? ' open' : ''} style="background:#fff;color:#1d2b25;border:1px solid #d9cfb8;border-radius:8px;padding:.4rem .7rem"><summary style="color:#1d2b25;cursor:pointer;font-weight:600">কারা — তালিকা দেখুন (${bnN(ids.length)} জন)</summary><ul style="max-height:14rem;overflow:auto;margin:.4rem 0;color:#1d2b25">${list}</ul></details>
        <div class="row" style="gap:.5rem;margin-top:.5rem"><button type="button" class="btn btn-sm" id="bulkYes" style="background:${action === 'activate' ? '' : '#8c1d1d'};color:${action === 'activate' ? '' : '#fff'}">${label(false)}</button>
        <button type="button" class="btn btn-ghost btn-sm" id="bulkNo">বাতিল</button></div>`;
      confirmBox.hidden = false;
      confirmBox.scrollIntoView({ block: 'nearest' });
      const yes = document.getElementById('bulkYes');
      const wx = document.getElementById('bulkWithExams');
      const sync = () => {
        const ok = !!(wx && wx.checked);
        yes.textContent = label(ok);
        yes.disabled = action === 'delete' && deleteCount(ok) === 0;
      };
      if (wx) wx.addEventListener('change', sync);
      sync();
      document.getElementById('bulkNo').addEventListener('click', hideConfirm);
      yes.addEventListener('click', () => {
        const extra = action === 'delete' ? { with_exam_data: !!(wx && wx.checked) } : {};
        hideConfirm();
        runBulk(action, extra);
      });
    }
    // ---------- email: login details / notice to the selected people ----------
    // Nothing is sent until the admin presses the send button in the panel;
    // the panel lists every selected person and why anyone is left out.
    const mailBox = document.getElementById('mailPanel');
    function hideMail() { mailBox.hidden = true; mailBox.innerHTML = ''; }
    const MAIL_REASON = {
      'no-email': 'ইমেইল নেই', inactive: 'Inactive — পাঠানো হয়নি', admin: 'অ্যাডমিন', 'not-found': 'পাওয়া যায়নি',
      limit: 'আজকের সীমা শেষ — আগামীকাল আবার পাঠান',
      mismatch: 'পাসওয়ার্ড মেলেনি — সঠিক পাসওয়ার্ড লিখুন, অথবা নিচের ঘরে টিক দিন',
    };
    const NOTICE_TEMPLATES = {
      exam: ['পরীক্ষার নোটিশ', 'আসসালামু আলাইকুম {নাম},\n\nআগামী [তারিখ] থেকে [পরীক্ষার নাম] শুরু হবে। পরীক্ষা তলাবা ক্যাম্পাসে অনলাইনে নেওয়া হবে: https://iombd.com/campus/\nআপনার আইডি: {আইডি}\n\nসময়মতো লগইন করে পরীক্ষায় অংশ নিন।'],
      fee: ['মাসিক ফি পরিশোধের অনুরোধ', 'আসসালামু আলাইকুম {নাম},\n\n[মাসের নাম] মাসের মাসিক ফি পরিশোধের জন্য আপনাকে অনুরোধ করা হচ্ছে। অনুগ্রহ করে [তারিখ]-এর মধ্যে ফি পরিশোধ করুন।\n\nইতিমধ্যে পরিশোধ করে থাকলে এই বার্তাটি উপেক্ষা করুন।'],
      class: ['ক্লাসের সময় পরিবর্তন', 'আসসালামু আলাইকুম {নাম},\n\n[কিতাব বা ক্লাসের নাম] ক্লাসের সময় পরিবর্তন করা হয়েছে।\nনতুন সময়: [দিন ও সময়]\n\nক্লাসের লিংক ক্যাম্পাসের লাইভ ক্লাস অংশে পাবেন: https://iombd.com/campus/'],
      info: ['গুরুত্বপূর্ণ তথ্য', 'আসসালামু আলাইকুম {নাম},\n\n[এখানে আপনার বার্তা লিখুন]'],
    };
    const MAIL_SIGNATURE = '\n\n— Islamic Online Madrasa Bangladesh\nঅফিস: 01647399303';
    const fillPh = (text, u) => String(text || '')
      .replace(/\{\s*(নাম|name)\s*\}/gi, u.name || '').replace(/\{\s*(আইডি|id)\s*\}/gi, u.id || '').replace(/\{\s*(বর্ষ|year)\s*\}/gi, u.year || '');
    const okEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
    async function mailQuota() {
      try { const q = await window.api('/api/admin/email/log'); return q; } catch { return null; }
    }
    const quotaText = (q) => (q ? `আজ পাঠানো হয়েছে ${bnN(q.sent_today)}টি · আজ আরও ${bnN(Math.max(0, q.limit - q.sent_today))}টি পাঠানো যাবে (দিনে সর্বোচ্চ ${bnN(q.limit)}টি)` : '');
    const postMail = (payload) => window.api('/api/admin/email/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    // Sends items in batches of 10; onResult(result) per person.
    async function sendInBatches(base, items, onResult, onProgress) {
      let last = null;
      for (let i = 0; i < items.length; i += 10) {
        const r = await postMail({ ...base, items: items.slice(i, i + 10) });
        (r.results || []).forEach(onResult);
        last = r;
        if (onProgress) onProgress(Math.min(i + 10, items.length), items.length, r);
      }
      return last;
    }
    function mailRowsHtml(list, withPw) {
      return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>আইডি</th><th>নাম</th><th>ইমেইল</th>${withPw ? '<th>পাসওয়ার্ড</th>' : ''}<th>ফল</th></tr></thead><tbody>
        ${list.map((u) => {
          const bad = u.active === false ? 'Inactive — পাঠানো হবে না' : !okEmail(u.email) ? 'ইমেইল নেই — ব্যবহারকারী টেবিলে যোগ করুন' : '';
          return `<tr data-mrow="${esc(u.id)}"${bad ? ' style="opacity:.6"' : ''}><td>${esc(u.id)}</td><td>${esc(u.name)}</td><td>${okEmail(u.email) ? esc(u.email) : '<span style="color:#8c1d1d">—</span>'}</td>
          ${withPw ? `<td>${bad ? '' : `<input data-mpw="${esc(u.id)}" autocomplete="off" style="min-width:9rem" placeholder="${u.has_password ? 'সেট করা আছে — লিখুন' : 'সেট নেই — লিখলে এটাই হবে'}">`}</td>` : ''}
          <td data-mres="${esc(u.id)}" class="muted">${bad}</td></tr>`;
        }).join('')}</tbody></table></div>`;
    }
    function showMailResult(r) {
      const cell = mailBox.querySelector(`[data-mres="${CSS.escape(r.id)}"]`);
      if (!cell) return;
      cell.classList.remove('muted');
      if (r.status === 'sent') { cell.style.color = '#1d6b3a'; cell.textContent = '✅ পাঠানো হয়েছে' + (r.password_set ? ' (পাসওয়ার্ড সেট হয়েছে)' : ''); }
      else { cell.style.color = '#8c1d1d'; cell.textContent = (r.status === 'failed' ? '❌ যায়নি: ' : '⚠️ ') + (MAIL_REASON[r.reason] || r.reason || ''); }
    }
    function summarize(counts) {
      return `পাঠানো হয়েছে: ${bnN(counts.sent)} জন` + (counts.skipped ? ` · বাদ: ${bnN(counts.skipped)} জন` : '') + (counts.failed ? ` · যায়নি: ${bnN(counts.failed)} জন` : '');
    }
    async function openMail(kind) {
      hideConfirm();
      const list = [...picked].map((id) => byId.get(id)).filter(Boolean);
      if (!list.length) return;
      const ready = list.filter((u) => u.active !== false && okEmail(u.email));
      const q = await mailQuota();
      mailBox.hidden = false;
      const head = kind === 'login'
        ? `<h3>📧 লগইন তথ্য পাঠান — ${bnN(list.length)} জন বাছাই করা</h3>
           <p class="muted">ইমেইলে যাবে: ক্যাম্পাসের লিংক (iombd.com/campus), আইডি আর পাসওয়ার্ড। প্রত্যেকের পাসওয়ার্ড ঘরে সেই পাসওয়ার্ড লিখুন যেটা তাকে দিয়েছেন (যেমন মোবাইল নম্বরের শেষ ৬ সংখ্যা)।</p>
           <ul class="muted" style="margin:.2rem 0 .6rem 1.1rem">
             <li><b>পাসওয়ার্ড আগে থেকে সেট করা থাকলে</b> — আপনার লেখাটা মিলিয়ে দেখা হবে; মিললে পাঠানো হবে, না মিললে পাঠানো হবে না (ভুল পাসওয়ার্ড যেন না যায়)।</li>
             <li><b>পাসওয়ার্ড সেট করা না থাকলে</b> — আপনার লেখা পাসওয়ার্ডটাই সেট হবে এবং ইমেইলে যাবে।</li>
             <li><b>ঘর ফাঁকা রাখলে</b> — পাসওয়ার্ড ছাড়া শুধু লিংক ও আইডি যাবে।</li>
           </ul>`
        : `<h3>📢 নোটিশ পাঠান — ${bnN(list.length)} জন বাছাই করা</h3>
           <div class="field"><label>নমুনা বেছে নিন (ঐচ্ছিক)</label><select id="mailTpl"><option value="">— নিজে লিখব —</option>
             <option value="exam">পরীক্ষার নোটিশ</option><option value="fee">মাসিক ফি</option><option value="class">ক্লাসের সময় পরিবর্তন</option><option value="info">গুরুত্বপূর্ণ তথ্য</option></select></div>
           <div class="field"><label>বিষয় (Subject)</label><input id="mailSubject" maxlength="200" style="width:100%"></div>
           <div class="field"><label>বার্তা</label><textarea id="mailText" rows="9" style="width:100%"></textarea>
             <p class="muted" style="margin:.2rem 0 0"><b>{নাম}</b>, <b>{আইডি}</b>, <b>{বর্ষ}</b> লিখলে প্রত্যেকের ইমেইলে তার নিজের নাম/আইডি/বর্ষ বসে যাবে। নিচে অফিসের নাম ও নম্বর নিজে থেকেই যোগ হবে।</p></div>
           <details><summary>প্রথম জনের ইমেইল কেমন দেখাবে</summary><pre id="mailPreview" style="white-space:pre-wrap;font:inherit;background:rgba(0,0,0,.04);padding:.6rem;border-radius:8px"></pre></details>`;
      mailBox.innerHTML = `${head}
        ${mailRowsHtml(list, kind === 'login')}
        ${kind === 'login' ? `<label style="display:flex;gap:.4rem;align-items:flex-start;margin:.5rem 0"><input type="checkbox" id="mailOverwrite"> <span>পাসওয়ার্ড না মিললে আমার লেখা পাসওয়ার্ডটাই নতুন করে সেট করে পাঠান <span class="muted">(তখন শিক্ষার্থীর আগের পাসওয়ার্ড আর কাজ করবে না)</span></span></label>` : ''}
        <p style="margin:.5rem 0"><b>পাঠানো যাবে: ${bnN(ready.length)} জনকে</b>${list.length - ready.length ? ` · ${bnN(list.length - ready.length)} জন বাদ যাবে (ইমেইল নেই বা Inactive)` : ''}</p>
        <p class="muted" id="mailQuota">${quotaText(q)}</p>
        <div id="mailConfirm"></div>
        <div class="row" style="gap:.5rem;flex-wrap:wrap"><button type="button" class="btn btn-em btn-sm" id="mailSend" ${ready.length ? '' : 'disabled'}>${kind === 'login' ? '📧 লগইন তথ্য পাঠান' : '📢 নোটিশ পাঠান'}</button>
        <button type="button" class="btn btn-ghost btn-sm" id="mailClose">বন্ধ করুন</button></div>
        <p id="mailStatus" style="font-weight:600;margin:.5rem 0 0"></p>`;
      let changedPasswords = false;
      const doneIds = new Set(); // already sent in this panel — never sent twice
      document.getElementById('mailClose').addEventListener('click', () => { hideMail(); if (changedPasswords) loadUsers(); });
      const sendBtn = document.getElementById('mailSend');
      const status = document.getElementById('mailStatus');
      if (kind === 'notice') {
        const subj = document.getElementById('mailSubject');
        const txt = document.getElementById('mailText');
        const preview = () => {
          const u = ready[0] || list[0];
          document.getElementById('mailPreview').textContent = `বিষয়: ${fillPh(subj.value, u)}\n\n${fillPh(txt.value, u)}${MAIL_SIGNATURE}`;
        };
        document.getElementById('mailTpl').addEventListener('change', (e) => {
          const t = NOTICE_TEMPLATES[e.target.value];
          if (t) { subj.value = t[0]; txt.value = t[1]; }
          preview();
        });
        subj.addEventListener('input', preview);
        txt.addEventListener('input', preview);
        preview();
      }
      const confirmArea = document.getElementById('mailConfirm');
      sendBtn.addEventListener('click', () => {
        const todo = ready.filter((u) => !doneIds.has(u.id));
        if (!todo.length) { window.toast('তালিকার সবাইকে পাঠানো হয়ে গেছে।'); return; }
        let warn = '';
        if (kind === 'notice') {
          const s = document.getElementById('mailSubject').value.trim();
          const t = document.getElementById('mailText').value.trim();
          if (!s || !t) { window.toast('বিষয় ও বার্তা — দুটোই লিখুন।', true); return; }
          if (/\[[^\]\n]+\]/.test(s + t)) warn = '<p style="color:#8c1d1d">⚠️ বার্তায় এখনো [ ] বন্ধনীর অংশ আছে (যেমন [তারিখ]) — নমুনার এই অংশগুলো বদলেছেন কি?</p>';
        }
        confirmArea.innerHTML = `<div style="margin:.5rem 0;padding:.7rem;border:2px solid #1d6b3a;border-radius:10px">${warn}
          <p style="margin:0 0 .4rem">${bnN(todo.length)} জনকে ${kind === 'login' ? 'লগইন তথ্য' : 'এই নোটিশ'} পাঠাবেন?</p>
          <button type="button" class="btn btn-em btn-sm" id="mailYes">হ্যাঁ, পাঠান</button> <button type="button" class="btn btn-ghost btn-sm" id="mailNo">না</button></div>`;
        document.getElementById('mailNo').addEventListener('click', () => { confirmArea.innerHTML = ''; });
        document.getElementById('mailYes').addEventListener('click', async () => {
          confirmArea.innerHTML = '';
          sendBtn.disabled = true;
          mailBox.querySelectorAll('input,select,textarea').forEach((el) => { el.disabled = true; });
          const items = todo.map((u) => (kind === 'login'
            ? { id: u.id, password: (mailBox.querySelector(`[data-mpw="${CSS.escape(u.id)}"]`) || {}).value || '' }
            : { id: u.id }));
          const base = kind === 'login'
            ? { kind, overwrite: !!(document.getElementById('mailOverwrite') || {}).checked }
            : { kind, subject: document.getElementById('mailSubject').value.trim(), text: document.getElementById('mailText').value.trim() };
          const counts = { sent: 0, skipped: 0, failed: 0 };
          status.textContent = 'পাঠানো হচ্ছে…';
          try {
            const last = await sendInBatches(base, items, (r) => {
              counts[r.status] = (counts[r.status] || 0) + 1;
              if (r.password_set) changedPasswords = true;
              if (r.status === 'sent') doneIds.add(r.id);
              showMailResult(r);
            }, (done, total) => { status.textContent = `পাঠানো হচ্ছে… ${bnN(done)}/${bnN(total)}`; });
            status.textContent = '✔ শেষ — ' + summarize(counts);
            if (last) document.getElementById('mailQuota').textContent = quotaText({ sent_today: last.sent_today, limit: last.limit });
            window.toast(summarize(counts));
          } catch (ex) {
            status.textContent = '❌ ' + ex.message + (counts.sent ? ` (তার আগে ${bnN(counts.sent)} জনকে পাঠানো হয়েছে)` : '');
            window.toast(ex.message, true);
          }
          // Allow fixing a row (e.g. a mistyped password) and sending again.
          mailBox.querySelectorAll('input,select,textarea').forEach((el) => { el.disabled = false; });
          sendBtn.disabled = false;
        });
      });
    }
    host.querySelectorAll('[data-mail]').forEach((b) => b.addEventListener('click', () => openMail(b.dataset.mail)));
    document.getElementById('mailLogBtn').addEventListener('click', async () => {
      const box = document.getElementById('mailLog');
      if (!box.hidden) { box.hidden = true; return; }
      box.hidden = false;
      box.innerHTML = '<p class="muted">লোড হচ্ছে…</p>';
      try {
        const q = await window.api('/api/admin/email/log');
        box.innerHTML = `<p class="muted">${quotaText(q)}</p>` + (q.log.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>সময়</th><th>কাকে</th><th>ধরন</th><th>বিষয়</th><th>ফল</th></tr></thead><tbody>
          ${q.log.map((l) => `<tr><td>${esc(new Date(l.created_at).toLocaleString('bn-BD'))}</td><td>${esc(l.user_id || '')} ${esc(l.name || '')}<br><span class="muted">${esc(l.to_email)}</span></td><td>${l.kind === 'login' ? 'লগইন তথ্য' : 'নোটিশ'}</td><td>${esc(l.subject)}</td><td>${l.status === 'sent' ? '✅' : `❌ <span class="muted">${esc(l.error || '')}</span>`}</td></tr>`).join('')}
          </tbody></table></div>` : '<p class="muted">এখনো কোনো ইমেইল পাঠানো হয়নি।</p>');
      } catch (ex) { box.innerHTML = `<p style="color:#8c1d1d">${esc(ex.message)}</p>`; }
    });
    // Per-row "মুছুন" for a student/teacher: the same safe flow as the bulk
    // delete (checks exam/salary records first). Admin rows keep the old
    // two-step button below.
    host.querySelectorAll('tr[data-urow] [data-del-user]').forEach((b) => {
      if (!byId.has(b.dataset.delUser)) return;
      const nb = b.cloneNode(true); // drop the old two-step handler
      b.replaceWith(nb);
      nb.addEventListener('click', () => {
        picked.clear(); picked.add(nb.dataset.delUser); refreshPicked();
        openBulkConfirm('delete');
      });
    });
    refreshPicked();
    if (window.applyExamLang) window.applyExamLang();
  }

  // ---------- student import tab ----------
  // Edufy থেকে ডাউনলোড করা শিক্ষার্থীর তালিকা (Excel: Edufy ID, নাম, বর্ষ)
  // আপলোড করলে নতুন শিক্ষার্থীর অ্যাকাউন্ট হয় (পাসওয়ার্ড ছাড়া — সে প্রথম
  // লগইনে নিজে তৈরি করবে); পুরোনো আইডি থাকলে নাম/বর্ষ আপডেট হয়, কিন্তু
  // পাসওয়ার্ডে কখনো হাত দেওয়া হয় না।
  // ---------- ফাঁকা ইমেইল পূরণ (নাম মিলিয়ে) ----------
  // The admin uploads one or more lists (Edufy's "download.xls" — really an
  // HTML table — or CSV) with name + email (+ roll, ignored). Each row is
  // matched to a campus STUDENT (Active or Inactive) by NAME only. The admin
  // sees every match first and ticks what to save; only students whose
  // email box is empty are ever filled (the server re-checks). Nothing else
  // changes and no email is sent.
  const FILL_DROP = new Set(['md', 'mohammad', 'mohammed', 'muhammad', 'muhammed', 'mohd', 'mst', 'mosammat', 'most', 'hafez', 'hafiz', 'qari', 'mawlana', 'maulana',
    'মোঃ', 'মো', 'মোহাম্মদ', 'মোহাম্মাদ', 'মুহাম্মদ', 'মুহাম্মাদ', 'মোছাঃ', 'মোছা', 'মোসাঃ', 'মোসাম্মৎ', 'মোছাম্মৎ', 'হাফেজ', 'হাঃ', 'হা', 'ক্বারী', 'কারী', 'মাওলানা', 'আলেমা']);
  function fillNorm(x) {
    return String(x || '').normalize('NFC').toLowerCase()
      .replace(/[.,:;“”"'()[\]\-_/\\|]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function fillCore(x) {
    return fillNorm(x).split(' ').filter((t) => t && !FILL_DROP.has(t));
  }
  function fillParseFile(text) {
    const rows = [];
    if (/<table/i.test(text)) {
      const doc = new DOMParser().parseFromString(text, 'text/html');
      doc.querySelectorAll('tr').forEach((tr) => {
        rows.push([...tr.querySelectorAll('th,td')].map((c) => c.textContent.trim()));
      });
    } else {
      text.split(/\r?\n/).forEach((line) => { if (line.trim()) rows.push(line.split(/[,\t;]/).map((c) => c.replace(/^"|"$/g, '').trim())); });
    }
    if (!rows.length) return [];
    const head = rows[0].map((h) => fillNorm(h));
    let iName = head.findIndex((h) => h === 'নাম' || h.includes('name'));
    let iMail = head.findIndex((h) => h.includes('ইমেইল') || h.includes('ই মেইল') || h.includes('email') || h.includes('e mail'));
    const iRoll = head.findIndex((h) => h.includes('রোল') || h.includes('roll'));
    let body = rows.slice(1);
    if (iName < 0 || iMail < 0) { // no header: guess (email = cell with @, name = first other text)
      body = rows;
      const sample = rows.find((r) => r.some((c) => c.includes('@'))) || rows[0];
      iMail = sample.findIndex((c) => c.includes('@'));
      iName = sample.findIndex((c, i) => i !== iMail && !/^\d*$/.test(c));
    }
    return body.map((r) => ({ name: r[iName] || '', email: (r[iMail] || '').trim().toLowerCase(), roll: iRoll >= 0 ? (r[iRoll] || '') : '' }))
      .filter((r) => r.name || r.email);
  }
  function fillMatch(row, students) {
    const full = fillNorm(row.name);
    const core = fillCore(row.name);
    const key = core.slice().sort().join(' ');
    let level = 'exact';
    let cands = full ? students.filter((u) => fillNorm(u.name) === full) : [];
    if (!cands.length && key) { cands = students.filter((u) => fillCore(u.name).sort().join(' ') === key); level = 'core'; }
    if (!cands.length && core.length) {
      // Partial: every core word of the shorter name is in the longer one,
      // at least two words, one of them 3+ letters. Only a suggestion.
      cands = students.filter((u) => {
        const uc = fillCore(u.name);
        if (!uc.length) return false;
        const [a, b] = uc.length <= core.length ? [uc, core] : [core, uc];
        return a.length >= 2 && a.every((t) => b.includes(t)) && a.some((t) => t.length >= 3);
      });
      level = 'partial';
    }
    return { level: cands.length ? level : 'none', cands };
  }
  function initFillEmails(host) {
    host.insertAdjacentHTML('beforeend', `<div class="card" id="fillCard"><h3>📧 ফাঁকা ইমেইল পূরণ করুন (নাম মিলিয়ে)</h3>
      <p class="muted">Edufy থেকে নামানো তালিকা (নাম ও ইমেইল সহ — <b>.xls</b> বা CSV) এক বা একাধিক ফাইল একসাথে দিন। প্রতিটি সারি ক্যাম্পাসের শিক্ষার্থীর (Active বা Inactive) <b>নামের</b> সাথে মেলানো হবে — রোল নম্বর দেখা হয় না। আগে মিলগুলো দেখাবে; আপনি দেখে টিক দিলে <b>শুধু যাদের ইমেইলের ঘর ফাঁকা</b> তাদের ইমেইল বসবে। যাদের ইমেইল আগে থেকেই আছে, তা বদলাবে না। কাউকে কোনো ইমেইল পাঠানো হবে না।</p>
      <div class="row"><input type="file" id="fillFiles" accept=".xls,.html,.htm,.csv,.txt" multiple>
      <button class="btn btn-em btn-sm" id="fillCheck">মিলিয়ে দেখুন</button></div>
      <div id="fillResult"></div></div>`);
    const out = document.getElementById('fillResult');
    let plan = [];
    const levelBn = {
      exact: '<span class="badge badge-done">নাম হুবহু মিলেছে</span>',
      core: '<span class="badge badge-open">নাম মিলেছে (মোঃ/Md ইত্যাদি বাদে)</span>',
      partial: '<span class="badge badge-soon">আংশিক মিল — যাচাই করুন</span>',
      none: '<span class="badge badge-closed">মেলেনি</span>',
    };
    function markDups() {
      const seen = {};
      plan.forEach((p, i) => {
        p.dupOf = null;
        if (p.pick && !p.result) { if (seen[p.pick.id] != null) p.dupOf = seen[p.pick.id]; else seen[p.pick.id] = i; }
      });
      plan.forEach((p) => { if (p.dupOf != null) p.tick = false; });
    }
    function rowHtml(p, i) {
      const u = p.pick;
      const opt = (c) => `<option value="${esc(c.id)}" ${u && u.id === c.id ? 'selected' : ''}>${esc(c.name)} · ${esc(c.id)} · ${esc(c.year || '')}${(c.active === 0 || c.active === false) ? ' · Inactive' : ''}</option>`;
      const who = p.cands.length > 1
        ? `<select data-fill-pick="${i}"><option value="">— বেছে নিন —</option>${p.cands.map(opt).join('')}</select>`
        : (u ? `<b>${esc(u.name)}</b><br><span class="muted">${esc(u.id)} · ${esc(u.year || '')}${(u.active === 0 || u.active === false) ? ' · Inactive' : ''}</span>` : '—');
      const canTick = u && !p.hasEmail && p.email && !p.result;
      const why = p.result ? p.result
        : !p.email ? 'তালিকায় ইমেইল নেই'
        : !u ? (p.cands.length > 1 ? 'একাধিক মিল — বেছে নিন' : 'ক্যাম্পাসে এই নাম পাওয়া যায়নি')
        : p.hasEmail ? (p.hasEmail.toLowerCase() === p.email ? 'একই ইমেইল আগেই আছে' : 'আগেই অন্য ইমেইল আছে — বদলানো হবে না')
        : p.dupOf != null ? '⚠️ এই শিক্ষার্থী আরেক সারিতেও মিলেছে — একটিই বেছে নিন' : '';
      return `<tr><td>${canTick ? `<input type="checkbox" data-fill-tick="${i}" ${p.tick ? 'checked' : ''}>` : ''}</td>
        <td>${esc(p.name)}${p.roll ? `<br><span class="muted">রোল ${esc(p.roll)}</span>` : ''}</td><td>${esc(p.email || '—')}</td>
        <td>${who}</td><td>${u ? esc(u.email || '— ফাঁকা —') : ''}</td><td>${levelBn[p.level]}<br><span class="muted">${esc(why)}</span></td></tr>`;
    }
    function render() {
      const ticked = plan.filter((p) => p.tick && !p.result).length;
      const cnt = (f) => plan.filter(f).length;
      out.innerHTML = `<p><b>${bn(plan.length)}</b> সারি · নিশ্চিত মিল <b>${bn(cnt((p) => p.level === 'exact' || p.level === 'core'))}</b> · আংশিক মিল <b>${bn(cnt((p) => p.level === 'partial'))}</b> · মেলেনি <b>${bn(cnt((p) => p.level === 'none'))}</b> · টিক দেওয়া <b>${bn(ticked)}</b></p>
        <p class="muted">সবুজ/নীল মিলগুলোতে আপনা-আপনি টিক দেওয়া আছে। হলুদ (আংশিক) মিলগুলো নিজে দেখে টিক দিন। ভুল মনে হলে টিক তুলে দিন।</p>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>তালিকার নাম</th><th>তালিকার ইমেইল</th><th>ক্যাম্পাসের শিক্ষার্থী</th><th>ক্যাম্পাসে এখন ইমেইল</th><th>অবস্থা</th></tr></thead><tbody>
        ${plan.map(rowHtml).join('')}
        </tbody></table></div>
        <div class="row" style="margin-top:.6rem"><button class="btn btn-em" id="fillSave" ${ticked ? '' : 'disabled'}>টিক দেওয়া ${bn(ticked)} জনের ইমেইল বসান</button></div>
        <div id="fillConfirm"></div>`;
      out.querySelectorAll('[data-fill-tick]').forEach((cb) => cb.addEventListener('change', () => { plan[+cb.dataset.fillTick].tick = cb.checked; render(); }));
      out.querySelectorAll('[data-fill-pick]').forEach((sl) => sl.addEventListener('change', () => {
        const p = plan[+sl.dataset.fillPick];
        p.pick = p.cands.find((c) => c.id === sl.value) || null;
        p.hasEmail = p.pick && p.pick.email && String(p.pick.email).trim() ? String(p.pick.email).trim() : '';
        p.tick = !!(p.pick && !p.hasEmail && p.email);
        markDups(); render();
      }));
      const saveBtn = document.getElementById('fillSave');
      if (saveBtn) saveBtn.addEventListener('click', () => {
        const items = plan.filter((p) => p.tick && !p.result && p.pick);
        document.getElementById('fillConfirm').innerHTML = `<div class="card"><p><b>${bn(items.length)} জন শিক্ষার্থীর ফাঁকা ইমেইলের ঘরে ইমেইল বসবে।</b> কাউকে ইমেইল পাঠানো হবে না। নিশ্চিত?</p>
          <button class="btn btn-em btn-sm" id="fillYes">হ্যাঁ, বসান</button> <button class="btn btn-ghost btn-sm" id="fillNo">না</button></div>`;
        document.getElementById('fillNo').addEventListener('click', () => { document.getElementById('fillConfirm').innerHTML = ''; });
        document.getElementById('fillYes').addEventListener('click', async () => {
          const reasonBn = { 'not-found': 'শিক্ষার্থী পাওয়া যায়নি', 'not-student': 'শিক্ষার্থী নয়', 'has-email': 'আগেই ইমেইল আছে — বদলানো হয়নি', 'bad-email': 'ইমেইল ঠিক নেই' };
          let filled = 0;
          try {
            for (let k = 0; k < items.length; k += 200) {
              const chunk = items.slice(k, k + 200);
              const r = await window.api('/api/admin/users/fill-emails', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: chunk.map((p) => ({ id: p.pick.id, email: p.email })) }) });
              (r.results || []).forEach((x) => {
                chunk.filter((p) => p.pick.id === x.id).forEach((p) => {
                  p.result = x.status === 'filled' ? '✅ ইমেইল বসানো হয়েছে' : '⚠️ ' + (reasonBn[x.reason] || x.reason);
                  if (x.status === 'filled') { filled++; p.pick.email = p.email; }
                  p.tick = false;
                });
              });
            }
            window.toast(bn(filled) + ' জনের ইমেইল বসানো হয়েছে।');
          } catch (ex) { window.toast(ex.message, true); }
          render();
        });
      });
    }
    document.getElementById('fillCheck').addEventListener('click', async () => {
      const files = [...(document.getElementById('fillFiles').files || [])];
      if (!files.length) { window.toast('আগে ফাইল বেছে নিন।', true); return; }
      out.innerHTML = '<p class="muted">মেলানো হচ্ছে…</p>';
      try {
        const d = await window.api('/api/admin/users?role=student');
        const students = (d.users || []).filter((u) => u.role === 'student');
        let rows = [];
        for (const f of files) rows = rows.concat(fillParseFile(await f.text()));
        if (!rows.length) { out.innerHTML = '<p class="empty">ফাইলে কোনো নাম/ইমেইল পাওয়া যায়নি।</p>'; return; }
        plan = rows.map((r) => {
          const m = fillMatch(r, students);
          const pick = m.cands.length === 1 ? m.cands[0] : null;
          const hasEmail = pick && pick.email && String(pick.email).trim() ? String(pick.email).trim() : '';
          const sure = m.level === 'exact' || m.level === 'core';
          return { ...r, level: m.level, cands: m.cands, pick, hasEmail, tick: !!(pick && sure && !hasEmail && r.email), result: '' };
        });
        // Rows that will change first, then ones needing a look, then the rest.
        const order = (p) => (p.tick ? 0 : p.pick && !p.hasEmail && p.email ? 1 : p.cands.length > 1 ? 1 : p.cands.length ? 2 : 3);
        plan.sort((a, b) => order(a) - order(b));
        markDups();
        render();
      } catch (ex) { out.innerHTML = `<p class="empty">${esc(ex.message)}</p>`; }
    });
  }

  async function loadImport() {
    const host = document.getElementById('tab-import');
    host.innerHTML = `<div class="card"><h3 data-i18n="admin.importTitle">শিক্ষার্থী আমদানি (Excel)</h3>
      <p class="muted">Edufy থেকে শিক্ষার্থীর আইডি, নাম আর বর্ষ Excel ফাইলে ডাউনলোড করে এখানে আপলোড করুন। নমুনা ফাইল: <a href="/campus/assets/IOMBD_Student_Import_Template.xlsx" download>Excel নমুনা ফাইল ডাউনলোড করুন</a> — নমুনা সারি দুটো মুছে আপনার তালিকা লিখুন। শিরোনাম বাংলায় বা ইংরেজিতে লেখা যায় (Edufy ID / আইডি, নাম / Name, বর্ষ / Class — বর্ষের ঘরে ১ম–৫ম বর্ষ অথবা কোরআন ক্লাস)। চাইলে <b>ইমেইল / Email</b> কলামও দিন — ঐচ্ছিক; ফাঁকা থাকলে আগের ইমেইল যেমন আছে থাকবে।</p>
      <p class="muted">চাইলে <b>পাসওয়ার্ড / Password</b> কলামও দিন (ঐচ্ছিক) — নতুন শিক্ষার্থীর এই পাসওয়ার্ড সেট হবে। ঘর ফাঁকা থাকলে অ্যাকাউন্ট হবে পাসওয়ার্ড ছাড়া — সে প্রথম লগইনে নিজে তৈরি করবে। আইডি আগেই থাকলে নাম, বর্ষ ও ইমেইল আপডেট হবে; <b>আগে থেকে সেট করা পাসওয়ার্ডে হাত দেওয়া হবে না</b>। মোবাইল নম্বরের অংশ পাসওয়ার্ড হলে Excel-এ কলামটা <b>Text</b> ফরম্যাটে রাখুন, নইলে শুরুর ০ বাদ পড়ে যেতে পারে।</p>
      <label style="display:flex;gap:.4rem;align-items:center;margin:.3rem 0 .6rem"><input type="checkbox" id="stuSendLogin"> নতুন যোগ হওয়া শিক্ষার্থীদের (যাদের ইমেইল আছে) এখনই লগইন তথ্য ইমেইলে পাঠান</label>
      <div class="row"><input type="file" id="stuFile" accept=".xlsx">
      <button class="btn btn-em btn-sm" id="stuUpload">${window.t('admin.upload')}</button></div>
      <div id="stuResult"></div>
    </div>
    <div class="card"><h3 data-i18n="admin.importSingleTitle">একজন শিক্ষার্থী হাতে তৈরি করুন</h3>
      <p class="muted">${window.t('admin.importSingleNote')}</p>
      <form id="singleStuForm">
        <div class="grid2">
          <div class="field"><label data-i18n="admin.importId">Edufy আইডি</label><input name="id" id="singleStuId" required data-i18n-ph="admin.importIdPh" placeholder="যেমন: S101"></div>
          <div class="field"><label data-i18n="admin.importName">নাম</label><input name="name" required></div>
        </div>
        <div class="grid2">
          <div class="field"><label data-i18n="admin.importYear">বর্ষ</label><select name="year">${bookYearOptions(1)}<option value="quran">কোরআন ক্লাস</option></select></div>
          <div class="field"><label data-i18n="admin.importPw">পাসওয়ার্ড</label><input name="password" id="singleStuPw" autocomplete="off"><p class="muted">${window.t('admin.importPwNote')}</p></div>
        </div>
        <div class="field"><label for="singleStuEmail">ইমেইল <span class="muted">(ঐচ্ছিক)</span></label><input name="email" id="singleStuEmail" type="email" placeholder="name@example.com" autocomplete="off"><p class="muted">দিলে এই ঠিকানায় নোটিশ ও লগইনের তথ্য পাঠানো যাবে। পরে ব্যবহারকারী ট্যাব থেকেও যোগ বা বদলানো যায়।</p></div>
        <label style="display:flex;gap:.4rem;align-items:center;margin:.2rem 0 .6rem"><input type="checkbox" id="singleStuSend" checked> ইমেইল দিলে এখনই লগইন তথ্য (লিংক, আইডি, পাসওয়ার্ড) ইমেইলে পাঠান</label>
        <button class="btn btn-em" type="submit" data-i18n="admin.importCreateBtn">শিক্ষার্থী তৈরি করুন</button>
      </form>
      <div id="singleStuResult"></div>
    </div>`;
    document.getElementById('stuUpload').addEventListener('click', async () => {
      const file = document.getElementById('stuFile').files[0];
      if (!file) { window.toast(window.t('admin.chooseFile'), true); return; }
      const out = document.getElementById('stuResult');
      out.innerHTML = '<p class="muted">' + window.t('admin.uploading') + '</p>';
      const fd = new FormData();
      fd.append('file', file);
      if (document.getElementById('stuSendLogin').checked) fd.append('send_login', '1');
      try {
        const d = await window.apiRaw('/api/admin/users/import', { method: 'POST', body: fd }).then((r) => r.json());
        out.innerHTML = `<div class="card" style="margin-top:12px">
          <h3>${window.t('admin.importDone')}</h3>
          <p>✅ নতুন: <b>${bn(d.added || 0)} জন</b> · আপডেট: <b>${bn(d.updated || 0)} জন</b> · বাদ গেছে: <b>${bn(d.skipped || 0)} সারি</b></p>
          ${d.login_mail ? (d.login_mail.error ? `<p style="color:#8c1d1d">লগইন তথ্যের ইমেইল যায়নি: ${esc(d.login_mail.error)}</p>`
            : `<p>📧 লগইন তথ্য পাঠানো হয়েছে: <b>${bn(d.login_mail.sent)} জন</b>${d.login_mail.no_email ? ` · ইমেইল নেই: ${bn(d.login_mail.no_email)} জন` : ''}${d.login_mail.over_limit ? ` · আজকের সীমা শেষ হওয়ায় বাকি: ${bn(d.login_mail.over_limit)} জন (ব্যবহারকারী ট্যাব থেকে আগামীকাল পাঠান)` : ''}${d.login_mail.failed ? ` · যায়নি: ${bn(d.login_mail.failed)} জন` : ''}</p>`) : ''}
          ${d.errors && d.errors.length ? `<p style="color:#8c1d1d">${d.errors.map(esc).join('<br>')}</p>` : '<p class="muted">কোনো ভুল নেই — নতুন শিক্ষার্থীরা প্রথম লগইনে নিজের পাসওয়ার্ড তৈরি করতে পারবে।</p>'}
        </div>`;
        window.toast(`আমদানি শেষ — নতুন ${bn(d.added || 0)} জন, আপডেট ${bn(d.updated || 0)} জন।`);
      } catch (ex) {
        out.innerHTML = '';
        window.toast(ex.message, true);
      }
    });
    // Single-student creation (mid-year enrolment): the password starts
    // as the Edufy ID and follows it while the admin types — the admin
    // may edit it to any simple password. Only autofill while the password
    // still equals the old ID or is empty, so a password the admin typed
    // is never overwritten. On submit, an empty password means the ID
    // itself is the initial password; the student changes it after first
    // login (student panel's "পাসওয়ার্ড বদলান" card).
    const singleId = document.getElementById('singleStuId');
    const singlePw = document.getElementById('singleStuPw');
    let lastSingleId = '';
    singleId.addEventListener('input', () => {
      const cur = singleId.value.trim();
      if (!singlePw.value || singlePw.value === lastSingleId) singlePw.value = cur;
      lastSingleId = cur;
    });
    initFillEmails(host);
    document.getElementById('singleStuForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const id = String(f.get('id') || '').trim();
      const name = String(f.get('name') || '').trim();
      const yearRaw = f.get('year');
      const year = yearRaw === 'quran' ? 'কোরআন ক্লাস' : window.yearName(Number(yearRaw));
      const password = String(f.get('password') || '').trim() || id;
      const email = String(f.get('email') || '').trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { window.toast('সঠিক ইমেইল দিন (যেমন: name@example.com)।', true); return; }
      const out = document.getElementById('singleStuResult');
      if (!id) { window.toast(window.t('admin.importNeedId'), true); return; }
      if (!name) { window.toast(window.t('admin.importNeedName'), true); return; }
      try {
        await window.api('/api/admin/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, name, role: 'student', year, password, ...(email ? { email } : {}) }) });
        // Login email right away (the password was just set, so it matches).
        let mailLine = '';
        if (email && document.getElementById('singleStuSend').checked) {
          try {
            const r = await window.api('/api/admin/email/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'login', items: [{ id, password }] }) });
            const res = (r.results || [])[0] || {};
            mailLine = res.status === 'sent' ? `<p style="color:#1d6b3a">📧 লগইন তথ্য ${esc(email)}-এ পাঠানো হয়েছে।</p>`
              : `<p style="color:#8c1d1d">📧 লগইন তথ্যের ইমেইল যায়নি (${esc(res.reason === 'limit' ? 'আজকের সীমা শেষ — ব্যবহারকারী ট্যাব থেকে পরে পাঠান' : res.reason || '')})।</p>`;
          } catch (ex) { mailLine = `<p style="color:#8c1d1d">📧 লগইন তথ্যের ইমেইল যায়নি: ${esc(ex.message)}</p>`; }
        }
        out.innerHTML = `<div class="card" style="margin-top:12px">
          <h3>${window.t('admin.importCreated')}</h3>
          <p><b>${esc(id)}</b> — ${esc(name)} (${esc(year)})${email ? ` · ${esc(email)}` : ''}</p>
          <p>${window.t('admin.importInitialPw')}: <b>${esc(password)}</b></p>
          <p class="muted">${window.t('admin.importCreatedNote')}</p>
          ${mailLine}
        </div>`;
        window.toast(window.t('admin.importCreated'));
        ev.target.reset();
        lastSingleId = '';
      } catch (ex) {
        // Duplicate ID: the API refuses it ("এই আইডি ইতিমধ্যে আছে।") and
        // the existing account — including its password — is untouched.
        out.innerHTML = `<p style="color:#8c1d1d">${esc(ex.message)}</p>`;
        window.toast(ex.message, true);
      }
    });
    if (window.applyExamLang) window.applyExamLang();
  }

  // ---------- results tab ----------
  async function loadResultsTab() {
    const host = document.getElementById('tab-results');
    const exams = await window.api('/api/admin/exams');
    host.innerHTML = `<div class="card"><h3 data-i18n="admin.resultsTitle">ফলাফল দেখুন</h3>
      <div class="row"><select id="resExam">${exams.exams.map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join('')}</select>
      <button class="btn btn-em btn-sm" id="resLoad">${window.t('admin.resultsTitle')}</button>
      <a class="btn btn-ghost btn-sm" id="resCsv" href="#">CSV ডাউনলোড</a></div></div>
      <div id="resSheet"></div>`;
    const load = async () => {
      const id = document.getElementById('resExam').value;
      if (!id) return;
      document.getElementById('resCsv').href = `/api/admin/results?examId=${encodeURIComponent(id)}&format=csv`;
      const d = await window.api(`/api/admin/results?examId=${encodeURIComponent(id)}`);
      const sheet = d.sheet;
      document.getElementById('resSheet').innerHTML = sheet.length
        ? `<p class="muted">${esc(d.exam.title)} · সর্বোচ্চ ${bn(d.exam.max_marks)} নম্বর · ${d.exam.published ? 'ফলাফল প্রকাশিত' : 'ফলাফল এখনো প্রকাশ হয়নি'}${d.exam.marks_locked ? ' · 🔒 নম্বর লক করা আছে' : ''}</p>
        <div class="tbl-wrap"><table class="tbl card"><thead><tr><th>শিক্ষার্থী</th><th>অবস্থা</th><th>টিক</th><th>টাইপ</th><th>খাতা</th><th>মোট</th><th>জমা</th><th>খাতা দেখুন</th></tr></thead><tbody>
        ${sheet.map((r) => `<tr><td><b>${esc(r.student_name)}</b><br><span class="muted">${esc(r.student_id)}</span></td>
          <td>${r.status === 'marked' ? 'চিহ্নিত ✓' : r.status === 'submitted' ? 'জমা ✓' : 'পরীক্ষা দিচ্ছে'}</td>
          <td>${bn(r.mcq_got)}</td><td>${bn(r.typed_got)}</td><td>${bn(r.khata_got)}</td>
          <td><b>${bn(r.total_marks)} / ${bn(r.max_marks)}</b></td><td>${fmtDT(r.submitted_at)}</td><td><button class="btn btn-ghost btn-sm" data-script="${esc(r.attempt_id)}">দেখুন</button></td></tr>`).join('')}
        </tbody></table></div><div id="resDetail"></div>`
        : '<p class="empty">এই পরীক্ষায় এখনো কেউ জমা দেয়নি।</p>';
      document.querySelectorAll('#resSheet [data-script]').forEach((b) => b.addEventListener('click', () => openScript(b.dataset.script)));
    };
    // One student's full script for the admin (read-only): every answer, the
    // khata photos, and the marks + comments the teacher gave.
    const statusText = (s) => (s === 'marked' ? 'চিহ্নিত ✓' : s === 'submitted' ? 'জমা ✓' : 'পরীক্ষা দিচ্ছে');
    const typeLabel = (t) => (t === 'mcq' ? 'টিক-মার্ক' : t === 'typed' ? 'টাইপ' : 'খাতা');
    async function openScript(attemptId) {
      const box = document.getElementById('resDetail');
      if (!box) return;
      box.innerHTML = '<p class="muted">খাতা খুলছে…</p>';
      try {
        const d = await window.api(`/api/admin/results/${encodeURIComponent(attemptId)}`);
        const num = (v) => bn(v ?? 0);
        const got = (v) => (v === null || v === undefined ? '—' : num(v));
        box.innerHTML = `<div class="card"><div class="row between"><h3>${esc(d.student.name)} <span class="muted">(${esc(d.student.id)})</span></h3><button class="btn btn-ghost btn-sm" id="resDetailClose">বন্ধ করুন</button></div>
          <p class="muted">${esc(d.exam.title)} · ${statusText(d.attempt.status)} · মোট ${num(d.attempt.total_marks)} নম্বর · জমা ${fmtDT(d.attempt.submitted_at)}${d.exam.marks_locked ? ' · 🔒 নম্বর লক করা আছে (অফিস বদলাতে পারবে)' : ''}</p>
          ${d.detail.map((q, i) => `<div class="qcard"><div class="qhead"><span class="qno">প্রশ্ন ${bn(i + 1)} (${typeLabel(q.type)})</span><span class="qmarks">পেয়েছে ${got(q.got)} / সর্বোচ্চ ${num(q.max_marks)}</span></div>
          <p><b>${esc(q.question)}</b></p>
          ${q.type === 'mcq'
            ? `<p>শিক্ষার্থীর উত্তর: ${esc(q.my_answer)}</p><p class="muted">সঠিক উত্তর: ${esc(q.correct_answer)}</p>`
            : q.type === 'typed'
              ? `<p style="white-space:pre-wrap">${esc(q.my_answer)}</p>`
              : q.photo_url
                ? `<a href="${esc(q.photo_url)}" target="_blank" rel="noopener"><img class="photo-prev" src="${esc(q.photo_url)}" alt="খাতার ছবি"></a>`
                : '<p class="muted">খাতার ছবি দেওয়া হয়নি।</p>'}
          ${q.comment ? `<p class="muted">হুজুরের মন্তব্য: ${esc(q.comment)}</p>` : ''}
          ${q.type !== 'mcq' ? `<div class="grid2">
            <div class="field"><label>নম্বর বদলান (০–${num(q.max_marks)}) — অফিস</label>
              <input type="number" class="adm-marks-in" min="0" max="${q.max_marks}" step="0.5" value="${q.got === null || q.got === undefined ? '' : q.got}" data-aid="${q.answer_id}" data-max="${q.max_marks}"></div>
            <div class="field"><label>মন্তব্য</label>
              <input type="text" class="adm-comment-in" data-aid="${q.answer_id}" value="${esc(q.comment || '')}"></div>
          </div>` : ''}</div>`).join('')}
          <div class="card" style="text-align:center"><button class="btn btn-em" id="resMarksSave" style="width:100%;min-height:52px">নম্বর জমা দিন</button>
          <p class="muted">লক করা পরীক্ষাতেও অফিস নম্বর বদলাতে পারবে। টিক-মার্ক আপনা-আপনি হয়, ওটা এখানে বদলানো যায় না।</p></div>
        </div>`;
        document.getElementById('resDetailClose').addEventListener('click', () => { box.innerHTML = ''; });
        document.getElementById('resMarksSave').addEventListener('click', async () => {
          const marks = [];
          box.querySelectorAll('input.adm-marks-in').forEach((inp) => {
            const commentEl = box.querySelector(`input.adm-comment-in[data-aid="${inp.dataset.aid}"]`);
            marks.push({ answerId: inp.dataset.aid, marks: inp.value === '' ? 0 : Number(inp.value), comment: commentEl ? commentEl.value : '' });
          });
          try {
            const r = await window.api(`/api/admin/results/${encodeURIComponent(attemptId)}/mark`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ marks }) });
            window.toast('নম্বর জমা হয়েছে — মোট ' + bn(r.total_marks) + '।');
            openScript(attemptId); load();
          } catch (ex) { window.toast('জমা হয়নি: ' + ex.message, true); }
        });
        box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (ex) { box.innerHTML = `<p class="empty">${esc(ex.message)}</p>`; }
    }
    document.getElementById('resLoad').addEventListener('click', load);
    if (exams.exams.length) load();
    if (window.applyExamLang) window.applyExamLang();
  }

  // ---------- class results sheet tab ----------
  const SHEET_TYPES = ['মাসিক', 'প্রথম সাময়িক', 'দ্বিতীয় সাময়িক', 'বার্ষিক পরীক্ষা'];
  const MONTH_BN = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  let sheetExams = [];
  let sheetData = null;

  function monthLabel(ym) {
    if (!ym) return '';
    const [y, m] = ym.split('-');
    return `${MONTH_BN[Number(m) - 1] || ''} ${bn(y)}`;
  }
  function sheetTitle(d) {
    return `শ্রেণির ফলাফল — ${d.year} · ${d.type}${d.period ? ' · ' + monthLabel(d.period) : ''}`;
  }
  // Download filenames must be ASCII: Chromium saves a blob download whose
  // `download` name has non-ASCII characters as just "download" (verified in
  // headless Chrome — a Bengali name like ফলাফল-১ম-বর্ষ-মাসিক-২০২৭-০১.csv
  // comes out as "download"). So the filename is transliterated but still
  // carries year + type + period, e.g. folafol-1st-year-masik-2027-01.csv.
  const YEAR_EN = { '১ম বর্ষ': '1st-year', '২য় বর্ষ': '2nd-year', '৩য় বর্ষ': '3rd-year', '৪র্থ বর্ষ': '4th-year', '৫ম বর্ষ': '5th-year' };
  const TYPE_EN = { 'মাসিক': 'masik', 'প্রথম সাময়িক': '1st-term', 'দ্বিতীয় সাময়িক': '2nd-term', 'বার্ষিক পরীক্ষা': 'annual' };
  function sheetFileBase(d) {
    const y = YEAR_EN[d.year] || String(d.year).replace(/[^\w-]+/g, '-');
    const ty = TYPE_EN[d.type] || 'exam';
    return `folafol-${y}-${ty}${d.period ? '-' + d.period : ''}`;
  }
  // One table builder for the on-page view, the print view and the Word file.
  // A failing subject cell carries class "fail" AND an inline red style, so
  // the colour survives printing and Word (which ignore page CSS). The TOTAL
  // column is never coloured — there is no total pass mark. No pass/fail
  // column anywhere: the colour alone conveys below-pass-mark.
  function sheetTableHtml(d) {
    const head = `<tr><th>ক্রমিক</th><th>শিক্ষার্থী</th>${d.exams.map((e) => `<th>${esc(e.subject)}<br><span class="muted">(${bn(e.max_marks)})</span>${e.marks_locked ? '<br><span class="badge badge-closed">🔒 লক</span>' : ''}</th>`).join('')}<th>মোট</th></tr>`;
    const body = d.rows.map((r, i) => `<tr><td>${bn(i + 1)}</td><td><b>${esc(r.student_name)}</b><br><span class="muted">${esc(r.student_id)}</span></td>${r.marks.map((m, j) => {
      const ex = d.exams[j];
      const fail = m !== null && m < ex.pass_marks;
      return `<td${fail ? ' class="fail" style="color:#b3261e;font-weight:700"' : ''}>${m === null ? '—' : bn(m)}</td>`;
    }).join('')}<td><b>${r.total === null ? '—' : bn(r.total)}</b></td></tr>`).join('');
    return `<table class="tbl"><thead>${head}</thead><tbody>${body}</tbody></table>`;
  }
  function sheetLegendHtml(d) {
    const pairs = [...new Map(d.exams.map((e) => [e.max_marks, e.pass_marks])).entries()]
      .map(([mx, pm]) => `${bn(mx)} নম্বরে ${bn(pm)}-এর নিচে`).join(' · ');
    return pairs ? `<p class="muted">লাল নম্বর মানে পাস নম্বরের নিচে (${pairs}) — নম্বর দেখানো আছে, শুধু রঙ দিয়ে বোঝানো হয়েছে।</p>` : '';
  }
  function downloadBlob(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  // CSV: numbers only, no colour (CSV has no colour). UTF-8 BOM so Bengali
  // renders in Excel; digits are ASCII, like the per-exam CSV export.
  function sheetCsv(d) {
    const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['ক্রমিক', 'শিক্ষার্থী আইডি', 'নাম', ...d.exams.map((e) => `${e.subject} (${e.max_marks})`), 'মোট'].map(escCsv).join(',')];
    d.rows.forEach((r, i) => {
      lines.push([i + 1, r.student_id, r.student_name, ...r.marks.map((m) => (m === null ? '—' : m)), r.total === null ? '—' : r.total].map(escCsv).join(','));
    });
    return '\ufeff' + lines.join('\r\n');
  }
  function downloadSheetCsv() {
    if (!sheetData) return;
    downloadBlob(sheetFileBase(sheetData) + '.csv', new Blob([sheetCsv(sheetData)], { type: 'text/csv; charset=utf-8' }));
  }
  function downloadSheetDoc() {
    if (!sheetData) return;
    const d = sheetData;
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="bn"><head><meta charset="utf-8"><title>${esc(sheetTitle(d))}</title><style>body{font-family:sans-serif;color:#1d2b25}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:6px 8px;text-align:left}th{background:#eee}.fail{color:#b3261e;font-weight:700}</style></head><body><h1>${esc(sheetTitle(d))}</h1>${sheetLegendHtml(d)}${sheetTableHtml(d)}</body></html>`;
    downloadBlob(sheetFileBase(d) + '.doc', new Blob(['\ufeff' + html], { type: 'application/msword' }));
  }
  // PDF: a print-friendly view in a hidden iframe; the admin saves it as PDF
  // from the print dialog. Inline red styles + print-color-adjust keep the
  // failing cells red on paper.
  function printSheet() {
    if (!sheetData) return;
    const d = sheetData;
    const doc = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${esc(sheetTitle(d))}</title><style>*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:sans-serif;color:#1d2b25;padding:16px}h1{font-size:18px;margin:0 0 4px}p{margin:0 0 12px;color:#555;font-size:13px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #999;padding:6px 8px;text-align:left}th{background:#eee}.fail{color:#b3261e;font-weight:700}</style></head><body><h1>${esc(sheetTitle(d))}</h1><p>আইওএমবিডি পরীক্ষা · ${new Date().toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric' })}</p>${sheetLegendHtml(d)}${sheetTableHtml(d)}</body></html>`;
    let fr = document.getElementById('sheetPrintFrame');
    if (!fr) {
      fr = document.createElement('iframe');
      fr.id = 'sheetPrintFrame';
      fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      document.body.appendChild(fr);
    }
    fr.srcdoc = doc;
    fr.onload = () => { fr.contentWindow.focus(); fr.contentWindow.print(); };
  }

  async function loadSheetTab() {
    const host = document.getElementById('tab-sheet');
    const exams = await window.api('/api/admin/exams');
    sheetExams = exams.exams || [];
    const years = [...new Set(sheetExams.map((e) => e.year))].sort();
    if (!years.length) years.push('১ম বর্ষ');
    host.innerHTML = `<div class="card"><h3 data-i18n="admin.sheetTitle">শ্রেণির ফলাফল — একসাথে সব বিষয়</h3>
      <p class="muted">বর্ষ, পরীক্ষার ধরণ আর পর্ব বেছে নিলে ওই শ্রেণির সব শিক্ষার্থীর সব বিষয়ের নম্বর একসাথে এক টেবিলে দেখা যাবে। পরীক্ষা না দিলে “—” দেখাবে (শূন্য নয়)। পাস/ফেলের আলাদা কলাম নেই — পাস নম্বরের নিচের নম্বর লাল রঙে দেখানো হয়।</p>
      <div class="row">
        <select id="sheetYear">${years.map((y) => `<option>${esc(y)}</option>`).join('')}</select>
        <select id="sheetType">${SHEET_TYPES.map((t) => `<option>${t}</option>`).join('')}</select>
        <select id="sheetPeriod"></select>
        <button class="btn btn-em btn-sm" id="sheetLoad">${window.t('admin.resultsTitle')}</button>
      </div></div>
      <div id="sheetOut"></div>`;
    const rebuildPeriods = () => {
      const year = document.getElementById('sheetYear').value;
      const type = document.getElementById('sheetType').value;
      const sel = document.getElementById('sheetPeriod');
      if (type === 'মাসিক') {
        const months = [...new Set(sheetExams.filter((e) => e.year === year && e.type === type).map((e) => String(e.start_at).slice(0, 7)))].sort();
        sel.innerHTML = months.length
          ? months.map((m) => `<option value="${m}">${monthLabel(m)}</option>`).join('')
          : '<option value="">(এই বর্ষে কোনো মাসিক পরীক্ষা নেই)</option>';
      } else {
        sel.innerHTML = '<option value="">সব পরীক্ষা (এক পর্ব)</option>';
      }
    };
    document.getElementById('sheetYear').addEventListener('change', rebuildPeriods);
    document.getElementById('sheetType').addEventListener('change', rebuildPeriods);
    rebuildPeriods();
    document.getElementById('sheetLoad').addEventListener('click', async () => {
      const year = document.getElementById('sheetYear').value;
      const type = document.getElementById('sheetType').value;
      const period = document.getElementById('sheetPeriod').value;
      const out = document.getElementById('sheetOut');
      try {
        const q = new URLSearchParams({ year, type });
        if (period) q.set('period', period);
        const d = await window.api('/api/admin/results/sheet?' + q.toString());
        sheetData = d;
        if (!d.exams.length) {
          out.innerHTML = '<p class="empty">এই পর্বে কোনো পরীক্ষা নেই — অফিস থেকে পরীক্ষা তৈরি করুন।</p>';
          return;
        }
        out.innerHTML = `<div class="card">
          <div class="row between"><h3>${esc(sheetTitle(d))}</h3>
          <span class="muted">${bn(d.students.length)} জন শিক্ষার্থী · ${bn(d.exams.length)}টি বিষয়</span></div>
          ${sheetLegendHtml(d)}
          <div class="sheet-wrap">${sheetTableHtml(d)}</div>
          <div class="row">
            <button class="btn btn-em btn-sm" id="sheetCsvBtn">Excel ডাউনলোড (CSV)</button>
            <button class="btn btn-ghost btn-sm" id="sheetPdfBtn">PDF ডাউনলোড (প্রিন্ট)</button>
            <button class="btn btn-ghost btn-sm" id="sheetDocBtn">Word ডাউনলোড (.doc)</button>
            <button class="btn btn-ghost btn-sm" id="sheetLockBtn">🔒 এই পর্বের সব পরীক্ষা লক করুন</button>
            <button class="btn btn-ghost btn-sm" id="sheetUnlockBtn">🔓 সব লক খুলুন</button>
          </div>
          <p class="muted">CSV-তে রঙ থাকে না (শুধু নম্বর); PDF আর Word-এ লাল নম্বর লালই থাকবে। লক করলে হুজুররা নম্বর দেখতে পারবেন, কিন্তু বদলাতে পারবেন না — শুধু অফিস বদলাতে পারবে।</p>
        </div>`;
        document.getElementById('sheetCsvBtn').addEventListener('click', downloadSheetCsv);
        document.getElementById('sheetPdfBtn').addEventListener('click', printSheet);
        document.getElementById('sheetDocBtn').addEventListener('click', downloadSheetDoc);
        const lockRound = async (locked) => {
          for (const ex of d.exams) {
            await window.api(`/api/admin/exams/${encodeURIComponent(ex.id)}/lock`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locked }) });
          }
          window.toast(locked ? 'এই পর্বের সব পরীক্ষার নম্বর লক করা হয়েছে।' : 'এই পর্বের সব পরীক্ষার লক খোলা হয়েছে।');
          document.getElementById('sheetLoad').click();
        };
        document.getElementById('sheetLockBtn').addEventListener('click', () => lockRound(true));
        document.getElementById('sheetUnlockBtn').addEventListener('click', () => lockRound(false));
      } catch (ex) { window.toast(ex.message, true); }
    });
    if (window.applyExamLang) window.applyExamLang();
  }

  // ---------- books tab (PDF downloads, Google Drive links only) ----------
  // Books stay in Google Drive — the app stores only the link (normalised
  // to the direct-download form uc?export=download&id=...). No file is
  // uploaded to the server, no cover image. Students see only their own
  // year's books; teachers see nothing (no access — Nazrin, 2026-12-05).
  // Add one by one here, or import
  // many at once from Excel (বইয়ের নাম, বর্ষ, Drive লিংক).
  let editingBookId = null;

  function bookYearOptions(selected) {
    return window.YEAR_NAMES.map((n, i) => `<option value="${i + 1}" ${i + 1 === selected ? 'selected' : ''}>${n}</option>`).join('');
  }

  async function loadBooksTab() {
    const host = document.getElementById('tab-books');
    const d = await window.api('/api/admin/books');
    const books = d.books || [];
    // Same two sections the students see (window.splitBooks), year by year;
    // the first book of a section carries the section's heading row.
    const listed = [...new Set(books.map((b) => b.year))].flatMap((y) => {
      const { main, sharah } = window.splitBooks(books.filter((b) => b.year === y));
      return [[window.t('common.booksMain'), main], [window.t('common.booksSharah'), sharah]]
        .flatMap(([section, list]) => list.map((b, i) => (i ? b : { ...b, section })));
    });
    host.innerHTML = `<div class="card"><h3 data-i18n="admin.booksTitle">নতুন বই যোগ করুন</h3>
      <p class="muted">বই Google Drive-এ থাকে — এখানে শুধু বইয়ের নাম, বর্ষ আর Drive-এর লিংক দিন। লিংক যেকোনো রকমের হতে পারে (শেয়ার লিংক, open?id= লিংক, বা শুধু ফাইলের আইডি) — অ্যাপ নিজে থেকে সরাসরি ডাউনলোডের লিংকে বদলে নেবে। বইয়ের ছবি লাগবে না — শুধু নাম আর ডাউনলোড বোতাম দেখাবে।</p>
      <form id="bookForm">
        <div class="grid2">
          <div class="field"><label>বইয়ের নাম</label><input name="title" required placeholder="যেমন: কাফিয়া"></div>
          <div class="field"><label>বর্ষ</label><select name="year">${bookYearOptions(1)}</select></div>
        </div>
        <div class="field"><label>Google Drive লিংক</label><input name="drive_link" required placeholder="যেমন: https://drive.google.com/file/d/XXXX/view?usp=sharing"></div>
        <div class="field"><label>ক্রম (ঐচ্ছিক — ছোট সংখ্যার বই আগে দেখাবে)</label><input name="sort_order" type="number" value="0" style="width:110px"></div>
        <div class="row">
          <button class="btn btn-em" type="submit" id="bookSubmit" data-i18n="admin.bookAdd">বই যোগ করুন</button>
          <button class="btn btn-ghost" type="button" id="bookCancel" hidden data-i18n="admin.cancel">বাতিল</button>
        </div>
      </form></div>
      <div class="card"><h3 data-i18n="admin.booksImportTitle">Excel দিয়ে অনেক বই একসাথে বসান</h3>
        <p class="muted">নমুনা ফাইল: <a href="/campus/assets/IOMBD_Book_Import_Template.xlsx" download>Excel নমুনা ফাইল ডাউনলোড করুন</a> — নমুনা সারি দুটো মুছে আপনার তালিকা লিখুন (বইয়ের নাম, বর্ষ, Drive লিংক)। একই নাম+বর্ষের বই আগেই থাকলে শুধু তার লিংক আপডেট হবে — দুবার হবে না।</p>
        <div class="row"><input type="file" id="bookFile" accept=".xlsx">
        <button class="btn btn-em btn-sm" id="bookUpload">${window.t('admin.upload')}</button></div>
        <div id="bookImportResult"></div>
      </div>
      ${books.length ? `<div class="card"><div class="row"><label>শ্রেণী</label>
        <select id="bookYearFilter"><option value="">সব বর্ষ</option>${window.YEAR_NAMES.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('')}</select>
        <span class="muted" id="bookCount">${bn(books.length)}টি বই</span></div></div>
      <div class="tbl-wrap"><table class="tbl card"><thead><tr><th>বই</th><th>বর্ষ</th><th>ডাউনলোড লিংক</th><th></th></tr></thead><tbody>
        ${listed.map((b) => `${b.section ? `<tr class="book-sec" data-year="${b.year}" data-section><td colspan="4"><b>${esc(b.year_name)} — ${b.section}</b></td></tr>` : ''}<tr data-year="${b.year}"><td><b>${esc(b.title)}</b></td><td>${esc(b.year_name)}</td>
        <td><a href="${esc(b.download_url || b.drive_link)}" target="_blank" rel="noopener">ডাউনলোড লিংক</a></td>
        <td><button class="btn btn-ghost btn-sm" data-edit-book="${b.id}">${window.t('admin.edit')}</button>
        <button class="btn btn-ghost btn-sm" data-del-book="${b.id}" style="color:#8c1d1d">${window.t('admin.delete')}</button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">' + window.t('admin.noBooks') + '</p>'}`;

    // Year filter for the books list (client-side; the add form above is untouched).
    const bookYearFilter = document.getElementById('bookYearFilter');
    if (bookYearFilter) {
      bookYearFilter.addEventListener('change', () => {
        const y = bookYearFilter.value;
        let shown = 0;
        host.querySelectorAll('tr[data-year]').forEach((tr) => {
          const ok = !y || tr.dataset.year === y;
          tr.style.display = ok ? '' : 'none';
          if (ok && !('section' in tr.dataset)) shown += 1;
        });
        const c = document.getElementById('bookCount');
        if (c) c.textContent = `${bn(shown)}টি বই`;
      });
    }

    const form = document.getElementById('bookForm');
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const payload = {
        title: f.get('title'),
        year: Number(f.get('year')),
        drive_link: f.get('drive_link'),
        sort_order: Number(f.get('sort_order') || 0),
      };
      try {
        if (editingBookId) {
          await window.api(`/api/admin/books/${editingBookId}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
          window.toast(window.t('admin.bookEdited'));
        } else {
          await window.api('/api/admin/books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
          window.toast(window.t('admin.bookAdded'));
        }
        editingBookId = null;
        loadBooksTab();
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.getElementById('bookCancel').addEventListener('click', () => {
      editingBookId = null;
      loadBooksTab();
    });
    document.getElementById('bookUpload').addEventListener('click', async () => {
      const file = document.getElementById('bookFile').files[0];
      if (!file) { window.toast(window.t('admin.chooseFile'), true); return; }
      const out = document.getElementById('bookImportResult');
      out.innerHTML = '<p class="muted">' + window.t('admin.uploading') + '</p>';
      const fd = new FormData();
      fd.append('file', file);
      try {
        const r = await window.apiRaw('/api/admin/books/import', { method: 'POST', body: fd }).then((x) => x.json());
        const resultHtml = `<div class="card" style="margin-top:12px">
          <h3>${window.t('admin.importDone')}</h3>
          <p>✅ নতুন: <b>${bn(r.added || 0)}টি</b> · আপডেট: <b>${bn(r.updated || 0)}টি</b> · বাদ গেছে: <b>${bn(r.skipped || 0)} সারি</b></p>
          ${r.errors && r.errors.length ? `<p style="color:#8c1d1d">${r.errors.map(esc).join('<br>')}</p>` : '<p class="muted">' + window.t('admin.noErrors') + '</p>'}
        </div>`;
        out.innerHTML = resultHtml;
        window.toast(`আমদানি শেষ — নতুন ${bn(r.added || 0)}টি, আপডেট ${bn(r.updated || 0)}টি।`);
        // Refresh the table, but keep the import result visible: the
        // re-render rebuilds the whole tab (including an empty result
        // box), so restore the result into the fresh box afterwards.
        await loadBooksTab();
        const fresh = document.getElementById('bookImportResult');
        if (fresh) fresh.innerHTML = resultHtml;
      } catch (ex) {
        out.innerHTML = '';
        window.toast(ex.message, true);
      }
    });
    host.querySelectorAll('[data-edit-book]').forEach((b) => b.addEventListener('click', () => {
      const book = books.find((x) => x.id === b.dataset.editBook);
      if (!book) return;
      editingBookId = book.id;
      form.title.value = book.title;
      form.year.value = String(book.year);
      form.drive_link.value = book.drive_link;
      form.sort_order.value = book.sort_order ?? 0;
      document.getElementById('bookSubmit').textContent = window.t('admin.bookEdit');
      document.getElementById('bookCancel').hidden = false;
      form.scrollIntoView({ behavior: 'smooth' });
    }));
    host.querySelectorAll('[data-del-book]').forEach((b) => b.addEventListener('click', async () => {
      const book = books.find((x) => x.id === b.dataset.delBook);
      if (!(await confirmModal(`‘${book ? book.title : ''}’ বইটি মুছবেন তো? Drive-এর আসল ফাইল মোছা হবে না — শুধু এখান থেকে লিংকটা যাবে।`, 'মুছুন'))) return;
      try {
        await window.api(`/api/admin/books/${b.dataset.delBook}`, { method: 'DELETE' });
        window.toast(window.t('admin.bookDeleted'));
        loadBooksTab();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    if (window.applyExamLang) window.applyExamLang();
  }

  // ---------- recordings tab (class recordings, YouTube links only) ----------
  // The office picks the BOOK and the DATE, then pastes that day's YouTube
  // link. Students see only their own year's recordings; teachers see
  // nothing (no access — Nazrin, 2026-12-05). Add one by one here, or
  // import many at once from Excel (কিতাব, বর্ষ, তারিখ, YouTube লিংক).
  let editingRecId = null;

  async function loadRecordingsTab() {
    const host = document.getElementById('tab-recordings');
    const [d, tu] = await Promise.all([window.api('/api/admin/recordings'), window.api('/api/admin/users?role=teacher')]);
    const recs = d.recordings || [];
    const teachers = (tu.users || []).filter((u) => u.role === 'teacher');
    const bookNames = [...new Set(recs.map((r) => r.book))].sort();
    host.innerHTML = `<div class="card"><h3 data-i18n="admin.recTitle">নতুন রেকর্ড যোগ করুন</h3>
      <p class="muted">কিতাব আর ক্লাসের তারিখ বেছে নিন, তারপর ওই দিনের ক্লাসের YouTube লিংক দিন। ছাত্ররা নিজের বর্ষের রেকর্ড দেখবে — কিতাব বেছে নিলে ওই কিতাবের সব তারিখের রেকর্ড আসবে, প্রত্যেক তারিখের পাশে “রেকর্ড দেখুন” বোতাম থাকবে।</p>
      <form id="recForm">
        <div class="grid2">
          <div class="field"><label data-i18n="admin.recBook">কিতাব</label>
            <input name="book" list="recBookList" required placeholder="যেমন: কাফিয়া">
            <datalist id="recBookList">${bookNames.map((b) => `<option value="${esc(b)}">`).join('')}</datalist></div>
          <div class="field"><label>বর্ষ</label><select name="year">${bookYearOptions(1)}</select></div>
        </div>
        <div class="grid2">
          <div class="field"><label data-i18n="admin.recDate">ক্লাসের তারিখ</label><input type="date" name="class_date" required></div>
          <div class="field"><label>ক্রম (ঐচ্ছিক — ছোট সংখ্যার রেকর্ড আগে দেখাবে)</label><input name="sort_order" type="number" value="0" style="width:110px"></div>
        </div>
        <div class="field"><label data-i18n="admin.recLink">YouTube লিংক</label><input name="youtube_link" required placeholder="যেমন: https://www.youtube.com/watch?v=XXXXXXXXXXX"></div>
        <div class="field"><label data-i18n="admin.recTeacher">শিক্ষক (ঐচ্ছিক)</label>
          <select name="teacher_id"><option value="">— ${window.t('admin.recNoTeacher')} —</option>${teachers.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.id)})</option>`).join('')}</select>
          <p class="hint">${window.t('admin.recTeacherHint')}</p></div>
        <div class="row">
          <button class="btn btn-em" type="submit" id="recSubmit" data-i18n="admin.recAdd">রেকর্ড যোগ করুন</button>
          <button class="btn btn-ghost" type="button" id="recCancel" hidden data-i18n="admin.cancel">বাতিল</button>
        </div>
      </form></div>
      <div class="card"><h3 data-i18n="admin.recImportTitle">Excel দিয়ে অনেক রেকর্ড একসাথে বসান</h3>
        <p class="muted">নমুনা ফাইল: <a href="/campus/assets/IOMBD_Recording_Import_Template.xlsx" download>Excel নমুনা ফাইল ডাউনলোড করুন</a> — নমুনা সারি দুটো মুছে আপনার তালিকা লিখুন (কিতাব, বর্ষ, তারিখ, YouTube লিংক)। একই কিতাব+বর্ষ+তারিখের রেকর্ড আগেই থাকলে শুধু তার লিংক আপডেট হবে — দুবার হবে না।</p>
        <div class="row"><input type="file" id="recFile" accept=".xlsx">
        <button class="btn btn-em btn-sm" id="recUpload">${window.t('admin.upload')}</button></div>
        <div id="recImportResult"></div>
      </div>
      ${recs.length ? `<div class="card"><div class="row"><label>শ্রেণী</label>
        <select id="recYearFilter"><option value="">সব বর্ষ</option>${window.YEAR_NAMES.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('')}</select>
        <span class="muted" id="recCount">${bn(recs.length)}টি রেকর্ড</span></div></div>
      <div class="tbl-wrap"><table class="tbl card"><thead><tr><th>কিতাব</th><th>বর্ষ</th><th>তারিখ</th><th>শিক্ষক</th><th>লিংক</th><th></th></tr></thead><tbody>
        ${recs.map((r) => `<tr data-year="${r.year}"><td><b>${esc(r.book)}</b></td><td>${esc(r.year_name)}</td>
        <td>${esc(window.fmtDay(r.class_date + 'T00:00:00Z'))}</td>
        <td>${r.teacher_name ? esc(r.teacher_name) : '<span class="muted">—</span>'}</td>
        <td><a href="${esc(r.youtube_link)}" target="_blank" rel="noopener">রেকর্ড দেখুন</a></td>
        <td><button class="btn btn-ghost btn-sm" data-edit-rec="${r.id}">${window.t('admin.edit')}</button>
        <button class="btn btn-ghost btn-sm" data-del-rec="${r.id}" style="color:#8c1d1d">${window.t('admin.delete')}</button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">' + window.t('admin.noRecs') + '</p>'}`;

    // Year filter for the recordings list (client-side; the add form above is untouched).
    const recYearFilter = document.getElementById('recYearFilter');
    if (recYearFilter) {
      recYearFilter.addEventListener('change', () => {
        const y = recYearFilter.value;
        let shown = 0;
        host.querySelectorAll('tr[data-year]').forEach((tr) => {
          const ok = !y || tr.dataset.year === y;
          tr.style.display = ok ? '' : 'none';
          if (ok) shown += 1;
        });
        const c = document.getElementById('recCount');
        if (c) c.textContent = `${bn(shown)}টি রেকর্ড`;
      });
    }

    const form = document.getElementById('recForm');
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const payload = {
        book: f.get('book'),
        year: Number(f.get('year')),
        class_date: f.get('class_date'),
        youtube_link: f.get('youtube_link'),
        teacher_id: f.get('teacher_id') || null,
        sort_order: Number(f.get('sort_order') || 0),
      };
      try {
        if (editingRecId) {
          await window.api(`/api/admin/recordings/${editingRecId}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
          window.toast(window.t('admin.recEdited'));
        } else {
          await window.api('/api/admin/recordings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
          window.toast(window.t('admin.recAdded'));
        }
        editingRecId = null;
        loadRecordingsTab();
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.getElementById('recCancel').addEventListener('click', () => {
      editingRecId = null;
      loadRecordingsTab();
    });
    document.getElementById('recUpload').addEventListener('click', async () => {
      const file = document.getElementById('recFile').files[0];
      if (!file) { window.toast(window.t('admin.chooseFile'), true); return; }
      const out = document.getElementById('recImportResult');
      out.innerHTML = '<p class="muted">' + window.t('admin.uploading') + '</p>';
      const fd = new FormData();
      fd.append('file', file);
      try {
        const r = await window.apiRaw('/api/admin/recordings/import', { method: 'POST', body: fd }).then((x) => x.json());
        const resultHtml = `<div class="card" style="margin-top:12px">
          <h3>${window.t('admin.importDone')}</h3>
          <p>✅ নতুন: <b>${bn(r.added || 0)}টি</b> · আপডেট: <b>${bn(r.updated || 0)}টি</b> · বাদ গেছে: <b>${bn(r.skipped || 0)} সারি</b></p>
          ${r.errors && r.errors.length ? `<p style="color:#8c1d1d">${r.errors.map(esc).join('<br>')}</p>` : '<p class="muted">' + window.t('admin.noErrors') + '</p>'}
        </div>`;
        out.innerHTML = resultHtml;
        window.toast(`আমদানি শেষ — নতুন ${bn(r.added || 0)}টি, আপডেট ${bn(r.updated || 0)}টি।`);
        // Refresh the table, but keep the import result visible: the
        // re-render rebuilds the whole tab (including an empty result
        // box), so restore the result into the fresh box afterwards.
        await loadRecordingsTab();
        const fresh = document.getElementById('recImportResult');
        if (fresh) fresh.innerHTML = resultHtml;
      } catch (ex) {
        out.innerHTML = '';
        window.toast(ex.message, true);
      }
    });
    host.querySelectorAll('[data-edit-rec]').forEach((b) => b.addEventListener('click', () => {
      const rec = recs.find((x) => x.id === b.dataset.editRec);
      if (!rec) return;
      editingRecId = rec.id;
      form.book.value = rec.book;
      form.year.value = String(rec.year);
      form.class_date.value = rec.class_date;
      form.youtube_link.value = rec.youtube_link;
      form.teacher_id.value = rec.teacher_id || '';
      form.sort_order.value = rec.sort_order ?? 0;
      document.getElementById('recSubmit').textContent = window.t('admin.recEdit');
      document.getElementById('recCancel').hidden = false;
      form.scrollIntoView({ behavior: 'smooth' });
    }));
    host.querySelectorAll('[data-del-rec]').forEach((b) => b.addEventListener('click', async () => {
      const rec = recs.find((x) => x.id === b.dataset.delRec);
      if (!(await confirmModal(`‘${rec ? rec.book : ''}’ (${rec ? rec.class_date : ''})-এর রেকর্ডটি মুছবেন তো? YouTube-এর আসল ভিডিও মোছা হবে না — শুধু এখান থেকে লিংকটা যাবে।`, 'মুছুন'))) return;
      try {
        await window.api(`/api/admin/recordings/${b.dataset.delRec}`, { method: 'DELETE' });
        window.toast(window.t('admin.recDeleted'));
        loadRecordingsTab();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    if (window.applyExamLang) window.applyExamLang();
  }

  // ---------- book orders tab (memos made in the book shop) ----------
  // Every memo a customer makes on /book-shop/ is saved, sent on WhatsApp or
  // not. A memo is not a payment: the office checks the advance and sets the
  // status here by hand.
  const ORDER_STATUS = [['new', 'নতুন', 'badge-gold'], ['advance', 'Advance পেয়েছি', 'badge-open'], ['sent', 'পাঠানো হয়েছে', 'badge-done'], ['done', 'সম্পন্ন', 'badge-done'], ['cancelled', 'বাতিল', 'badge-closed']];
  let ordFilter = { q: '', status: '' };
  let ordList = [];
  let ordSeq = 0; // a slow old answer never replaces a newer one
  function orderCardHtml(o) {
    const st = ORDER_STATUS.find((s) => s[0] === o.status) || ORDER_STATUS[0];
    const known = o.delivery !== null && o.delivery !== undefined;
    const total = o.books_total + (known ? o.delivery : 0);
    const left = total - (o.advance || 0);
    let wa = o.phone.replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/\D/g, '');
    if (/^01\d{9}$/.test(wa)) wa = '88' + wa; else if (o.country === 'IN' && /^\d{10}$/.test(wa)) wa = '91' + wa;
    return `<div class="card" data-order="${esc(o.id)}">
      <div class="row between"><div><h3>${esc(o.name)}</h3><span class="muted">${esc(o.memo_no)} · ${esc(window.fmtDT(o.created_at))}</span></div><span class="badge ${st[2]}">${st[1]}</span></div>
      <p>📞 <a href="tel:${esc(wa.length > 10 ? '+' + wa : wa)}">${esc(o.phone)}</a> · <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>${o.same_phone > 1 ? ` · <span class="muted">এই নম্বরে মোট ${bn(o.same_phone)}টি মেমো</span>` : ''}</p>
      <p>${o.place.map(esc).join('<br>')}</p>
      <p><b>${bn(o.qty)}টি বই — ৳${bn(o.books_total)}</b></p>
        <ol style="margin:4px 0;padding-left:1.4em">${o.items.map((i) => `<li>${esc(i.name)} — ${bn(i.qty)} × ৳${bn(i.price)} = ৳${bn(i.qty * i.price)}</li>`).join('')}</ol>
      <p>${known ? `ডেলিভারি ও প্যাকেজিং ৳${bn(o.delivery)} · <b>সর্বমোট ৳${bn(total)}</b>` : '<b>ডেলিভারি চার্জ অফিস জানাবে</b>'}${o.advance ? `<br>Advance ৳${bn(o.advance)} বাদে বাকি <b>৳${bn(Math.max(0, left))}</b>${known ? '' : ' (ডেলিভারি ছাড়া)'}` : ''}</p>
      <div class="row"><button class="btn btn-em btn-sm" type="button" data-order-memo>🧾 মেমো দেখুন ও প্রিন্ট করুন</button><button class="btn btn-ghost btn-sm" type="button" data-order-del style="margin-left:auto;color:#b3261e;border-color:#b3261e">🗑️ ডিলিট</button></div>
      <div class="field"><label>অর্ডারের অবস্থা<select data-order-status>${ORDER_STATUS.map((s) => `<option value="${s[0]}"${s[0] === o.status ? ' selected' : ''}>${s[1]}</option>`).join('')}</select></label></div>
    </div>`;
  }
  // The same memo the customer got, to download or print and put on the parcel.
  async function openOrderMemo(o) {
    const no = o.memo_no, sum = o.books_total, known = o.delivery !== null && o.delivery !== undefined;
    const dlg = document.createElement('dialog');
    dlg.className = 'ord-memo'; dlg.setAttribute('aria-label', 'মেমো ' + no);
    dlg.style.cssText = 'padding:0;border:0;border-radius:14px;width:min(640px,94vw);max-height:92vh;background:#f5efdd;color:#1d2b25';
    dlg.innerHTML = `<div class="row" style="position:sticky;top:0;z-index:1;background:#f5efdd;padding:12px;gap:8px;border-bottom:1px solid #d9d2bd">
        <button class="btn btn-em btn-sm" type="button" data-m="dl" disabled>⬇️ ডাউনলোড</button>
        <button class="btn btn-gold btn-sm" type="button" data-m="pr" disabled>🖨️ প্রিন্ট</button>
        <button class="btn btn-ghost btn-sm" type="button" data-m="x" style="margin-left:auto;color:#0b3d2e;border-color:#0b3d2e">বন্ধ করুন</button></div>
      <p class="empty">মেমো তৈরি হচ্ছে…</p>`;
    document.body.appendChild(dlg);
    let url = '', blob = null;
    dlg.addEventListener('close', () => { if (url) setTimeout(() => URL.revokeObjectURL(url), 60000); dlg.remove(); });
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]');
      if (e.target === dlg || (b && b.dataset.m === 'x')) dlg.close();
      else if (b && b.dataset.m === 'dl') window.OrderMemo.download(blob, no);
      else if (b && b.dataset.m === 'pr') printOrderMemo(url, no);
    });
    dlg.showModal();
    try {
      blob = await window.OrderMemo.toPng({
        no, date: bn(no.slice(7, 9) + '/' + no.slice(5, 7) + '/20' + no.slice(3, 5)), // BK-YYMMDD-…
        name: o.name, phone: o.phone, place: o.place, dist: o.district || '', india: o.country === 'IN',
        lines: o.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price, sum: i.qty * i.price })),
        sum, deliv: known ? { charge: o.delivery } : null, advance: o.advance || 0,
      });
      if (!dlg.isConnected) return;
      url = URL.createObjectURL(blob);
      const im = new Image(); im.src = url; im.alt = 'মেমো ' + no; im.style.cssText = 'display:block;width:100%;height:auto';
      dlg.querySelector('.empty').replaceWith(im);
      dlg.querySelectorAll('[data-m]').forEach((b) => { b.disabled = false; });
    } catch (ex) { const p = dlg.querySelector('.empty'); if (p) p.textContent = 'মেমো তৈরি করা যায়নি — আবার চেষ্টা করুন।'; }
  }
  async function deleteOrder(btn, o) {
    if (!(await confirmModal(`এই মেমোটি একেবারে মুছে যাবে, আর ফেরত আনা যাবে না।\n\n${o.name}\nমেমো নং: ${o.memo_no}\n\nমুছবেন?`, 'মুছুন'))) return;
    btn.disabled = true;
    try {
      await window.api('/api/admin/book-orders/' + encodeURIComponent(o.id), { method: 'DELETE' });
      window.toast('মেমো মুছে ফেলা হয়েছে: ' + o.memo_no);
      loadOrders(false);
    } catch (ex) { window.toast(ex.message, true); btn.disabled = false; }
  }
  // ---- a memo the office makes itself ----
  // Books, prices and the delivery charge come from the book shop page, so a
  // price is changed in one place only. A customer's WhatsApp memo can be
  // pasted: it fills the whole form and keeps its own number and prices.
  const enDigits = (s) => String(s || '').replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  let noBooks = null, noMemoNo = '', noDelivTyped = false;
  function parseMemoText(raw) {
    const txt = raw.replace(/\*/g, '').replace(/\r/g, '').normalize('NFC').split('\n').map((l) => l.trim());
    const after = (label) => { const l = txt.find((x) => x.startsWith(label)); return l ? l.slice(l.indexOf(':') + 1).trim() : ''; };
    const taka = (label) => { const m = /৳\s*([\d০-৯]+)/.exec(after(label)); return m ? Number(enDigits(m[1])) : null; };
    const items = [];
    txt.forEach((l) => {
      const m = /^[\d০-৯]+\.\s*(.+?)\s*[—–-]\s*([\d০-৯]+)\s*টি\s*[×x]\s*৳\s*([\d০-৯]+)/.exec(l);
      if (m) items.push({ name: m[1], qty: Number(enDigits(m[2])), price: Number(enDigits(m[3])) });
    });
    const pi = txt.findIndex((l) => l.startsWith('মোবাইল:')), place = [];
    for (let i = pi + 1; pi >= 0 && i < txt.length && txt[i] && !/^[\d০-৯]+\./.test(txt[i]); i++) place.push(txt[i]);
    const no = /BK-\d{6}-\d{6}/.exec(raw);
    return { no: no ? no[0] : '', name: after('নাম:'), phone: after('মোবাইল:'), place, items, delivery: taka('ডেলিভারি'), advance: taka('Advance') };
  }
  const noRow = (b, extra) => `<div class="row" data-nb style="border-top:1px solid #d9d2bd;padding:6px 0;flex-wrap:nowrap">
    ${extra ? `<input data-nn aria-label="বইয়ের নাম" placeholder="বইয়ের নাম" maxlength="200" value="${esc(b.name)}" style="flex:1;min-width:0;padding:8px;font:inherit">` : `<span data-nn style="flex:1;min-width:0">${esc(b.name)}</span>`}
    <label>৳<input data-np type="number" min="1" max="100000" value="${b.price || ''}" aria-label="দাম" style="width:84px;padding:8px;font:inherit"></label>
    <label>×<input data-nq type="number" min="0" max="50" value="${b.qty || ''}" placeholder="০" aria-label="কয়টি" style="width:64px;padding:8px;font:inherit"></label></div>`;
  async function openNewOrder() {
    const box = document.getElementById('ordNewBox');
    if (!box.hidden) { box.scrollIntoView({ behavior: 'smooth' }); return; }
    box.hidden = false; box.innerHTML = '<p class="empty">বইয়ের তালিকা আসছে…</p>';
    try {
      const r = await fetch('/book-shop/');
      noBooks = r.ok ? window.OrderMemo.readBooks(new DOMParser().parseFromString(await r.text(), 'text/html')) : [];
    } catch { noBooks = []; }
    if (!noBooks.length) { box.innerHTML = ''; box.hidden = true; window.toast('বইয়ের তালিকা আনা যায়নি — আবার চেষ্টা করুন।', true); return; }
    noMemoNo = ''; noDelivTyped = false;
    let year = null;
    box.innerHTML = `<form class="card" id="noForm" novalidate><h3>➕ নতুন মেমো</h3>
      <details><summary><b>WhatsApp-এ আসা মেমো পেস্ট করে পূরণ করুন</b></summary>
        <div class="field"><label>গ্রাহকের পাঠানো মেমোর পুরো লেখা<textarea id="noPaste" rows="5"></textarea></label></div>
        <button class="btn btn-ghost btn-sm" type="button" id="noFill" style="color:#0b3d2e;border-color:#0b3d2e">ফর্ম পূরণ করুন</button></details>
      <p class="muted" id="noInfo" role="status"></p>
      <div class="grid2">
        <div class="field"><label>নাম<input id="noName" maxlength="80"></label></div>
        <div class="field"><label>মোবাইল নম্বর<input id="noPhone" type="tel" maxlength="20"></label></div>
        <div class="field"><label>দেশ<select id="noCountry"><option value="BD">বাংলাদেশ</option><option value="IN">ভারত (India)</option></select></label></div>
        <div class="field" id="noDistBox"><label>জেলা<select id="noDist"><option value="">— জেলা বেছে নিন —</option>${window.OrderMemo.DISTRICTS.map((d) => `<option>${esc(d)}</option>`).join('')}</select></label></div>
      </div>
      <div class="field"><label>পূর্ণ ঠিকানা<textarea id="noAddr" rows="3" maxlength="900"></textarea></label></div>
      <h4>বই বেছে নিন — কয়টি লাগবে লিখুন</h4>
      <div class="field"><label>বই খুঁজুন<input id="noFind" type="search" placeholder="বইয়ের নাম"></label></div>
      <div id="noBooks" style="max-height:380px;overflow:auto;padding-right:6px">${noBooks.map((b) => { const h = b.year !== year ? `<h4 data-ny style="margin:12px 0 4px">${esc(b.year)}</h4>` : ''; year = b.year; return h + noRow(b).replace('data-nb', `data-nb="${esc(b.id)}"`); }).join('')}</div>
      <div id="noExtra"></div>
      <button class="btn btn-ghost btn-sm" type="button" id="noAdd" style="color:#0b3d2e;border-color:#0b3d2e;margin:8px 0">+ তালিকার বাইরের বই</button>
      <div class="grid2">
        <div class="field"><label>ডেলিভারি ও প্যাকেজিং (৳)<input id="noDeliv" type="number" min="0" max="100000"></label><p class="hint" id="noDelivHint"></p></div>
        <div class="field"><label>Advance (৳)<input id="noAdv" type="number" min="0" max="100000" value="200"></label></div>
      </div>
      <p id="noSum" aria-live="polite"></p>
      <div class="row"><button class="btn btn-em" type="submit">মেমো সেভ করুন</button><button class="btn btn-ghost" type="button" id="noCancel" style="color:#0b3d2e;border-color:#0b3d2e">বাতিল</button></div></form>`;
    const f = document.getElementById('noForm');
    f.addEventListener('input', (e) => {
      if (e.target.id === 'noDeliv') noDelivTyped = e.target.value !== '';
      if (e.target.id === 'noFind') return newOrderFind();
      if (e.target.id !== 'noPaste') newOrderSum();
    });
    f.addEventListener('submit', saveNewOrder);
    document.getElementById('noFill').addEventListener('click', fillNewOrder);
    document.getElementById('noAdd').addEventListener('click', () => { document.getElementById('noExtra').insertAdjacentHTML('beforeend', noRow({ name: '', qty: 1 }, true)); document.querySelector('#noExtra [data-nb]:last-child [data-nn]').focus(); });
    document.getElementById('noCancel').addEventListener('click', closeNewOrder);
    newOrderSum();
    box.scrollIntoView({ behavior: 'smooth' });
  }
  function closeNewOrder() { const box = document.getElementById('ordNewBox'); box.hidden = true; box.innerHTML = ''; }
  function newOrderFind() {
    const q = document.getElementById('noFind').value.trim().normalize('NFC').toLowerCase();
    document.querySelectorAll('#noBooks [data-nb]').forEach((r) => { r.style.display = !q || r.querySelector('[data-nn]').textContent.normalize('NFC').toLowerCase().includes(q) ? '' : 'none'; });
    document.querySelectorAll('#noBooks [data-ny]').forEach((h) => { h.style.display = q ? 'none' : ''; });
  }
  function newOrderItems() {
    return [...document.querySelectorAll('#noForm [data-nb]')].map((r) => {
      const n = r.querySelector('[data-nn]'), b = noBooks.find((x) => x.id === r.dataset.nb);
      return { name: (n.value !== undefined ? n.value : n.textContent).trim(), qty: Number(r.querySelector('[data-nq]').value) || 0, price: Number(r.querySelector('[data-np]').value) || 0, grams: b ? b.grams : 0 };
    }).filter((i) => i.qty > 0);
  }
  function newOrderSum() {
    const v = (id) => document.getElementById(id), items = newOrderItems(), ind = v('noCountry').value === 'IN';
    v('noDistBox').style.display = ind ? 'none' : '';
    const d = ind ? null : window.OrderMemo.delivery(items, v('noDist').value);
    if (!noDelivTyped) v('noDeliv').value = d ? d.charge : '';
    v('noDelivHint').textContent = noDelivTyped ? (d ? `বুকশপের হিসাবে ৳${bn(d.charge)}` : '') : d ? `নিজে থেকে হিসাব করা (আনুমানিক ওজন ${bn((d.grams / 1000).toFixed(1))} কেজি), চাইলে বদলান` : 'খালি রাখলে মেমোতে "অফিস জানাবে" লেখা থাকবে';
    const books = items.reduce((t, i) => t + i.qty * i.price, 0), del = v('noDeliv').value === '' ? null : Number(v('noDeliv').value), adv = Number(v('noAdv').value) || 0;
    v('noSum').innerHTML = `<b>${bn(items.reduce((t, i) => t + i.qty, 0))}টি বই — ৳${bn(books)}</b>` + (del === null ? '' : ` + ডেলিভারি ৳${bn(del)} = <b>৳${bn(books + del)}</b>`) + (adv ? ` · Advance বাদে বাকি <b>৳${bn(Math.max(0, books + (del || 0) - adv))}</b>` : '');
  }
  function fillNewOrder() {
    const v = (id) => document.getElementById(id), m = parseMemoText(v('noPaste').value), nf = (s) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
    const fold = (s) => nf(s).replace(/ী/g, 'ি').replace(/ূ/g, 'ু').replace(/[\s\u200c\u200d]/g, '');
    if (!m.items.length) { window.toast('এই লেখায় মেমোর বই পাওয়া যায়নি — পুরো মেমোটা পেস্ট করুন।', true); return; }
    noMemoNo = m.no; v('noName').value = m.name; v('noPhone').value = m.phone;
    const ind = m.place.some((l) => /ভারত|India/.test(l)); v('noCountry').value = ind ? 'IN' : 'BD';
    const dl = m.place.find((l) => l.startsWith('জেলা:'));
    if (!ind) { const dn = dl ? nf(dl.slice(dl.indexOf(':') + 1)) : ''; v('noDist').value = window.OrderMemo.DISTRICTS.find((d) => nf(d) === dn) || ''; }
    v('noAddr').value = m.place.filter((l) => (ind ? !l.startsWith('দেশ:') : l !== dl)).join('\n').replace(/^ঠিকানা:\s*/, '');
    document.querySelectorAll('#noBooks [data-nb]').forEach((r) => { const b = noBooks.find((x) => x.id === r.dataset.nb); r.querySelector('[data-nq]').value = ''; r.querySelector('[data-np]').value = b.price; });
    v('noExtra').innerHTML = '';
    m.items.forEach((i) => {
      // same name, or the only book whose name differs just in ি/ী or ু/ূ
      const near = noBooks.filter((x) => fold(x.name) === fold(i.name));
      const b = noBooks.find((x) => nf(x.name) === nf(i.name)) || (near.length === 1 ? near[0] : null);
      if (!b) { v('noExtra').insertAdjacentHTML('beforeend', noRow(i, true)); return; }
      const r = document.querySelector(`#noBooks [data-nb="${CSS.escape(b.id)}"]`);
      r.querySelector('[data-nq]').value = i.qty; r.querySelector('[data-np]').value = i.price;
    });
    noDelivTyped = m.delivery !== null; v('noDeliv').value = m.delivery === null ? '' : m.delivery;
    v('noAdv').value = m.advance === null ? (ind ? 0 : 200) : m.advance;
    v('noInfo').textContent = 'ফর্ম পূরণ হয়েছে' + (m.no ? ` — মেমো নং ${m.no}` : '') + '। মিলিয়ে দেখে সেভ করুন।';
    newOrderSum();
  }
  async function saveNewOrder(e) {
    e.preventDefault();
    const v = (id) => document.getElementById(id).value.trim(), ind = v('noCountry') === 'IN', items = newOrderItems(), digits = enDigits(v('noPhone')).replace(/\D/g, '');
    const bad = !v('noName') ? ['noName', 'নাম লিখুন।'] : digits.length < 10 || digits.length > 15 ? ['noPhone', 'সঠিক মোবাইল নম্বর লিখুন।'] : !ind && !v('noDist') ? ['noDist', 'জেলা বেছে নিন।'] : !v('noAddr') ? ['noAddr', 'ঠিকানা লিখুন।']
      : !items.length ? ['noFind', 'অন্তত একটি বই বেছে নিন।'] : items.some((i) => !i.name || !Number.isInteger(i.qty) || i.qty > 50 || !Number.isInteger(i.price) || i.price < 1) ? ['noFind', 'বইয়ের নাম, দাম ও সংখ্যা মিলিয়ে দেখুন (এক বই সর্বোচ্চ ৫০টি)।'] : null;
    if (bad) { window.toast(bad[1], true); document.getElementById(bad[0]).focus(); return; }
    const num = (id) => (v(id) === '' ? null : Math.round(Number(v(id))));
    if (!noMemoNo) { // Bangladesh time, like the shop's own numbers
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
      noMemoNo = `BK-${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`;
    }
    const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const d = await window.api('/api/admin/book-orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        id: crypto.randomUUID(), memo_no: noMemoNo, name: v('noName'), phone: v('noPhone'), country: ind ? 'IN' : 'BD', district: ind ? '' : v('noDist'),
        place: ind ? v('noAddr').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 9).concat('দেশ: ভারত (India)') : ['ঠিকানা: ' + v('noAddr').replace(/\s*\n\s*/g, ', '), 'জেলা: ' + v('noDist')],
        items: items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })), delivery: num('noDeliv'), advance: num('noAdv') || null }) });
      closeNewOrder(); window.toast('মেমো সেভ হয়েছে।');
      openOrderMemo(d.order); loadOrders(false);
    } catch (ex) { window.toast(ex.message, true); btn.disabled = false; }
  }
  // At most 140mm wide, so it fits A5 or half of an A4 sheet; never cut in two.
  function printOrderMemo(url, no) {
    const old = document.getElementById('ordPrint'); if (old) old.remove();
    const fr = document.createElement('iframe');
    fr.id = 'ordPrint'; fr.title = 'মেমো প্রিন্ট'; fr.style.cssText = 'position:fixed;width:0;height:0;border:0';
    document.body.appendChild(fr);
    const d = fr.contentDocument;
    d.title = 'IOMBD-memo-' + no;
    const st = d.createElement('style'); st.textContent = '@page{margin:4mm}body{margin:0}img{display:block;max-width:min(140mm,100%);max-height:98vh;-webkit-print-color-adjust:exact;print-color-adjust:exact}'; d.head.appendChild(st);
    const im = d.createElement('img'); im.onload = () => { fr.contentWindow.focus(); fr.contentWindow.print(); }; im.src = url; d.body.appendChild(im);
  }
  async function loadOrdersTab() {
    const host = document.getElementById('tab-orders');
    if (!document.getElementById('ordList')) {
      host.innerHTML = `<div class="card"><h3>🛒 বই অর্ডার — বুকশপের মেমো</h3>
        <p class="muted">বুকশপে কেউ মেমো বানালেই এখানে আসে, WhatsApp-এ না পাঠালেও। মেমো মানেই টাকা পাওয়া নয় — Advance মিলিয়ে দেখে অবস্থা বদলান।</p>
        <form id="ordForm" class="grid2">
          <div class="field"><label>খুঁজুন<input id="ordQ" type="search" placeholder="নাম, মোবাইল বা মেমো নং"></label></div>
          <div class="field"><label>অবস্থা<select id="ordSt"></select></label></div>
          <div class="row"><button class="btn btn-em btn-sm" type="submit">খুঁজুন / রিফ্রেশ</button></div>
        </form>
        <div class="row" style="margin-top:12px"><button class="btn btn-gold btn-sm" type="button" id="ordNew">➕ নতুন মেমো বানান</button></div></div>
        <div id="ordNewBox" hidden></div><div id="ordList" aria-live="polite"></div>`;
      document.getElementById('ordNew').addEventListener('click', openNewOrder);
      document.getElementById('ordForm').addEventListener('submit', (e) => { e.preventDefault(); ordFilter.q = document.getElementById('ordQ').value.trim(); loadOrders(false); });
      document.getElementById('ordSt').addEventListener('change', (e) => { ordFilter.status = e.target.value; ordFilter.q = document.getElementById('ordQ').value.trim(); loadOrders(false); });
      document.getElementById('ordList').addEventListener('click', (e) => {
        if (e.target.id === 'ordMore') { e.target.disabled = true; loadOrders(true); }
        const mb = e.target.closest('[data-order-memo]');
        if (mb) openOrderMemo(ordList.find((x) => x.id === mb.closest('[data-order]').dataset.order));
        const db = e.target.closest('[data-order-del]');
        if (db) deleteOrder(db, ordList.find((x) => x.id === db.closest('[data-order]').dataset.order));
      });
      document.getElementById('ordList').addEventListener('change', async (e) => {
        if (!e.target.matches('[data-order-status]')) return;
        const sel = e.target, card = sel.closest('[data-order]'), o = ordList.find((x) => x.id === card.dataset.order), old = o.status;
        sel.disabled = true;
        try {
          await window.api('/api/admin/book-orders/' + encodeURIComponent(o.id), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: sel.value }) });
          o.status = sel.value;
          const st = ORDER_STATUS.find((s) => s[0] === o.status), badge = card.querySelector('.badge');
          badge.className = 'badge ' + st[2]; badge.textContent = st[1];
          ordCounts[old] = (ordCounts[old] || 1) - 1; ordCounts[o.status] = (ordCounts[o.status] || 0) + 1; renderOrderCounts();
          window.toast('অবস্থা সেভ হয়েছে: ' + st[1]);
        } catch (ex) { sel.value = old; window.toast(ex.message, true); }
        sel.disabled = false;
      });
    }
    await loadOrders(false);
  }
  let ordCounts = {};
  function renderOrderCounts() {
    const all = Object.values(ordCounts).reduce((t, n) => t + n, 0);
    document.getElementById('ordSt').innerHTML = `<option value="">সব (${bn(all)})</option>` + ORDER_STATUS.map((s) => `<option value="${s[0]}"${s[0] === ordFilter.status ? ' selected' : ''}>${s[1]} (${bn(ordCounts[s[0]] || 0)})</option>`).join('');
  }
  async function loadOrders(more) {
    const box = document.getElementById('ordList'), seq = ++ordSeq;
    if (!more) box.innerHTML = '<p class="empty">লোড হচ্ছে…</p>';
    try {
      const d = await window.api('/api/admin/book-orders?' + new URLSearchParams({ q: ordFilter.q, status: ordFilter.status, offset: more ? ordList.length : 0 }));
      if (seq !== ordSeq) return;
      const seen = new Set(more ? ordList.map((o) => o.id) : []);
      ordList = (more ? ordList : []).concat(d.orders.filter((o) => !seen.has(o.id)));
      ordCounts = d.counts; renderOrderCounts();
      box.innerHTML = ordList.length ? ordList.map(orderCardHtml).join('') + (d.more ? '<button class="btn btn-ghost" id="ordMore" type="button">আরও দেখুন</button>' : '')
        : `<p class="empty">${ordFilter.q || ordFilter.status ? 'এই খোঁজে কোনো মেমো পাওয়া যায়নি।' : 'এখনো কোনো মেমো আসেনি।'}</p>`;
    } catch (ex) {
      if (seq !== ordSeq) return;
      if (more) { window.toast(ex.message, true); const b = document.getElementById('ordMore'); if (b) b.disabled = false; } else box.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
  }

  // ---------- ratings tab (all class ratings) ----------
  // Summary (total ratings, overall average, best-rated teacher/class),
  // a per-teacher table, and recent comments with the teacher + class.
  // The office sees EVERYTHING — ratings are not restricted here.
  async function loadRatingsTab() {
    const host = document.getElementById('tab-ratings');
    let d;
    try {
      d = await window.api('/api/admin/ratings');
    } catch (ex) {
      host.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      return;
    }
    if (!d.total) {
      host.innerHTML = `<h2>${window.t('admin.rateTitle')}</h2><p class="empty">${window.t('admin.rateNone')}</p>`;
      return;
    }
    const bestLine = d.best
      ? `<p class="muted">${window.t('admin.rateBest')}: <b>${esc(d.best.teacher_name)}</b> — ${esc(d.best.book)} · ${window.starsHtml(d.best.average)} <b>${bn(d.best.average)} / ${bn(5)}</b> (${bn(d.best.count)} ${window.t('teacher.rateRatings')})</p>`
      : '';
    host.innerHTML = `<h2>${window.t('admin.rateTitle')}</h2>
      <div class="card"><p style="font-size:1.25rem">${window.t('admin.rateTotal')}: <b>${bn(d.total)}</b> · ${window.t('admin.rateAvg')}: <b>${bn(d.average)} / ${bn(5)}</b> ${window.starsHtml(d.average)}</p>${bestLine}</div>
      <h3>${window.t('admin.ratePerTeacher')}</h3>
      <div class="tbl-wrap"><table class="tbl card"><thead><tr><th>${window.t('admin.rateTeacherCol')}</th><th>${window.t('admin.rateClassesCol')}</th><th>${window.t('admin.rateAvgCol')}</th><th>${window.t('admin.rateCountCol')}</th></tr></thead><tbody>
        ${d.per_teacher.map((t) => `<tr><td><b>${t.teacher_name ? esc(t.teacher_name) : '<span class="muted">—</span>'}</b>${t.teacher_id ? `<br><span class="muted">${esc(t.teacher_id)}</span>` : ''}</td>
        <td>${bn(t.classes)}</td><td>${window.starsHtml(t.average)} <b>${bn(t.average)} / ${bn(5)}</b></td><td>${bn(t.count)}</td></tr>`).join('')}
      </tbody></table></div>
      <h3>${window.t('admin.rateRecent')}</h3>
      ${d.comments.length ? d.comments.map((c) => `<div class="card">
        <div class="row between"><div><b>${esc(c.student_name)}</b> ${window.starsHtml(c.stars)}</div><span class="muted">${esc(window.fmtDay(c.created_at))}</span></div>
        <p>${esc(c.comment)}</p><p class="muted">${c.teacher_name ? esc(c.teacher_name) + ' · ' : ''}${esc(c.book)} · ${esc(window.fmtDay(c.class_date + 'T00:00:00Z'))}</p>
      </div>`).join('') : `<p class="muted">${window.t('teacher.rateNoComments')}</p>`}`;
    if (window.applyExamLang) window.applyExamLang();
  }

  // ---------- salary tab: শিক্ষকের বেতন পরিচালনা ----------
  // Two kinds of TEACHER pay only (student fees live in Taqwa IOMBD App;
  // students never see any salary/fee data here):
  //  (ক) কোরআন ক্লাসের শিক্ষক — monthly per assigned student, Due per
  //      student-month, pay month-wise/partial, memo/invoice.
  //  (খ) আলেম ক্লাসের শিক্ষক — per class from recordings, rate editable,
  //      pay by class count or amount, oldest due classes first.
  // A teacher may do BOTH (e.g. Hammad) — both sections work for the
  // same teacher; totals combine. Data loads only when the tab opens.
  let salSubTab = 'quran';
  let salOverview = null;
  let salTeachers = null;
  let salQuranStudents = [];
  let salQuranBooks = [];
  let salTeacherId = '';
  let salDetail = null; // /api/admin/salary?teacher_id=... (alim+quran+memos+routine)
  let salSearch = '';
  let salRoutineStudent = '';
  let salRoutineRows = null;

  const SAL_METHODS = ['বিকাশ', 'নগদ', 'ব্যাংক', 'রকেট', 'PhonePe', 'নগদ টাকা', 'অন্যান্য'];
  function salMethodOptions() {
    return SAL_METHODS.map((m) => `<option>${m}</option>`).join('');
  }
  function salTeacherOptions(selected) {
    const list = (salTeachers || []).filter((t) =>
      !salSearch || t.name.includes(salSearch) || t.id.toLowerCase().includes(salSearch.toLowerCase()));
    return `<option value="">শিক্ষক বেছে নিন…</option>` + list.map((t) =>
      `<option value="${esc(t.id)}" ${t.id === selected ? 'selected' : ''}>${esc(t.name)} (${esc(t.id)})</option>`).join('');
  }
  function salDueBadge(due, paid) {
    if (due > 0 && paid > 0) return '<span class="badge badge-gold">আংশিক</span>';
    if (due > 0) return '<span class="badge badge-red">Due</span>';
    return '<span class="badge badge-done">Paid ✓</span>';
  }

  async function loadSalaryTab() {
    const host = document.getElementById('tab-salary');
    // First open: say it is loading instead of an empty page.
    if (!salOverview) host.innerHTML = '<h2>💰 শিক্ষকের বেতন পরিচালনা</h2><p class="muted">হিসাব লোড হচ্ছে…</p>';
    try {
      const [ov, tu, q, qb] = await Promise.all([
        window.api('/api/admin/salary/overview'),
        window.api('/api/admin/users?role=teacher'),
        window.api('/api/admin/salary/quran'),
        window.api('/api/admin/salary/quran/books'),
      ]);
      salOverview = ov;
      salTeachers = (tu.users || []).filter((u) => u.role === 'teacher');
      salQuranStudents = q.students || [];
      salQuranBooks = qb.books || [];
    } catch (ex) {
      host.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      return;
    }
    if (salTeacherId) await loadSalDetail();
    renderSalaryTab();
  }
  async function loadSalDetail() {
    if (!salTeacherId) { salDetail = null; return; }
    try {
      salDetail = await window.api(`/api/admin/salary?teacher_id=${encodeURIComponent(salTeacherId)}&from=0001-01-01&to=9999-12-31`);
    } catch (ex) {
      salDetail = null;
      window.toast(ex.message, true);
    }
  }
  async function refreshSalary() {
    const [ov, q] = await Promise.all([window.api('/api/admin/salary/overview'), window.api('/api/admin/salary/quran')]);
    salOverview = ov;
    salQuranStudents = q.students || [];
    await loadSalDetail();
    renderSalaryTab();
  }

  function renderSalaryTab() {
    const host = document.getElementById('tab-salary');
    if (!host || !salOverview) return;
    const t = salOverview.totals;
    host.innerHTML = `<h2>💰 শিক্ষকের বেতন পরিচালনা</h2>
      <p class="muted">শুধু শিক্ষকের বেতন — শিক্ষার্থীদের ফি এখানে নয়, তা Taqwa IOMBD App-এ পরিচালনা হয়।</p>
      ${salOverview.notice ? `<div class="card"><p style="color:#8c1d1d"><b>${esc(salOverview.notice)}</b></p></div>` : ''}
      <div class="sal-stats">
        <div class="sal-stat"><small>মোট পরিশোধিত</small><b>৳${bn(t.paid_amount)}</b></div>
        <div class="sal-stat due"><small>মোট বকেয়া (Due)</small><b>৳${bn(t.due_amount)}</b></div>
        <div class="sal-stat"><small>কোরআন ক্লাস Due</small><b>৳${bn(t.quran_due)}</b></div>
        <div class="sal-stat"><small>আলেম ক্লাস Due</small><b>৳${bn(t.alim_due)}</b></div>
      </div>
      ${window.inviteDueHtml()}
      <div class="subtabs">
        <button type="button" data-sal-sub="quran" class="${salSubTab === 'quran' ? 'on' : ''}">কোরআন ক্লাসের শিক্ষক</button>
        <button type="button" data-sal-sub="alim" class="${salSubTab === 'alim' ? 'on' : ''}">আলেম ক্লাসের শিক্ষক</button>
      </div>
      <div class="card">
        <div class="grid2">
          <div class="field"><label>শিক্ষক search করুন</label><input id="salSearch" value="${esc(salSearch)}" placeholder="নাম বা আইডি লিখুন…"></div>
          <div class="field"><label>শিক্ষক</label><select id="salTeacher">${salTeacherOptions(salTeacherId)}</select></div>
        </div>
        ${salOverview.teachers.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>শিক্ষক</th><th>কোরআন Due</th><th>আলেম Due</th><th>মোট Due</th><th></th></tr></thead><tbody>
          ${salOverview.teachers.filter((x) => !salSearch || x.name.includes(salSearch) || x.id.toLowerCase().includes(salSearch.toLowerCase())).map((x) => `<tr>
            <td><b>${esc(x.name)}</b><br><span class="muted">${esc(x.id)}</span></td>
            <td>৳${bn(x.quran.due_amount)}</td><td>৳${bn(x.alim.due_amount)}</td>
            <td><b>৳${bn(x.due_amount)}</b></td>
            <td>${salDueBadge(x.due_amount, x.paid_amount)}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="muted">কোনো শিক্ষক নেই।</p>'}
      </div>
      <div id="salSection">${salSubTab === 'quran' ? salQuranHtml() : salAlimHtml()}</div>
      <div id="salMemos">${salMemosHtml()}</div>`;
    host.querySelectorAll('[data-sal-sub]').forEach((b) => b.addEventListener('click', () => {
      salSubTab = b.dataset.salSub;
      window.admMenuSync('salary', salSubTab);
      renderSalaryTab();
    }));
    const search = document.getElementById('salSearch');
    search.addEventListener('input', () => {
      salSearch = search.value;
      const sel = document.getElementById('salTeacher');
      sel.innerHTML = salTeacherOptions(salTeacherId);
      // Re-render the overview table only on blur/enter to keep typing smooth.
    });
    search.addEventListener('change', renderSalaryTab);
    document.getElementById('salTeacher').addEventListener('change', async (e) => {
      salTeacherId = e.target.value;
      await loadSalDetail();
      renderSalaryTab();
    });
    if (salSubTab === 'quran') bindSalQuran();
    else bindSalAlim();
    bindSalMemos();
    if (window.applyExamLang) window.applyExamLang();
  }

  function salMemosHtml() {
    if (!salTeacherId) return '';
    const memos = (salDetail && salDetail.memos) || [];
    const old = (salDetail && salDetail.payments) || [];
    return `<h3>আগের Memo / পেমেন্ট</h3>
      ${memos.length ? memos.map((m) => `<div class="card">
        <div class="row between"><div><b>${esc(m.memo_no)}</b> · ${m.kind === 'quran' ? 'কোরআন ক্লাস' : 'আলেম ক্লাস'}${m.method ? ` · ${esc(m.method)}` : ''}
        <p class="muted">${esc(window.fmtDay(m.paid_at))} · বাকি Due ৳${bn(m.due_after)}</p></div>
        <div style="text-align:right"><b>৳${bn(m.total_amount)}</b><br>
        <button class="btn btn-ghost btn-sm" data-print-memo="${esc(m.id)}">Memo Download / Print</button></div></div>
      </div>`).join('') : '<p class="muted">এখনো কোনো memo হয়নি।</p>'}
      ${old.length ? `<h3>আগের পেমেন্ট (পুরোনো হিসাব)</h3><div class="tbl-wrap"><table class="tbl card"><thead><tr><th>সময়</th><th>ক্লাস</th><th>হার</th><th>মোট</th><th>পরিশোধের তারিখ</th></tr></thead><tbody>
        ${old.map((p) => `<tr><td>${esc(window.fmtDay(p.period_start + 'T00:00:00Z'))} — ${esc(window.fmtDay(p.period_end + 'T00:00:00Z'))}</td><td>${bn(p.class_count)}</td><td>${bn(p.rate)}</td><td><b>${bn(p.total)}</b></td><td>${esc(window.fmtDay(p.paid_at))}</td></tr>`).join('')}
      </tbody></table></div>` : ''}`;
  }
  function bindSalMemos() {
    document.querySelectorAll('[data-print-memo]').forEach((b) => b.addEventListener('click', () => {
      const memo = ((salDetail && salDetail.memos) || []).find((m) => m.id === b.dataset.printMemo);
      if (memo) window.printSalaryMemo(memo);
    }));
  }

  // ---- Quran section ----
  function salQuranHtml() {
    const q = salDetail && salDetail.quran;
    const assignments = q ? q.assignments : [];
    const detail = !salTeacherId
      ? '<div class="card"><p class="muted">উপরে শিক্ষক বেছে নিলে তাঁর কোরআন শিক্ষার্থী, মাস অনুযায়ী Due/Paid আর পরিশোধের option আসবে।</p></div>'
      : `<div class="card"><h3>${esc(salDetail.teacher.name)} — কোরআন ক্লাস</h3>
        <p>শিক্ষার্থী: <b>${bn(q ? q.totals.students : 0)} জন</b> · পরিশোধিত: <b>৳${bn(q ? q.totals.paid_amount : 0)}</b> · বকেয়া: <b style="color:#b3261e">৳${bn(q ? q.totals.due_amount : 0)}</b></p>
        ${assignments.length ? assignments.map((a) => `<div class="card">
          <div class="row between"><div><b>${esc(a.student_name || a.student_id)}</b> <span class="muted">(${esc(a.student_id)})</span>
          <p class="muted">শুরু: ${esc(window.fmtDay(a.start_date + 'T00:00:00Z'))}${a.end_date ? ` · শেষ: ${esc(window.fmtDay(a.end_date + 'T00:00:00Z'))}` : ''} · মাসিক ৳${bn(a.monthly_amount)}${a.pending_amount ? ` · আগামী মাস থেকে ৳${bn(a.pending_amount)}` : ''}</p></div>
          ${salDueBadge(a.due_amount, a.paid_amount)}</div>
          ${a.dues.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>মাস</th><th>প্রাপ্য</th><th>পরিশোধিত</th><th>বাকি</th><th></th><th></th></tr></thead><tbody>
            ${a.dues.map((d) => `<tr><td>${esc(window.salMonthLabel(d.month))}</td><td>৳${bn(d.amount)}</td><td>৳${bn(d.paid_amount)}</td><td><b>৳${bn(d.remaining)}</b></td>
              <td>${window.salBadge(d.status)}</td>
              <td><button class="btn btn-ghost btn-sm" data-due-edit="${esc(d.id)}" data-due-amount="${d.amount}">টাকা বদলান</button></td></tr>`).join('')}
          </tbody></table></div>` : '<p class="muted">এখনো কোনো মাসের হিসাব তৈরি হয়নি।</p>'}
          <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px">
            <input type="number" min="1" step="1" placeholder="নতুন মাসিক বেতন (আগামী মাস থেকে)" data-assign-amount="${esc(a.id)}" style="width:230px;padding:9px;border:1.5px solid #ddd2b8;border-radius:8px">
            <button class="btn btn-ghost btn-sm" data-assign-amount-save="${esc(a.id)}">বেতন বদলান</button>
            ${a.active
              ? `<button class="btn btn-ghost btn-sm" data-assign-end="${esc(a.id)}" style="color:#8c1d1d">দায়িত্ব শেষ করুন</button>`
              : `<button class="btn btn-ghost btn-sm" data-assign-reopen="${esc(a.id)}">আবার চালু করুন</button>`}
          </div>
        </div>`).join('') : '<p class="muted">এই শিক্ষকের দায়িত্বে এখনো কোনো কোরআন শিক্ষার্থী নেই — নিচে যোগ করুন।</p>'}
        ${q && q.totals.due_amount > 0 ? `<form id="salQuranPayForm">
          <div class="grid2">
            <div class="field"><label>কত টাকা পরিশোধ করবেন</label><input name="amount" type="number" min="1" step="1" value="${q.totals.due_amount}" required></div>
            <div class="field"><label>মাধ্যম</label><select name="method">${salMethodOptions()}</select></div>
          </div>
          <p class="muted">সবচেয়ে পুরোনো বকেয়া মাস থেকে আগে কাটা হবে। আংশিক টাকা দিলে বাকিটা Due থেকে যাবে।</p>
          <button class="btn btn-gold" type="submit">Paid করুন ও Memo তৈরি করুন</button>
        </form>` : ''}
      </div>`;
    return `${detail}
    <div class="card"><h3>কোরআন শিক্ষার্থী যোগ করুন</h3>
      <form id="salAssignForm">
        <div class="field"><label>শিক্ষকের নাম select করুন</label><select name="teacher_id" required>${salTeacherOptions(salTeacherId)}</select></div>
        <div class="field"><label>আগের শিক্ষার্থী বেছে নিন (কোরআন ক্লাস)</label>
          <select name="student_id"><option value="">— নতুন শিক্ষার্থী নিচে লিখুন —</option>
          ${salQuranStudents.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.id)})</option>`).join('')}</select></div>
        <div class="grid2">
          <div class="field"><label>নতুন শিক্ষার্থীর নাম</label><input name="new_name" placeholder="যেমন: মুসাব"></div>
          <div class="field"><label>নতুন শিক্ষার্থীর ID (login-এর জন্য)</label><input name="new_id" placeholder="যেমন: Q-101"></div>
        </div>
        <div class="grid2">
          <div class="field"><label>শ্রেণী / বর্ষ</label><select disabled><option>কোরআন ক্লাস</option></select></div>
          <div class="field"><label>ক্লাস শুরুর তারিখ</label><input name="start_date" type="date" required></div>
        </div>
        <div class="field"><label>শিক্ষকের মাসিক বেতন (এই শিক্ষার্থীর জন্য, টাকা)</label>
          <input name="monthly_amount" type="number" min="1" step="1" value="1000" required>
          <p class="muted">যার যেমন — ৫০০ / ৭০০ / ১,০০০ / ১,৫০০। নতুন শিক্ষার্থী প্রথম login-এ নিজে password তৈরি করবেন।</p></div>
        <div class="field"><label>সপ্তাহে কতদিন ও কোন কোন বার ক্লাস হবে</label>
          <p class="muted">ক্লাসের দিনগুলোতে টিক দিয়ে প্রতিদিনের সময় select করুন (ঘণ্টা, মিনিট ও AM/PM)। এখন না দিলেও চলবে — পরে নিচের রুটিন কার্ড থেকে দেওয়া যাবে।</p>
          <div id="salAssignDays">${salAssignDaysHtml()}</div>
          <p class="muted" id="salAssignDaysCount">কোনো দিন select করা হয়নি — রুটিন পরে আলাদা কার্ড থেকেও দেওয়া যাবে।</p>
        </div>
        <button class="btn btn-em" type="submit">শিক্ষার্থী ও রুটিন যোগ করুন</button>
      </form>
    </div>
    <div class="card"><h3>কোরআন ক্লাসের রুটিন তৈরি</h3>
      <div class="grid2">
        <div class="field"><label>শিক্ষার্থীর নাম select করুন</label>
          <select id="salRoutineStudent"><option value="">শিক্ষার্থী বেছে নিন…</option>
          ${salQuranStudents.map((s) => `<option value="${esc(s.id)}" ${s.id === salRoutineStudent ? 'selected' : ''}>${esc(s.name)} (${esc(s.id)})</option>`).join('')}</select></div>
        <div class="field"><label>শিক্ষক select করুন</label><select id="salRoutineTeacher">${salTeacherOptions(salTeacherId)}</select></div>
      </div>
      <p class="muted">সপ্তাহের কোন কোন দিন ক্লাস হবে — দিন select করে ঘণ্টা (12, 1, 2 … 11), মিনিট ও AM/PM select করুন। হাতে সময় লিখতে হবে না।</p>
      <div id="salRoutineDays">${salRoutineDaysHtml()}</div>
      <button class="btn btn-em" id="salRoutineSave" type="button">রুটিন সেভ করুন</button>
    </div>
    <div class="card"><h3>কোরআন ক্লাসের বই ডাউনলোড</h3>
      <p class="muted">বই Google Drive-এ থাকে — এখানে শুধু নাম আর Drive link দিন। যেমন: নূরানী কায়দা, কোরআন শরীফ ১–১০ পারা, ১–১৫ পারা, ১৫–৩০ পারা। কোরআন ক্লাসের শিক্ষার্থীরাই শুধু দেখতে পাবেন।</p>
      <form id="salQBookForm">
        <div class="grid2">
          <div class="field"><label>বইয়ের নাম</label><input name="title" required placeholder="যেমন: নূরানী কায়দা"></div>
          <div class="field"><label>ক্রম (ছোট সংখ্যা আগে)</label><input name="sort_order" type="number" value="0"></div>
        </div>
        <div class="field"><label>Google Drive লিংক</label><input name="drive_link" required placeholder="https://drive.google.com/file/d/XXXX/view"></div>
        <button class="btn btn-em" type="submit">বই যোগ করুন</button>
      </form>
      ${salQuranBooks.length ? salQuranBooks.map((b) => `<div class="row between" style="padding:8px 0;border-bottom:1px dashed #ddd2b8">
        <div><b>${esc(b.title)}</b></div>
        <div class="row" style="gap:6px"><a class="btn btn-ghost btn-sm" href="${esc(b.download_url)}" target="_blank" rel="noopener">ডাউনলোড লিংক</a>
        <button class="btn btn-ghost btn-sm" data-qbook-del="${esc(b.id)}" style="color:#8c1d1d">মুছুন</button></div></div>`).join('')
        : '<p class="muted">এখনো কোনো বই দেওয়া হয়নি — উপরে নাম ও Drive link দিয়ে যোগ করুন।</p>'}
    </div>`;
  }
  // One weekday row for the routine pickers ('routine' card and 'assign' form).
  // A day can have a second class: tick "২য় ক্লাস" to pick its time too.
  function salDayRowHtml(prefix, name, day, r, r2) {
    const sel = (n, t) => `<select data-${prefix}-hour${n}="${day}" aria-label="ঘণ্টা">${[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => `<option value="${h}" ${h === t.hour ? 'selected' : ''}>${h}</option>`).join('')}</select>
        <select data-${prefix}-minute${n}="${day}" aria-label="মিনিট">${[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => `<option value="${m}" ${m === t.minute ? 'selected' : ''}>:${String(m).padStart(2, '0')}</option>`).join('')}</select>
        <select data-${prefix}-ampm${n}="${day}" aria-label="AM/PM">${['AM', 'PM'].map((x) => `<option ${x === t.ampm ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
    return `<div class="routine-day">
        <input type="checkbox" data-${prefix}-on="${day}" ${r ? 'checked' : ''} aria-label="${name}">
        <span class="day-name">${name}</span>
        ${sel('', r || { hour: 4, minute: 0, ampm: 'PM' })}
        <label style="white-space:nowrap;display:inline-flex;align-items:center;gap:4px"><input type="checkbox" data-${prefix}-on2="${day}" data-second ${r2 ? 'checked' : ''}> ২য় ক্লাস</label>
        <span data-second-box class="row" style="gap:8px;${r2 ? '' : 'display:none'}">${sel('2', r2 || { hour: 7, minute: 30, ampm: 'PM' })}</span>
      </div>`;
  }
  function salRoutineDaysHtml() {
    const rows = salRoutineRows || [];
    return window.DAY_NAMES_BN.map((name, day) => {
      const [r, r2] = rows.filter((x) => x.day === day);
      return salDayRowHtml('routine', name, day, r, r2);
    }).join('');
  }
  function salAssignDaysHtml() {
    return window.DAY_NAMES_BN.map((name, day) => salDayRowHtml('assign', name, day)).join('');
  }
  function salReadDays(prefix) {
    const el = (k, day) => document.querySelector(`[data-${prefix}-${k}="${day}"]`);
    const time = (n, day) => ({ hour: Number(el('hour' + n, day).value), minute: Number(el('minute' + n, day).value), ampm: el('ampm' + n, day).value });
    return window.DAY_NAMES_BN.map((_, day) => ({
      day, on: el('on', day).checked, ...time('', day),
      second: el('on', day).checked && el('on2', day).checked ? time('2', day) : null,
    }));
  }
  function salBindSecond(box, changed) {
    if (box) box.addEventListener('change', (e) => {
      if (e.target.matches('[data-second]')) {
        const row = e.target.closest('.routine-day');
        row.querySelector('[data-second-box]').style.display = e.target.checked ? '' : 'none';
        if (e.target.checked) row.querySelector('input[type="checkbox"]').checked = true;
      }
      if (changed) changed();
    });
  }
  function bindSalQuran() {
    const assignForm = document.getElementById('salAssignForm');
    const assignDayBoxes = assignForm ? [...assignForm.querySelectorAll('[data-assign-on]')] : [];
    const updateAssignDayCount = () => {
      const n = assignDayBoxes.filter((b) => b.checked).length;
      const el = document.getElementById('salAssignDaysCount');
      if (el) el.textContent = n
        ? `সপ্তাহে ${bn(n)} দিন ক্লাস হবে।`
        : 'কোনো দিন select করা হয়নি — রুটিন পরে আলাদা কার্ড থেকেও দেওয়া যাবে।';
    };
    salBindSecond(document.getElementById('salAssignDays'), updateAssignDayCount);
    salBindSecond(document.getElementById('salRoutineDays'));
    if (assignForm) assignForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const payload = {
        teacher_id: f.get('teacher_id'),
        start_date: f.get('start_date'),
        monthly_amount: Number(f.get('monthly_amount')),
      };
      if (f.get('student_id')) payload.student_id = f.get('student_id');
      else payload.new_student = { id: String(f.get('new_id') || '').trim(), name: String(f.get('new_name') || '').trim() };
      const assignDays = salReadDays('assign');
      try {
        const created = await window.api('/api/admin/salary/quran', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        salTeacherId = payload.teacher_id;
        const studentId = (created.assignment && created.assignment.student_id) || payload.student_id || (payload.new_student && payload.new_student.id);
        if (assignDays.some((d) => d.on)) {
          try {
            await window.api('/api/admin/salary/quran/routine', {
              method: 'PUT', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ student_id: studentId, teacher_id: payload.teacher_id, days: assignDays }),
            });
            window.toast('শিক্ষার্থী ও রুটিন যোগ হয়েছে — মাসিক হিসাব তৈরি হয়েছে।');
          } catch (rex) {
            window.toast(`শিক্ষার্থী যোগ হয়েছে, কিন্তু রুটিন সেভ হয়নি (${rex.message}) — নিচের রুটিন কার্ড থেকে আবার দিন, শিক্ষার্থী আবার যোগ করবেন না।`, true);
          }
        } else {
          window.toast('শিক্ষার্থী যোগ হয়েছে — মাসিক হিসাব তৈরি হয়েছে।');
        }
        await refreshSalary();
      } catch (ex) { window.toast(ex.message, true); }
    });
    const payForm = document.getElementById('salQuranPayForm');
    if (payForm) payForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      if (!(await confirmModal(`কোরআন ক্লাসের বেতন ৳${bn(Number(f.get('amount')))} পরিশোধ করা হয়েছে — নিশ্চিত?`, 'পরিশোধ হয়েছে'))) return;
      try {
        const d = await window.api('/api/admin/salary/quran/pay', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ teacher_id: salTeacherId, amount: Number(f.get('amount')), method: f.get('method') }),
        });
        window.toast(d.email_status === 'sent' ? 'পেমেন্ট হয়েছে — Memo তৈরি হয়েছে, ইমেইল পাঠানো হয়েছে।'
          : d.email_status === 'no-email' ? 'পেমেন্ট হয়েছে — Memo তৈরি হয়েছে (শিক্ষকের ইমেইল নেই)।'
          : 'পেমেন্ট হয়েছে — Memo তৈরি হয়েছে, ইমেইল পাঠানো যায়নি।');
        await refreshSalary();
        if (d.memo) window.printSalaryMemo(d.memo);
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.querySelectorAll('[data-due-edit]').forEach((b) => b.addEventListener('click', async () => {
      const val = await askModal({
        title: 'এই মাসের প্রাপ্য টাকা',
        hint: 'আংশিক মাস হলে কমিয়ে দিন।',
        value: b.dataset.dueAmount,
        inputType: 'number',
        validate: (v) => (v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? null : 'সঠিক টাকার অঙ্ক লিখুন।'),
      });
      if (val === null) return;
      try {
        await window.api('/api/admin/salary/quran/due', {
          method: 'PUT', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ due_id: b.dataset.dueEdit, amount: Number(val) }),
        });
        window.toast('এই মাসের টাকা বদলানো হয়েছে।');
        await refreshSalary();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    document.querySelectorAll('[data-assign-amount-save]').forEach((b) => b.addEventListener('click', async () => {
      const input = document.querySelector(`[data-assign-amount="${b.dataset.assignAmountSave}"]`);
      const val = Number(input && input.value);
      if (!val) { window.toast('নতুন মাসিক বেতন লিখুন।', true); return; }
      try {
        await window.api(`/api/admin/salary/quran/${encodeURIComponent(b.dataset.assignAmountSave)}`, {
          method: 'PUT', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ monthly_amount: val }),
        });
        window.toast('বেতন বদলানো হয়েছে — আগামী মাস থেকে কার্যকর হবে।');
        await refreshSalary();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    document.querySelectorAll('[data-assign-end]').forEach((b) => b.addEventListener('click', async () => {
      const endDate = await askModal({
        title: 'শিক্ষার্থীর শেষ ক্লাসের তারিখ',
        hint: 'ওই মাসের পরের অপরিশোধিত বেতনের হিসাব মুছে যাবে, পরিশোধিতগুলো থাকবে।',
        value: window.todayKey(),
        inputType: 'date',
        validate: (v) => (/^\d{4}-\d{2}-\d{2}$/.test((v || '').trim()) ? null : 'তারিখ বাছুন (বছর-মাস-দিন)।'),
      });
      if (!endDate) return;
      try {
        await window.api(`/api/admin/salary/quran/${encodeURIComponent(b.dataset.assignEnd)}`, {
          method: 'PUT', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ end_date: endDate.trim().replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)) }),
        });
        window.toast('দায়িত্ব শেষ করা হয়েছে।');
        await refreshSalary();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    document.querySelectorAll('[data-assign-reopen]').forEach((b) => b.addEventListener('click', async () => {
      try {
        await window.api(`/api/admin/salary/quran/${encodeURIComponent(b.dataset.assignReopen)}`, {
          method: 'PUT', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ end_date: null }),
        });
        window.toast('দায়িত্ব আবার চালু হয়েছে।');
        await refreshSalary();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    const routineStudent = document.getElementById('salRoutineStudent');
    if (routineStudent) routineStudent.addEventListener('change', async () => {
      salRoutineStudent = routineStudent.value;
      salRoutineRows = null;
      if (salRoutineStudent) {
        try {
          const d = await window.api(`/api/admin/salary/quran/routine?student_id=${encodeURIComponent(salRoutineStudent)}`);
          salRoutineRows = d.routine || [];
          if (salRoutineRows.length) {
            const tsel = document.getElementById('salRoutineTeacher');
            if (tsel) tsel.value = salRoutineRows[0].teacher_id;
          }
        } catch (ex) { window.toast(ex.message, true); }
      }
      const box = document.getElementById('salRoutineDays');
      if (box) box.innerHTML = salRoutineDaysHtml();
    });
    const routineSave = document.getElementById('salRoutineSave');
    if (routineSave) routineSave.addEventListener('click', async () => {
      const studentId = document.getElementById('salRoutineStudent').value;
      const teacherId = document.getElementById('salRoutineTeacher').value;
      if (!studentId || !teacherId) { window.toast('শিক্ষার্থী ও শিক্ষক বেছে নিন।', true); return; }
      const days = salReadDays('routine');
      try {
        const d = await window.api('/api/admin/salary/quran/routine', {
          method: 'PUT', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ student_id: studentId, teacher_id: teacherId, days }),
        });
        salRoutineRows = d.routine || [];
        window.toast('রুটিন সেভ হয়েছে — শিক্ষার্থী ও শিক্ষক দুজনেই দেখতে পাবেন।');
        renderSalaryTab();
      } catch (ex) { window.toast(ex.message, true); }
    });
    const bookForm = document.getElementById('salQBookForm');
    if (bookForm) bookForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      try {
        const d = await window.api('/api/admin/salary/quran/books', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: f.get('title'), drive_link: f.get('drive_link'), sort_order: Number(f.get('sort_order') || 0) }),
        });
        salQuranBooks = d.books || [];
        window.toast('বই যোগ হয়েছে।');
        renderSalaryTab();
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.querySelectorAll('[data-qbook-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmModal('এই বইয়ের link মুছবেন? Drive-এর আসল ফাইল মোছা হবে না।', 'মুছুন'))) return;
      try {
        const d = await window.api(`/api/admin/salary/quran/books/${encodeURIComponent(b.dataset.qbookDel)}`, { method: 'DELETE' });
        salQuranBooks = d.books || [];
        window.toast('বই মোছা হয়েছে।');
        renderSalaryTab();
      } catch (ex) { window.toast(ex.message, true); }
    }));
  }

  // ---- Alim section ----
  function salAlimHtml() {
    if (!salTeacherId || !salDetail) {
      return '<div class="card"><p class="muted">উপরে শিক্ষক বেছে নিলে তাঁর আলেম ক্লাস, Due ক্লাসের তালিকা আর পরিশোধের option আসবে। ক্লাস রেকর্ড upload করলেই (শিক্ষক ও বই select করে YouTube link submit) ক্লাস সংখ্যা ও প্রাপ্য টাকা automatic বেড়ে যাবে।</p></div>';
    }
    const d = salDetail;
    const a = d.alim;
    const dueClasses = (d.all_classes || []).filter((c) => c.remaining > 0);
    return `<div class="card"><h3>${esc(d.teacher.name)} — আলেম ক্লাস</h3>
      <div class="sal-stats">
        <div class="sal-stat"><small>মোট ক্লাস</small><b>${bn(a.total_classes)}টি</b></div>
        <div class="sal-stat"><small>Paid ক্লাস</small><b>${bn(a.paid_classes)}টি</b></div>
        <div class="sal-stat due"><small>Due ক্লাস</small><b>${bn(a.due_classes)}টি</b></div>
        <div class="sal-stat due"><small>বকেয়া টাকা</small><b>৳${bn(a.due_amount)}</b></div>
      </div>
      <form id="salRateForm"><div class="grid2">
        <div class="field"><label>প্রতি ক্লাস বেতন (টাকা) — ২০০ বা ১৫০, edit করা যাবে</label>
          <input name="rate" type="number" min="0" step="1" value="${d.teacher.rate}"></div>
        <div class="field"><label>&nbsp;</label><button class="btn btn-ghost" type="submit">রেট সেভ করুন</button></div>
      </div></form>
      <h3>Due ক্লাসের তালিকা</h3>
      ${dueClasses.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>তারিখ</th><th>বই</th><th>বাকি</th><th></th></tr></thead><tbody>
        ${dueClasses.map((c) => `<tr><td>${esc(window.fmtDay(c.class_date + 'T00:00:00Z'))}</td><td>${esc(c.book)}</td>
          <td><b>৳${bn(c.remaining)}</b>${c.paid_amount ? `<br><span class="muted">দেওয়া হয়েছে ৳${bn(c.paid_amount)}</span>` : ''}</td>
          <td>${window.salBadge(c.status)}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">কোনো বকেয়া ক্লাস নেই।</p>'}
      ${a.due_amount > 0 ? `<form id="salAlimPayForm">
        <div class="grid2">
          <div class="field"><label>কয়টি ক্লাসের বেতন দেবেন</label><input name="class_count" type="number" min="1" step="1" placeholder="যেমন: ৮"></div>
          <div class="field"><label>অথবা কত টাকা দেবেন</label><input name="amount" type="number" min="1" step="1" placeholder="যেমন: ১৬০০"></div>
        </div>
        <div class="field"><label>মাধ্যম</label><select name="method">${salMethodOptions()}</select></div>
        <p class="muted">সবচেয়ে পুরোনো Due ক্লাস থেকে আগে কাটা হবে। যতগুলো ক্লাসের টাকা দেওয়া হবে ততগুলো কেটে যাবে, বাকি Due থাকবে।</p>
        <button class="btn btn-gold" type="submit">Paid করুন ও Memo তৈরি করুন</button>
      </form>` : ''}
    </div>`;
  }
  function bindSalAlim() {
    const rateForm = document.getElementById('salRateForm');
    if (rateForm) rateForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const rate = Number(new FormData(ev.target).get('rate'));
      try {
        await window.api(`/api/admin/users/${encodeURIComponent(salTeacherId)}`, {
          method: 'PUT', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ per_class_rate: rate }),
        });
        window.toast('রেট সেভ হয়েছে।');
        salTeachers = null;
        await loadSalaryTab();
      } catch (ex) { window.toast(ex.message, true); }
    });
    const payForm = document.getElementById('salAlimPayForm');
    if (payForm) payForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const payload = { teacher_id: salTeacherId, method: f.get('method') };
      if (f.get('class_count')) payload.class_count = Number(f.get('class_count'));
      else if (f.get('amount')) payload.amount = Number(f.get('amount'));
      else { window.toast('কয়টি ক্লাস অথবা কত টাকা — যেকোনো একটা দিন।', true); return; }
      if (!(await confirmModal('আলেম ক্লাসের বেতন পরিশোধ করা হয়েছে — নিশ্চিত?', 'পরিশোধ হয়েছে'))) return;
      try {
        const d = await window.api('/api/admin/salary/alim/pay', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        window.toast(d.email_status === 'sent' ? 'পেমেন্ট হয়েছে — Memo তৈরি হয়েছে, ইমেইল পাঠানো হয়েছে।'
          : d.email_status === 'no-email' ? 'পেমেন্ট হয়েছে — Memo তৈরি হয়েছে (শিক্ষকের ইমেইল নেই)।'
          : 'পেমেন্ট হয়েছে — Memo তৈরি হয়েছে, ইমেইল পাঠানো যায়নি।');
        await refreshSalary();
        if (d.memo) window.printSalaryMemo(d.memo);
      } catch (ex) { window.toast(ex.message, true); }
    });
  }


  // ---------- live class links tab (Google Meet, one link per year) ----------
  // The office sets one Meet link per year. Students see only their own
  // year's link (a join button in their panel); teachers see only the
  // years they teach. A year with no link shows "not set". Save = PUT
  // (upsert by year); Clear = DELETE. The current link (if any) is shown
  // as a clickable link so the office can check it opens the right Meet.
  async function loadLiveTab() {
    const host = document.getElementById('tab-live');
    const d = await window.api('/api/live-class');
    const byYear = new Map((d.links || []).map((l) => [l.year, l]));
    host.innerHTML = `<div class="card"><h3 data-i18n="admin.liveTitle">লাইভ ক্লাসের লিংক (Google Meet)</h3>
      <p class="muted">${window.t('admin.liveNote')}</p></div>
      ${[1, 2, 3, 4, 5].map((y) => {
        const l = byYear.get(y);
        return `<div class="card"><h3>${esc(window.yearName(y))}</h3>
          <p class="muted">${l && l.meet_link
            ? `<a href="${esc(l.meet_link)}" target="_blank" rel="noopener">${esc(l.meet_link)}</a>`
            : window.t('admin.liveNotSet')}</p>
          <form class="liveForm" data-year="${y}">
            <div class="field"><label data-i18n="admin.liveLinkLabel">Google Meet লিংক</label>
              <input name="meet_link" type="text" inputmode="url" placeholder="${esc(window.t('admin.liveLinkPh'))}" value="${esc(l && l.meet_link ? l.meet_link : '')}"></div>
            <div class="row">
              <button class="btn btn-em btn-sm" type="submit" data-i18n="admin.liveSave">সেভ করুন</button>
              ${l && l.meet_link ? `<button class="btn btn-ghost btn-sm" type="button" data-clear-live="${y}" data-i18n="admin.liveClear">মুছুন</button>` : ''}
            </div>
          </form></div>`;
      }).join('')}`;
    host.querySelectorAll('.liveForm').forEach((form) => form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const year = Number(form.dataset.year);
      const meet_link = new FormData(form).get('meet_link');
      try {
        await window.api('/api/admin/live-class', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ year, meet_link }) });
        window.toast(window.t('admin.liveSaved'));
        loadLiveTab();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    host.querySelectorAll('[data-clear-live]').forEach((b) => b.addEventListener('click', async () => {
      try {
        await window.api(`/api/admin/live-class?year=${b.dataset.clearLive}`, { method: 'DELETE' });
        window.toast(window.t('admin.liveCleared'));
        loadLiveTab();
      } catch (ex) { window.toast(ex.message, true); }
    }));
    if (window.applyExamLang) window.applyExamLang();
  }

  // Language toggle: re-render the current tab in the new language.
  // The exams-tab form is never re-rendered (its labels swap in place via
  // data-i18n); only the exams list reloads. Tabs with a create/edit form
  // (users, books, recordings) re-render only when the form is empty —
  // never wipe what the admin has typed. The exam-detail view is not
  // re-rendered (it has edit forms); it translates on its next open.
  function adminFormHasInput(form) {
    if (!form) return false;
    return [...form.querySelectorAll('input, textarea')].some((el) => {
      if (el.type === 'file' || el.type === 'hidden') return false;
      // A checkbox's value is its preset label, not something the admin
      // typed — a ticked subjects checkbox must not block re-rendering.
      if (el.type === 'checkbox' || el.type === 'radio') return false;
      // A number input still holding its default value (e.g. the teacher
      // rate 200 in the create form) is not something the admin typed.
      if (el.type === 'number') return el.value !== '' && el.value !== '0' && el.value !== el.defaultValue;
      return el.value.trim() !== '';
    });
  }
  if (window.onExamLangChange) window.onExamLangChange(() => {
    if (currentTab === 'exams') { loadExams(); return; }
    if (currentTab === 'bank') { loadBank(); return; }
    if (currentTab === 'import') {
      // Don't wipe a half-filled single-student form, or a just-shown
      // result (the Excel summary, or a new student's initial password —
      // the office needs to read it to tell the student). Static labels
      // still swap in place via data-i18n.
      const formBusy = adminFormHasInput(document.getElementById('singleStuForm'));
      const resultShown = ['singleStuResult', 'stuResult'].some((id) => (document.getElementById(id)?.textContent || '').trim());
      if (!formBusy && !resultShown) loadImport();
      return;
    }
    if (currentTab === 'results') { loadResultsTab(); return; }
    if (currentTab === 'sheet') { loadSheetTab(); return; }
    if (currentTab === 'users' && !adminFormHasInput(document.getElementById('userForm'))) { loadUsers(); return; }
    if (currentTab === 'books' && !adminFormHasInput(document.getElementById('bookForm'))) { loadBooksTab(); return; }
    if (currentTab === 'recordings' && !adminFormHasInput(document.getElementById('recForm'))) { loadRecordingsTab(); return; }
    if (currentTab === 'ratings') { loadRatingsTab(); return; }
    if (currentTab === 'salary') { loadSalaryTab(); return; }
    if (currentTab === 'live' && ![...document.querySelectorAll('#tab-live .liveForm')].some((f) => adminFormHasInput(f))) { loadLiveTab(); return; }
  });

  // ---------- boot ----------
  async function boot() {
    const user = await window.guard(['admin']);
    const host = document.getElementById('tab-exams');
    host.innerHTML = examFormHtml();
    if (window.applyExamLang) window.applyExamLang();
    document.getElementById('examType').addEventListener('change', () => { applyDefaults(); suggestTitle(); });
    document.getElementById('examSubject').addEventListener('change', suggestTitle);
    document.querySelector('#examForm [name="start_at"]').addEventListener('change', suggestTitle);
    document.getElementById('f_title').addEventListener('input', () => { titleAuto = false; });
    // Subject dropdown follows the selected year: only that year's books show.
    function applyYearSubjects() {
      const y = document.getElementById('examYear');
      const s = document.getElementById('examSubject');
      if (!y || !s) return;
      const prev = s.value;
      const list = subjectsForYear(y.value);
      s.innerHTML = list.map((v) => `<option>${v}</option>`).join('');
      if (list.includes(prev)) s.value = prev;
    }
    document.getElementById('examYear').addEventListener('change', applyYearSubjects);
    document.getElementById('examForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const payload = {
        title: f.get('title'), type: f.get('type'), subject: f.get('subject'), year: f.get('year'),
        start_at: toISO(f.get('start_at')), end_at: toISO(f.get('end_at')),
        duration_min: Number(f.get('duration_min')),
        marks_mcq: Number(f.get('marks_mcq')), marks_typed: Number(f.get('marks_typed')), marks_khata: Number(f.get('marks_khata')),
        req_mcq: Number(f.get('req_mcq')), req_typed: Number(f.get('req_typed')), req_khata: Number(f.get('req_khata')),
      };
      try {
        const d = await window.api('/api/admin/exams', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        window.toast('পরীক্ষা তৈরি হয়েছে। এবার প্রশ্ন বসান।');
        e.target.reset();
        titleAuto = true;
        applyDefaults();
        applyYearSubjects();
        loadExams();
        if (d && d.exam && d.exam.id) openExamDetail(d.exam.id, true);
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.getElementById('purgeBtn').addEventListener('click', async () => {
      if (!(await confirmModal('১ মাসের বেশি পুরোনো খাতার ছবি মুছে যাবে। নম্বর, মন্তব্য আর ফলাফল থেকে যাবে। নিশ্চিত তো?', 'মুছুন'))) return;
      try {
        const d = await window.api('/api/admin/photos/purge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) });
        const msg = d.deleted ? `${bn(d.deleted)}টি পুরোনো ছবি মোছা হয়েছে।` : 'মোছার মতো পুরোনো ছবি নেই।';
        document.getElementById('purgeMsg').textContent = msg;
        window.toast(msg);
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.getElementById('purgeDataBtn').addEventListener('click', async () => {
      if (!(await confirmModal('১ বছরের বেশি পুরোনো পরীক্ষা, তার প্রশ্ন, জমা দেওয়া উত্তর আর খাতার ছবি মুছে যাবে। রেজাল্ট Edufy-তে থাকে, এখান থেকে যাবে। ছাত্র-শিক্ষকের অ্যাকাউন্ট মোছা হবে না। নিশ্চিত তো?', 'মুছুন'))) return;
      try {
        const d = await window.api('/api/admin/data/purge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) });
        const msg = (d.exams || d.attempts) ? `${bn(d.exams)}টি পরীক্ষা, ${bn(d.attempts)}টি জমা, ${bn(d.questions)}টি প্রশ্ন মোছা হয়েছে।` : 'মোছার মতো ১ বছরের পুরোনো তথ্য নেই।';
        document.getElementById('purgeDataMsg').textContent = msg;
        window.toast(msg);
        loadExams();
      } catch (ex) { window.toast(ex.message, true); }
    });
    document.getElementById('admWho').textContent = `${user.name} (${user.id})`;
    showTab('home'); // the office sees the summary first
    window.refreshInviteBadge();
    window.refreshSupportBadge();
    loadExams();
    loadDrafts();
  }
  boot().catch(() => { /* redirect handled in guard */ });
})();
