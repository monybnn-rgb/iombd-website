// Student dashboard: my exams + my (published) results.
//
// The left menu (student.html + admin-menu.js + panel.js) opens one page at a
// time with setStudentView(); the first page is সারসংক্ষেপ (renderHome).
// Two separate exam pages:
//   "পরীক্ষার রুটিন" — the date-grouped routine (today's exam separate,
//     upcoming with per-date headings, finished last). Always visible once
//     the office creates the routine — including future exams.
//   "পরীক্ষার প্রশ্ন" — the exams with their questions. Questions are
//     available ONLY inside the exam window (start_at–end_at); before the
//     window the exam shows as locked with its start date/time (no
//     questions). On the exam day the student gets that day's questions
//     here (the "পরীক্ষা দিন" flow).
// Every exam card (in both views) has a "সিলেবাস" button: click it to see
// that book's syllabus (chapter range + names, page range, teacher advice).
// The syllabus stays visible at any time — it comes from the same
// GET /api/student/exams response; only its presentation changed
// (click-to-view per exam instead of inline text).
(function () {
  'use strict';

  const TYPE_BADGE = { 'মাসিক': 'badge-gold', 'প্রথম সাময়িক': 'badge-done', 'দ্বিতীয় সাময়িক': 'badge-done', 'বার্ষিক পরীক্ষা': 'badge-done' };

  let examsData = [];
  let examsLoaded = false;
  let examsError = '';
  let view = 'home'; // the page that is open
  let resultsData = null;
  let booksLoaded = false;
  let recData = null; // { books, recordings } from GET /api/recordings
  let recLoaded = false;
  let myRatings = {};
  let quranData = null; // কোরআন ক্লাস student: routine + teacher + books ONLY (never salary/fee) // { recording_id: { stars, comment } } — my own ratings, from GET /api/student/ratings

  function statusBadge(e) {
    if (e.status === 'open') return '<span class="badge badge-open">' + window.t('student.badgeOpen') + '</span>';
    if (e.status === 'upcoming') return '<span class="badge badge-soon">' + window.t('student.badgeSoon') + '</span>';
    return '<span class="badge badge-closed">' + window.t('student.badgeClosed') + '</span>';
  }

  // Syllabus toggle: click "সিলেবাস" on an exam card to show/hide that
  // exam's syllabus. Exposed on window so the mock harness can drive it.
  window.toggleSyllabus = function (id) {
    const box = document.querySelector('[data-sylbox="' + id + '"]');
    const btn = document.querySelector('[data-syl="' + id + '"]');
    if (!box || !btn) return;
    box.hidden = !box.hidden;
    btn.textContent = box.hidden ? window.t('student.sylShow') : window.t('student.sylHide');
    btn.setAttribute('aria-expanded', String(!box.hidden));
  };

  function syllabusBlock(e) {
    const inner = e.syllabus ? syllabusHtml(e.syllabus) : '<p class="muted">' + window.t('student.sylNone') + '</p>';
    return `<div class="row"><button type="button" class="btn btn-ghost btn-sm" data-syl="${esc(e.id)}" aria-expanded="false">${window.t('student.sylShow')}</button></div>
      <div data-sylbox="${esc(e.id)}" hidden>${inner}</div>`;
  }

  // Action row for an exam card. Same take-exam flow in both views; the
  // questions view additionally locks upcoming exams with their start time.
  function actionHtml(e, mode) {
    const att = e.attempt;
    if (e.status === 'open' && !att) {
      return `<a class="btn btn-em" href="/campus/take.html?exam=${encodeURIComponent(e.id)}">${window.t('student.takeBtn')}</a>`;
    }
    if (e.status === 'open' && att && att.status === 'in_progress') {
      return `<a class="btn btn-em" href="/campus/take.html?attempt=${encodeURIComponent(att.id)}">${window.t('student.continueBtn')}</a>`;
    }
    if (att && att.status !== 'in_progress') {
      let h = '<span class="badge badge-done">' + window.t('student.badgeDone') + '</span>';
      if (e.result_published) {
        h += ` <a class="btn btn-ghost btn-sm" href="/campus/result.html?attempt=${encodeURIComponent(att.id)}">${window.t('student.resultBtn')}</a>`;
      } else {
        h += ' <span class="muted">' + window.t('student.resultNotPub') + '</span>';
      }
      return h;
    }
    if (e.status === 'upcoming') {
      // Questions view: locked — start date/time shown, no questions yet.
      if (mode === 'questions') return '';
      return `<span class="muted">${window.t('student.startsAt')}${fmtDT(e.start_at)}</span>`;
    }
    return '<span class="muted">' + window.t('student.timeUp') + '</span>';
  }

  function examCard(e, mode) {
    const counts = e.counts || { mcq: 0, typed: 0, khata: 0 };
    const locked = mode === 'questions' && e.status === 'upcoming'
      ? `<p class="locked">${window.t('student.locked')}${fmtDT(e.start_at)}</p>`
      : '';
    const action = actionHtml(e, mode);
    return `<div class="card">
      <div class="row between">
        <h3>${esc(e.title)}</h3>
        ${statusBadge(e)}
      </div>
      <p><span class="badge ${TYPE_BADGE[e.type] || 'badge-done'}">${esc(e.type)}</span> ${esc(e.subject)}${e.teacher ? ` · ${window.t('student.teacher')}${esc(e.teacher)}` : ''}</p>
      <p class="muted">সময়: ${fmtRange(e.start_at, e.end_at)} · ${bn(e.duration_min)} ${window.t('student.minutes')} · ${window.t('student.totalMarks')} ${bn(e.total_marks)} ${window.t('student.marksWord')}</p>
      <p class="muted">প্রশ্ন: টিক-মার্ক ${bn(counts.mcq)}টি · টাইপ ${bn(counts.typed)}টি · খাতা ${bn(counts.khata)}টি</p>
      ${locked}
      ${syllabusBlock(e)}
      ${action ? `<div class="row">${action}</div>` : ''}
    </div>`;
  }

  // Date-grouped exam list (Dhaka time): today's exams separate and
  // highlighted, then upcoming (per-date headings), then finished.
  // Same grouping in both views — only the card's action differs.
  // Grouped by STATUS, not just by start date: an exam whose window is
  // still open (status 'open') belongs with today's exams even if it
  // started on an earlier date (e.g. the demo exam's wide window) — the
  // old start-date-only grouping put it under "শেষ হওয়া পরীক্ষা" while
  // its badge said চলছে. "আজকের পরীক্ষা" = open now + starting today;
  // "আগামী পরীক্ষা" = upcoming, starting after today; "শেষ হওয়া
  // পরীক্ষা" = closed (window over).
  function groupHtml(exams, mode) {
    const today = todayKey();
    const openExams = exams.filter((e) => e.status === 'open');
    const todayUpcoming = exams.filter((e) => e.status === 'upcoming' && dayKey(e.start_at) === today);
    const todayExams = [...openExams, ...todayUpcoming]
      .filter((e, i, arr) => arr.findIndex((x) => x.id === e.id) === i)
      .sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
    const futureGroups = {};
    exams.filter((e) => e.status === 'upcoming' && dayKey(e.start_at) > today).forEach((e) => {
      const k = dayKey(e.start_at);
      (futureGroups[k] = futureGroups[k] || []).push(e);
    });
    const futureDays = Object.keys(futureGroups).sort();
    const pastGroups = {};
    exams.filter((e) => e.status === 'closed').forEach((e) => {
      const k = dayKey(e.start_at);
      (pastGroups[k] = pastGroups[k] || []).push(e);
    });
    const pastDays = Object.keys(pastGroups).sort().reverse();
    let html = `<h2>${window.t('student.todayTitle')} <span class="badge badge-open">${window.t('student.todayBadge')}</span></h2>`;
    html += todayExams.length
      ? todayExams.map((e) => examCard(e, mode)).join('')
      : '<p class="empty">' + window.t('student.noExamToday') + '</p>';
    if (futureDays.length) {
      html += '<h2>' + window.t('student.upcomingTitle') + '</h2>';
      futureDays.forEach((k) => {
        html += `<h3>${fmtDay(futureGroups[k][0].start_at)}</h3>` + futureGroups[k].map((e) => examCard(e, mode)).join('');
      });
    }
    if (pastDays.length) {
      html += '<h2>' + window.t('student.finishedTitle') + '</h2>';
      pastDays.forEach((k) => {
        html += `<h3>${fmtDay(pastGroups[k][0].start_at)}</h3>` + pastGroups[k].map((e) => examCard(e, mode)).join('');
      });
    }
    return html;
  }

  function renderExams() {
    const examsEl = document.getElementById('examList');
    if (!examsEl || !examsLoaded) return;
    examsEl.innerHTML = examsData.length
      ? groupHtml(examsData, view)
      : '<p class="empty">' + window.t('student.noExams') + '</p>';
  }

  // Book downloads: only MY year's books (the server enforces it — a
  // student can never see another year's books). If the office has not set
  // my year yet, the server sends all years grouped by year. Exposed on
  // window so the mock harness can drive it. The fetched data is cached
  // (booksData) and the render is split out (renderBooks) so a language
  // toggle re-renders INSTANTLY from the cache — the old code re-fetched
  // first, so the section sat in the previous language until the network
  // round-trip finished (on live D1 that looked like it never switched).
  let booksData = null;
  function renderBooks(d) {
    const host = document.getElementById('bookList');
    if (!host) return;
    const books = d.books || [];
    const head = d.year
      ? `<h2>${window.t('student.booksTitle')} (${esc(window.yearName(d.year))})</h2>`
      : `<h2>${window.t('student.booksTitleAll')}</h2><p class="muted">${window.t('student.booksNoYear')}</p>`;
    host.innerHTML = head + window.booksHtml(books);
  }
  window.loadBooks = async function () {
    const host = document.getElementById('bookList');
    if (!host) return;
    if (booksData) { renderBooks(booksData); return; }
    try {
      const d = await window.api('/api/books');
      booksData = d;
      renderBooks(d);
      booksLoaded = true;
    } catch (ex) {
      host.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
  };
  // Re-render from the cache now, then refresh the data in the background
  // (so the list stays fresh without ever showing the old language).
  function refreshBooks() {
    if (!booksData) { window.loadBooks(); return; }
    renderBooks(booksData);
    window.api('/api/books').then((d) => { booksData = d; renderBooks(d); }).catch(() => { /* keep cache */ });
  }

  // Class recordings: only MY year's recordings (the server enforces it —
  // a student can never see another year's recordings; teachers get 403
  // and have no recordings option at all). Pick a book, then its class
  // dates appear newest first, each with a "রেকর্ড দেখুন" button that
  // opens the YouTube link. Exposed on window so the mock harness can
  // drive it. The fetched data is cached (recData) and the render is
  // split out (renderRecordings) so a language toggle re-renders
  // INSTANTLY from the cache — the old code re-fetched first, so the
  // section sat in the previous language until the network round-trip
  // finished (on live D1 that looked like it never switched back).
  function renderRecordings(d) {
    const host = document.getElementById('recList');
    if (!host) return;
    // Never wipe a rating form the student is filling in (same rule as
    // the password card) — the list refreshes again next time.
    if (host.querySelector('[data-ratebox] [data-rate-stars]')) return;
    // Keep the book the student already picked (a language toggle or a
    // background refresh must not reset the picker to the first book).
    const prevBook = document.getElementById('recBook')?.value || null;
    const books = d.books || [];
    const head = d.year
      ? `<h2>${window.t('student.recTitle')} (${esc(window.yearName(d.year))})</h2>`
      : `<h2>${window.t('student.recTitleAll')}</h2><p class="muted">${window.t('student.recNoYear')}</p>`;
    if (!books.length) {
      host.innerHTML = head + '<p class="empty">' + window.t('student.recNone') + '</p>';
      return;
    }
    const multiYear = new Set((d.recordings || []).map((r) => r.year)).size > 1;
    const opts = books.map((b) => {
      // The newest recording of this book (list is date-DESC) carries the
      // book's current teacher — show it beside the book name so students
      // can see who teaches each book.
      const rec = (d.recordings || []).find((r) => r.book === b);
      let label = b;
      if (rec) {
        if (multiYear) label += ` (${rec.year_name || window.yearName(rec.year)})`;
        if (rec.teacher_name) label += ` — ${rec.teacher_name}`;
      }
      return `<option value="${esc(b)}">${esc(label)}</option>`;
    }).join('');
    host.innerHTML = head + `<div class="card"><div class="field"><label>${window.t('student.recPickBook')}</label>
      <select id="recBook">${opts}</select></div></div>
      <div id="recDates"></div>`;
    const sel = document.getElementById('recBook');
    if (prevBook && books.includes(prevBook)) sel.value = prevBook;
    const renderRecBook = () => {
      const sel = document.getElementById('recBook');
      const list = (d.recordings || []).filter((r) => r.book === (sel ? sel.value : books[0]));
      document.getElementById('recDates').innerHTML = window.recordingsHtml(list, myRatings);
    };
    document.getElementById('recBook').addEventListener('change', renderRecBook);
    // Rating clicks are delegated on the host (the list is re-rendered
    // whenever the book filter changes, so per-row listeners would die).
    if (!host.dataset.rateBound) {
      host.dataset.rateBound = '1';
      host.addEventListener('click', (e) => {
        const open = e.target.closest('[data-rate-rec]');
        if (open) { openRatingForm(open.dataset.rateRec); return; }
        const star = e.target.closest('[data-rate-star]');
        if (star) { pickStars(star.closest('[data-ratebox]'), Number(star.dataset.rateStar)); return; }
        const submit = e.target.closest('[data-rate-submit]');
        if (submit) submitRating(submit.dataset.rateSubmit);
      });
    }
    renderRecBook();
  }

  // The student's own ratings — fetched once with the recordings, so each
  // row can show either its "⭐ রেটিং দিন" button or the rating already
  // given (one rating per class, never re-submitted).
  async function loadMyRatings() {
    try {
      const d = await window.api('/api/student/ratings');
      myRatings = {};
      for (const r of (d.ratings || [])) myRatings[r.recording_id] = { stars: r.stars, comment: r.comment || '' };
    } catch { myRatings = {}; }
  }

  // Open the rating form for one class (inside that row's [data-ratebox]):
  // class info (book, date, teacher name), "ক্লাসটি কেমন লেগেছে?" with 5
  // tappable stars, an optional comment box, and "রেটিং জমা দিন".
  function openRatingForm(recId) {
    const rec = (recData?.recordings || []).find((r) => r.id === recId);
    const box = document.querySelector(`[data-ratebox="${CSS.escape(recId)}"]`);
    if (!rec || !box) return;
    if (myRatings[recId]) return; // already rated — the badge shows instead
    box.innerHTML = `<div class="card">
      <p><b>${esc(rec.book)}</b> · ${esc(window.fmtDay(rec.class_date + 'T00:00:00Z'))}${rec.teacher_name ? ` · 👨‍🏫 ${esc(rec.teacher_name)}` : ''}</p>
      <div class="field"><label>${window.t('rating.howWas')}</label>
        <div data-rate-stars="0">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star-pick" data-rate-star="${n}" aria-label="${n}">★</button>`).join('')}</div>
        <p class="hint" data-rate-word></p>
      </div>
      <div class="field"><textarea data-rate-comment rows="2" maxlength="1000" placeholder="${esc(window.t('rating.commentPh'))}"></textarea></div>
      <div class="row"><button class="btn btn-gold" type="button" data-rate-submit="${esc(recId)}">${window.t('rating.submit')}</button></div>
      <p class="hint">${window.t('rating.onePerClass')}</p>
    </div>`;
    pickStars(box, 0);
  }

  // Highlight the first n stars in the open form + show the word for the
  // selected value (4 = "খুব ভালো", 5 = "অসাধারণ", …). n = 0 clears.
  function pickStars(box, n) {
    if (!box) return;
    box.querySelectorAll('.star-pick').forEach((b) => b.classList.toggle('on', Number(b.dataset.rateStar) <= n));
    const wrap = box.querySelector('[data-rate-stars]');
    if (wrap) wrap.dataset.rateStars = String(n);
    const word = box.querySelector('[data-rate-word]');
    if (word) word.textContent = n ? `${window.bn(n)} / ${window.bn(5)} — ${window.t('rating.w' + n)}` : '';
  }

  async function submitRating(recId) {
    const box = document.querySelector(`[data-ratebox="${CSS.escape(recId)}"]`);
    if (!box) return;
    const stars = Number(box.querySelector('[data-rate-stars]')?.dataset.rateStars || 0);
    if (!stars) { window.toast(window.t('rating.pickFirst'), true); return; }
    const comment = box.querySelector('[data-rate-comment]')?.value.trim() || '';
    const btn = box.querySelector('[data-rate-submit]');
    if (btn) btn.disabled = true;
    try {
      const d = await window.api('/api/student/ratings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ recording_id: recId, stars, comment }) });
      myRatings[recId] = { stars: d.rating.stars, comment: d.rating.comment || '' };
      // Green confirmation box (per the design), and the row now shows
      // the submitted rating instead of the button.
      box.innerHTML = `<div class="rate-ok"><div class="big">✅ ${window.t('rating.thanks')}</div>${window.t('rating.saved')}</div>`;
      const area = document.querySelector(`[data-rate-area="${CSS.escape(recId)}"]`);
      if (area) area.innerHTML = window.ratedBadgeHtml(myRatings[recId]);
    } catch (e) {
      if (btn) btn.disabled = false;
      window.toast(e.message, true);
      // A 409 (already rated) means the rating exists — re-fetch so the
      // row shows the rated badge instead of the form.
      if (/আগেই দেওয়া/.test(e.message)) { await loadMyRatings(); renderRecordings(recData); }
    }
  }

  window.loadRecordings = async function () {
    const host = document.getElementById('recList');
    if (!host) return;
    if (recData) { renderRecordings(recData); return; }
    try {
      const [d, _r] = await Promise.all([window.api('/api/recordings'), loadMyRatings()]);
      recData = d;
      renderRecordings(d);
      recLoaded = true;
    } catch (ex) {
      host.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
  };
  // Re-render from the cache now, then refresh the data in the background
  // (so the list stays fresh without ever showing the old language).
  function refreshRecordings() {
    if (!recData) { window.loadRecordings(); return; }
    renderRecordings(recData);
    window.api('/api/recordings').then((d) => { recData = d; renderRecordings(d); }).catch(() => { /* keep cache */ });
    loadMyRatings().then(() => renderRecordings(recData));
  }

  // Live class link: only MY year's Google Meet link (the server enforces
  // it — a student can never see another year's link). A big join button
  // at the top of the panel, always visible above the tabs. Exposed on
  // window so the mock harness can drive it. Cached (liveData) and the
  // render is split out (renderLiveClass) so a language toggle re-renders
  // INSTANTLY from the cache, like books/recordings.
  let liveData = null;
  let liveLoaded = false;
  function renderLiveClass(d) {
    const host = document.getElementById('liveClassCard');
    if (!host) return;
    const links = d.links || [];
    let inner = `<p class="muted">${window.t('student.liveTime')}</p>`;
    if (!d.year) {
      inner += `<div class="card"><p class="muted">${window.t('student.liveNoYear')}</p></div>`;
    } else if (!links.length || !links[0].meet_link) {
      inner += `<div class="card"><p class="muted">${window.t('student.liveNoLink')}</p></div>`;
    } else {
      const l = links[0];
      inner += `<div class="card"><div class="row between"><div><h3>${esc(l.year_name)}</h3></div>
        <a class="btn btn-em" href="${esc(l.meet_link)}" target="_blank" rel="noopener">${window.t('student.liveJoinBtn')}</a></div></div>`;
    }
    host.innerHTML = inner;
  }
  window.loadLiveClass = async function () {
    const host = document.getElementById('liveClassCard');
    if (!host) return;
    if (liveData) { renderLiveClass(liveData); return; }
    try {
      const d = await window.api('/api/live-class');
      liveData = d;
      renderLiveClass(d);
      liveLoaded = true;
    } catch (ex) {
      host.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
  };
  function refreshLiveClass() {
    if (!liveData) { window.loadLiveClass(); return; }
    renderLiveClass(liveData);
    window.api('/api/live-class').then((d) => { liveData = d; renderLiveClass(d); }).catch(() => { /* keep cache */ });
  }

  // Open one page of the menu. Exposed on window so the mock harness can
  // drive it. The routine and the questions share one list (#examList).
  const SECTION = { routine: 'exams', questions: 'exams' };
  window.setStudentView = function (v) {
    if (!window.panel.has(v)) return;
    view = v;
    window.panel.open(v, SECTION[v] || v);
    if (v === 'home') renderHome();
    else if (v === 'books') { if (!quranData && !booksLoaded) window.loadBooks(); }
    else if (v === 'recordings') { if (!recLoaded) window.loadRecordings(); }
    else if (SECTION[v]) renderExams();
  };

  // ---------- সারসংক্ষেপ (first page) ----------
  // Every number comes from the same requests as the pages themselves.
  function renderHome() {
    const host = document.getElementById('homeBody');
    if (!host || view !== 'home') return;
    const P = window.panel, t = (k) => window.t('panel.' + k);
    if (quranData) { host.innerHTML = quranHome(); return; }
    const running = examsData.filter((e) => e.status === 'open' && (!e.attempt || e.attempt.status === 'in_progress'));
    const coming = examsData.filter((e) => e.status === 'upcoming').sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
    const next = running[0] || coming[0];
    const res = resultsData && resultsData[0];
    const rec = recData && [...(recData.recordings || [])].sort((a, b) => String(b.class_date).localeCompare(String(a.class_date)))[0];
    const inv = window.inviteInfo;
    const links = ((liveData && liveData.links) || []).filter((l) => l.meet_link);
    const wait = (ok) => (ok ? t('none') : '…');
    const row = (e) => {
      const go = e.attempt ? 'attempt=' + encodeURIComponent(e.attempt.id) : 'exam=' + encodeURIComponent(e.id);
      return P.row(e.title, (e.subject ? e.subject + ' · ' : '') + P.dateTime(e.start_at), e.status === 'open'
        ? `<a class="btn btn-em" href="/campus/take.html?${go}">${e.attempt ? window.t('student.continueBtn') : t('take')}</a>`
        : `<span class="badge badge-soon">${t('soon')}</span>`);
    };
    const list = [...running, ...coming].slice(0, 3);
    host.innerHTML = links.map((l) => P.live(l, window.t('student.liveTime'))).join('')
      + P.cards([
        P.card('routine', t('nextExam'), next ? (next.status === 'open' ? t('examNow') : P.date(next.start_at)) : wait(examsLoaded), next ? next.title : ''),
        P.card('results', t('lastResult'), res ? `${P.num(res.total_marks)} / ${P.num(res.max_marks)}` : wait(resultsData), res ? res.title : ''),
        P.card('recordings', t('newRec'), rec ? P.date(rec.class_date + 'T00:00:00Z') : wait(recData), rec ? rec.book : ''),
        P.card('invite', t('inviteBal'), inv ? P.taka(inv.balance) : '…', t('inviteBalNote'), 'gold'),
      ])
      + P.head(t('nextExam'), 'routine', t('fullRoutine'))
      + (list.length ? P.box(list.map(row)) : `<p class="empty">${examsLoaded ? t('noExams') : esc(examsError) || window.t('common.loading')}</p>`);
  }
  function quranHome() {
    const P = window.panel, t = (k) => window.t('panel.' + k), d = quranData;
    const routine = d.routine || [], books = d.books || [], next = P.nextClass(routine);
    return (d.notice ? `<div class="card"><p style="color:#8c1d1d"><b>${esc(d.notice)}</b></p></div>` : '')
      + P.cards([
        P.card('quran', t('myTeacher'), d.teacher ? esc(d.teacher.name) : t('noTeacher'), t('quranClass')),
        P.card('quran', t('nextClass'), next ? (next.today ? t('today') : esc(next.day_name)) : t('none'), next ? window.routineTime(next) : ''),
      ])
      + P.head(window.t('panel.classRoutine'), 'quran', t('seeAll'))
      + (routine.length ? P.box(routine.map((r) => P.row(r.day_name, '', `<span class="badge badge-gold">${esc(window.routineTime(r))}</span>`))) : `<p class="empty">${t('noRoutine')}</p>`)
      + (books.length ? P.head(window.t('panel.books'), 'books', t('seeAll')) + quranBooksHtml(books.slice(0, 3)) : '');
  }
  const quranBooksHtml = (books) => window.panel.box(books.map((b) => window.panel.row(b.title, '',
    `<a class="btn btn-em btn-sm" href="${esc(b.download_url)}" target="_blank" rel="noopener">ডাউনলোড করুন</a>`)));

  function bindLists() {
    const list = document.getElementById('examList');
    if (list) {
      list.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-syl]');
        if (b) window.toggleSyllabus(b.dataset.syl);
      });
    }
  }

  // Password change card. Exposed on window so the mock harness can drive it.
  window.renderPwCard = function () {
    const host = document.getElementById('pwCard');
    if (!host) return;
    host.innerHTML = `<div class="card"><h3>${window.t('student.pwTitle')}</h3>
      <p class="muted">${window.t('student.pwNote')}</p>
      <form id="pwForm">
        <div class="field"><label>${window.t('student.pwCurrent')}</label><input type="password" name="current_password" required autocomplete="current-password"></div>
        <div class="field"><label>${window.t('student.pwNew')}</label><input type="password" name="new_password" required minlength="6" autocomplete="new-password"></div>
        <div class="field"><label>${window.t('student.pwConfirm')}</label><input type="password" name="confirm" required minlength="6" autocomplete="new-password"></div>
        <button class="btn btn-em" type="submit">${window.t('student.pwBtn')}</button>
      </form></div>`;
    document.getElementById('pwForm').addEventListener('submit', async (ev) => {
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
  };


  // কোরআন ক্লাস student panel: ONLY routine, class time, teacher name
  // and book downloads. No salary/fee/due information exists here.
  function renderQuranPanel() {
    const host = document.getElementById('quranPanel');
    if (!host || !quranData) return;
    const d = quranData;
    const routine = d.routine || [];
    const books = d.books || [];
    host.innerHTML = `
      ${d.notice ? `<div class="card"><p style="color:#8c1d1d"><b>${esc(d.notice)}</b></p></div>` : ''}
      <div class="card"><h3>আমার শিক্ষক</h3>
        ${d.teacher ? `<p style="font-size:1.2rem"><b>${esc(d.teacher.name)}</b></p>
        <p class="muted">কোরআন ক্লাস${d.start_date ? ' · ক্লাস শুরু ' + esc(window.fmtDay(d.start_date + 'T00:00:00Z')) : ''}</p>`
        : '<p class="muted">এখনো শিক্ষক দেওয়া হয়নি — অফিসে যোগাযোগ করুন।</p>'}
      </div>
      <div class="card"><h3>আমার ক্লাসের রুটিন</h3>
        ${routine.length ? routine.map((r) => `<div class="row between" style="padding:8px 0;border-bottom:1px dashed #ddd2b8">
          <b>${esc(r.day_name)}</b><span class="badge badge-gold">${esc(window.routineTime(r))}</span></div>`).join('')
        : '<p class="muted">এখনো রুটিন দেওয়া হয়নি — অফিস থেকে রুটিন তৈরি হলে এখানে দেখা যাবে।</p>'}
      </div>`;
    document.getElementById('bookList').innerHTML = books.length ? quranBooksHtml(books) : '<p class="empty">এখনো বই দেওয়া হয়নি।</p>';
  }

  async function load() {
    bindLists();
    window.renderPwCard();
    try {
      const q = await window.api('/api/student/quran');
      if (q && q.quran) { quranData = q; renderQuranPanel(); window.panel.start('quran', window.setStudentView); return; }
    } catch { /* fall through to the Alim panel */ }
    window.panel.start('alim', window.setStudentView);
    window.loadLiveClass().then(renderHome);
    window.loadRecordings().then(renderHome); // newest recording on the first page
    const examsEl = document.getElementById('examList');
    try {
      const d = await window.api('/api/student/exams');
      examsData = d.exams || [];
      examsLoaded = true;
      renderExams();
      renderHome();
    } catch (ex) {
      examsEl.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      examsError = ex.message;
      renderHome();
    }
    loadResults();
  }

  // Published results list. Separate so the language toggle can re-render
  // it without re-binding tabs or the password form.
  async function loadResults() {
    const resEl = document.getElementById('resultList');
    if (!resEl) return;
    try {
      const r = await window.api('/api/student/results');
      resultsData = r.results;
      renderHome();
      resEl.innerHTML = r.results.length
        ? r.results.map((x) => `<div class="card"><div class="row between">
            <div><h3>${esc(x.title)}</h3>
            <p class="muted">${esc(x.type)} · ${esc(x.subject)} · জমা: ${fmtDT(x.submitted_at)}</p></div>
            <div style="text-align:right"><div style="font-size:1.4rem;font-weight:800;color:#0b3d2e">${bn(x.total_marks)} / ${bn(x.max_marks)}</div>
            <a class="btn btn-ghost btn-sm" href="/campus/result.html?attempt=${encodeURIComponent(x.attempt_id)}">${window.t('admin.view')}</a></div>
          </div></div>`).join('')
        : '<p class="empty">' + window.t('student.noResults') + '</p>';
    } catch (ex) {
      resEl.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
  }

  // Language toggle: re-render the lists in the new language. The
  // password card is re-rendered only if nothing has been typed in it yet
  // — never wipe a half-typed password change. Books/recordings re-render
  // from their cache FIRST (instant), then refresh in the background.
  if (window.onExamLangChange) window.onExamLangChange(() => {
    renderHome();
    if (quranData) { renderQuranPanel(); const f2 = document.getElementById('pwForm'); if (!f2 || ![...f2.querySelectorAll('input')].some((i) => i.value)) window.renderPwCard(); return; }
    renderExams();
    loadResults();
    if (liveLoaded) refreshLiveClass();
    if (booksLoaded) refreshBooks();
    if (recLoaded) refreshRecordings();
    const f = document.getElementById('pwForm');
    if (!f || ![...f.querySelectorAll('input')].some((i) => i.value)) window.renderPwCard();
  });

  document.addEventListener('campus-invite', renderHome);

  window.guard(['student']).then(load).catch(() => { /* redirect handled in guard */ });
})();
