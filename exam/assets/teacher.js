// Teacher dashboard: scripts for ALL my subjects (all together), with
// marking progress, plus question creation (any of my subjects) and my
// bank questions.
(function () {
  'use strict';

  // The teacher's subjects come from /api/auth/me (users.subjects JSON,
  // falling back to the old single users.subject for old accounts).
  function mySubjects(user) {
    if (!user) return [];
    try {
      const arr = JSON.parse(user.subjects || 'null');
      if (Array.isArray(arr)) {
        const out = arr.map((s) => String(s || '').trim()).filter(Boolean);
        if (out.length) return [...new Set(out)];
      }
    } catch { /* fall through to the single subject */ }
    return user.subject ? [String(user.subject).trim()] : [];
  }

  function typeBn(t) { return t === 'mcq' ? window.t('teacher.qMcq') : t === 'typed' ? window.t('teacher.qTyped') : window.t('teacher.qKhata'); }
  let me = null; // logged-in teacher (for the routine's teacher name)
  let lastRoutineExams = null; // last routine data, for the language listener
  let lastRoutineTeacher = '';

  async function load() {
    const el = document.getElementById('scriptList');
    let d;
    try {
      d = await window.api('/api/teacher/scripts');
    } catch (ex) {
      el.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      return;
    }
    if (!d.scripts.length) {
      el.innerHTML = '<p class="empty">' + window.t('teacher.noScripts') + '</p>';
      return;
    }
    el.innerHTML = `<table class="tbl card"><thead><tr>
      <th>${window.t('teacher.studentCol')}</th><th>${window.t('teacher.examCol')}</th><th>${window.t('teacher.submittedCol')}</th><th>${window.t('teacher.markedCol')}</th><th>${window.t('teacher.totalCol')}</th><th></th>
    </tr></thead><tbody>` + d.scripts.map((s) => {
      const done = s.written_marked >= s.written_total;
      return `<tr>
        <td><b>${esc(s.student_name)}</b><br><span class="muted">${esc(s.student_id)}</span></td>
        <td>${esc(s.exam_title)}${s.marks_locked ? ' <span class="badge badge-closed">' + window.t('teacher.locked') + '</span>' : ''}<br><span class="muted">${s.exam_subject ? esc(s.exam_subject) + ' · ' : ''}${esc(s.exam_type)}</span></td>
        <td>${fmtDT(s.submitted_at)}</td>
        <td>${bn(s.written_marked)} / ${bn(s.written_total)} ${done ? '<span class="badge badge-open">' + window.t('teacher.markingDone') + '</span>' : '<span class="badge badge-soon">' + window.t('teacher.markingLeft') + '</span>'}</td>
        <td><b>${bn(s.total_marks)}</b></td>
        <td><a class="btn btn-em btn-sm" href="/exam/mark.html?attempt=${encodeURIComponent(s.attempt_id)}">${window.t('teacher.viewScript')}</a></td>
      </tr>`;
    }).join('') + '</tbody></table>';
  }

  // ---------- exam routine (my subject's exams, grouped by date) ----------
  function routineCard(e, teacherName) {
    const now = Date.now();
    const start = Date.parse(e.start_at), end = Date.parse(e.end_at);
    const status = now < start ? 'upcoming' : now <= end ? 'open' : 'closed';
    const badge = status === 'open' ? '<span class="badge badge-open">' + window.t('student.badgeOpen') + '</span>'
      : status === 'upcoming' ? '<span class="badge badge-soon">' + window.t('student.badgeSoon') + '</span>'
      : '<span class="badge badge-closed">' + window.t('student.badgeClosed') + '</span>';
    return `<div class="card">
      <div class="row between"><h3>${esc(e.title)}</h3>${badge}</div>
      <p><span class="badge badge-done">${esc(e.type)}</span> ${esc(e.subject)} · ${window.t('student.teacher')}${esc(teacherName)}</p>
      <p class="muted">সময়: ${fmtRange(e.start_at, e.end_at)}</p>
      ${e.syllabus ? syllabusHtml(e.syllabus) : '<p class="muted">' + window.t('teacher.sylNone2') + '</p>'}
      ${status === 'open' ? '<p class="muted">' + window.t('teacher.examRunning') + '</p>' : ''}
    </div>`;
  }
  function renderRoutine(exams, teacherName) {
    const el = document.getElementById('routineList');
    if (!exams.length) {
      el.innerHTML = '<p class="empty">' + window.t('teacher.noRoutine') + '</p>';
      return;
    }
    // Grouped by STATUS (same as the student routine): an exam whose window
    // is still open belongs with today's exams even if it started earlier
    // (e.g. the demo exam's wide window) — the old start-date-only
    // grouping put it under "শেষ হওয়া পরীক্ষা" while its badge said চলছে.
    const today = todayKey();
    const openExams = exams.filter((e) => {
      const now = Date.now();
      return now >= Date.parse(e.start_at) && now <= Date.parse(e.end_at);
    });
    const todayUpcoming = exams.filter((e) => Date.parse(e.start_at) > Date.now() && dayKey(e.start_at) === today);
    const todayExams = [...openExams, ...todayUpcoming]
      .filter((e, i, arr) => arr.findIndex((x) => x.id === e.id) === i)
      .sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
    const futureGroups = {};
    exams.filter((e) => Date.parse(e.start_at) > Date.now() && dayKey(e.start_at) > today).forEach((e) => {
      const k = dayKey(e.start_at);
      (futureGroups[k] = futureGroups[k] || []).push(e);
    });
    const futureDays = Object.keys(futureGroups).sort();
    const pastGroups = {};
    exams.filter((e) => Date.now() > Date.parse(e.end_at)).forEach((e) => {
      const k = dayKey(e.start_at);
      (pastGroups[k] = pastGroups[k] || []).push(e);
    });
    const pastDays = Object.keys(pastGroups).sort().reverse();
    let html = `<h3>${window.t('student.todayTitle')} <span class="badge badge-open">${window.t('student.todayBadge')}</span></h3>`;
    html += todayExams.length
      ? todayExams.map((e) => routineCard(e, teacherName)).join('')
      : '<p class="empty">' + window.t('student.noExamToday') + '</p>';
    if (futureDays.length) {
      html += '<h3>' + window.t('student.upcomingTitle') + '</h3>';
      futureDays.forEach((k) => {
        html += `<h3>${fmtDay(futureGroups[k][0].start_at)}</h3>` + futureGroups[k].map((e) => routineCard(e, teacherName)).join('');
      });
    }
    if (pastDays.length) {
      html += '<h3>' + window.t('student.finishedTitle') + '</h3>';
      pastDays.forEach((k) => {
        html += `<h3>${fmtDay(pastGroups[k][0].start_at)}</h3>` + pastGroups[k].map((e) => routineCard(e, teacherName)).join('');
      });
    }
    el.innerHTML = html;
  }

  // ---------- exam syllabus (my subject's exams) ----------
  async function loadSyllabus(user) {
    const el = document.getElementById('sylList');
    let d;
    try {
      d = await window.api('/api/teacher/syllabus');
    } catch (ex) {
      el.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      document.getElementById('routineList').innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      return;
    }
    lastRoutineExams = d.exams || [];
    lastRoutineTeacher = user ? user.name : '';
    renderRoutine(lastRoutineExams, lastRoutineTeacher);
    if (!d.exams.length) {
      el.innerHTML = '<p class="empty">' + window.t('teacher.noRoutine') + '</p>';
      return;
    }
    el.innerHTML = d.exams.map((e) => {
      const s = e.syllabus || {};
      return `<div class="card" data-exam="${esc(e.id)}">
      <div class="row between"><h3>${esc(e.title)}</h3>
      <span class="badge ${e.published ? 'badge-open' : 'badge-soon'}">${e.published ? window.t('teacher.published') : window.t('teacher.unpublished')}</span></div>
      <p class="muted">${esc(e.type)} · ${fmtDT(e.start_at)} — ${fmtDT(e.end_at)}</p>
      ${e.syllabus ? syllabusHtml(e.syllabus) : '<p class="muted">' + window.t('student.sylNone') + '</p>'}
      <form class="sylForm">
        <div class="grid2">
          <div class="field"><label data-i18n="teacher.sylFrom">অধ্যায় (থেকে)</label><input name="from_chapter" required value="${esc(s.from_chapter || '')}" placeholder="যেমন: ১ম অধ্যায়"></div>
          <div class="field"><label data-i18n="teacher.sylTo">অধ্যায় (পর্যন্ত)</label><input name="to_chapter" required value="${esc(s.to_chapter || '')}" placeholder="যেমন: ৩য় অধ্যায়"></div>
        </div>
        <div class="field"><label data-i18n="teacher.sylNames">অধ্যায়ের নাম (ঐচ্ছিক)</label><input name="chapter_names" value="${esc(s.chapter_names || '')}" placeholder="যেমন: আলিফ-বা ও হারাকাত, তানবীন, জযম"></div>
        <div class="grid2">
          <div class="field"><label data-i18n="teacher.sylPagesFrom">পৃষ্ঠা (থেকে, ঐচ্ছিক)</label><input name="pages_from" type="number" min="1" value="${s.pages_from || ''}" placeholder="১"></div>
          <div class="field"><label data-i18n="teacher.sylPagesTo">পৃষ্ঠা (পর্যন্ত, ঐচ্ছিক)</label><input name="pages_to" type="number" min="1" value="${s.pages_to || ''}" placeholder="১০"></div>
        </div>
        <div class="field"><label data-i18n="teacher.sylAdvice">শিক্ষকের মতামত — কীভাবে পড়তে হবে (ঐচ্ছিক)</label><textarea name="advice" placeholder="যেমন: প্রতিদিন ১০ মিনিট করে পড়ুন — নতুন শব্দ মুখস্থ করে খাতায় লিখে অভ্যাস করুন।">${esc(s.advice || '')}</textarea></div>
        <div class="row">
          <button class="btn btn-em btn-sm" type="submit" data-i18n="teacher.sylSubmit">সিলেবাস জমা দিন</button>
          ${e.syllabus ? '<button class="btn btn-ghost btn-sm" type="button" data-clear data-i18n="teacher.sylClear">সিলেবাস মুছুন</button>' : ''}
        </div>
      </form>
    </div>`;
    }).join('');
    if (window.applyExamLang) window.applyExamLang();
    el.querySelectorAll('.sylForm').forEach((form) => {
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const examId = form.closest('[data-exam]').dataset.exam;
        const f = new FormData(form);
        const syllabus = {
          from_chapter: f.get('from_chapter'),
          to_chapter: f.get('to_chapter'),
          chapter_names: f.get('chapter_names'),
          pages_from: f.get('pages_from') ? Number(f.get('pages_from')) : undefined,
          pages_to: f.get('pages_to') ? Number(f.get('pages_to')) : undefined,
          advice: f.get('advice'),
        };
        try {
          await window.api('/api/teacher/syllabus', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ examId, syllabus }) });
          window.toast(window.t('teacher.sylSaved'));
          loadSyllabus(me);
        } catch (ex) { window.toast(ex.message, true); }
      });
      const clearBtn = form.querySelector('[data-clear]');
      if (clearBtn) clearBtn.addEventListener('click', async () => {
        if (!confirm(window.t('teacher.sylConfirmClear'))) return;
        const examId = form.closest('[data-exam]').dataset.exam;
        try {
          await window.api('/api/teacher/syllabus', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ examId, syllabus: null }) });
          window.toast(window.t('teacher.sylCleared'));
          loadSyllabus(me);
        } catch (ex) { window.toast(ex.message, true); }
      });
    });
  }

  // ---------- my bank questions ----------
  // (No book downloads here — books are for STUDENTS and ADMIN only,
  // Nazrin 2026-12-05. Teachers must not see the option at all.)
  async function loadMyQuestions() {
    const el = document.getElementById('tqList');
    let d;
    try {
      d = await window.api('/api/teacher/questions');
    } catch (ex) {
      el.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      return;
    }
    if (!d.questions.length) {
      el.innerHTML = '<p class="empty">' + window.t('teacher.noBank') + '</p>';
      return;
    }
    const qRow = (q) => {
      let extra = '';
      if (q.type === 'mcq') {
        const o = JSON.parse(q.options_json || '{}');
        extra = `<br><span class="muted">ক) ${esc(o['ক'] || '')} · খ) ${esc(o['খ'] || '')} · গ) ${esc(o['গ'] || '')} · ঘ) ${esc(o['ঘ'] || '')} · সঠিক: ${esc(q.correct_answer)}</span>`;
      }
      return `<tr><td>${esc(q.question)}${extra}</td><td>${typeBn(q.type)}</td><td>${bn(q.marks)}</td></tr>`;
    };
    el.innerHTML = `<table class="tbl card"><thead><tr><th>${window.t('teacher.qLabel')}</th><th>${window.t('teacher.qType')}</th><th>${window.t('mark.marksLabel')}</th></tr></thead><tbody>
      ${d.questions.filter((q) => q.type === 'mcq').map(qRow).join('')}
      ${d.questions.filter((q) => q.type === 'typed').map(qRow).join('')}
      ${d.questions.filter((q) => q.type === 'khata').map(qRow).join('')}
    </tbody></table>`;
  }

  // ---------- question creation form (same design as the office manual form) ----------
  // The teacher picks WHICH of their subjects the question is for (the
  // select lists all their subjects); the server rejects any subject
  // that is not theirs.
  function initQuestionForm(user) {
    const subjects = mySubjects(user);
    const subjEl = document.getElementById('tqSubject');
    subjEl.textContent = subjects.length ? subjects.join(', ') : window.t('teacher.qSubjectNone');
    const sel = document.getElementById('tqSubjectSel');
    sel.innerHTML = subjects.map((s) => `<option>${esc(s)}</option>`).join('');
    sel.disabled = !subjects.length;
    document.getElementById('tqType').addEventListener('change', (e) => {
      document.getElementById('tqOpts').style.display = e.target.value === 'mcq' ? '' : 'none';
    });
    document.getElementById('tqForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const type = f.get('type');
      const payload = { type, question: f.get('question'), subject: f.get('subject') };
      if (type === 'mcq') {
        payload.options = { 'ক': f.get('ok'), 'খ': f.get('okh'), 'গ': f.get('og'), 'ঘ': f.get('ogh') };
        payload.correct_answer = f.get('correct_answer');
      }
      try {
        await window.api('/api/teacher/questions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        window.toast(window.t('teacher.qAdded'));
        ev.target.reset();
        document.getElementById('tqOpts').style.display = '';
        loadMyQuestions();
      } catch (ex) { window.toast(ex.message, true); }
    });
  }

  // ---------- live class links (my teaching years only) ----------
  // The server returns only the links for the years this teacher teaches
  // (their teaching_years) — a year they don't teach never appears here.
  // Cached (liveData) so a language toggle re-renders instantly.
  let liveData = null;
  let liveLoaded = false;
  function renderLiveClass(d) {
    const host = document.getElementById('liveClassCard');
    if (!host) return;
    const links = (d.links || []).filter((l) => l.meet_link);
    if (!links.length) {
      host.innerHTML = `<p class="empty">${window.t('teacher.liveNoLink')}</p>`;
      return;
    }
    host.innerHTML = links.map((l) => `<div class="card"><div class="row between"><div><h3>${esc(l.year_name)}</h3></div>
      <a class="btn btn-em" href="${esc(l.meet_link)}" target="_blank" rel="noopener">${window.t('teacher.liveJoinBtn')}</a></div></div>`).join('');
  }
  async function loadLiveClass() {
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
  }
  function refreshLiveClass() {
    if (!liveData) { loadLiveClass(); return; }
    renderLiveClass(liveData);
    window.api('/api/live-class').then((d) => { liveData = d; renderLiveClass(d); }).catch(() => { /* keep cache */ });
  }

  // ---------- class ratings (MY classes only) ----------
  // GET /api/teacher/ratings returns only the classes I taught
  // (recordings.teacher_id = my id) — another teacher's ratings never
  // appear here. Cached (ratingsData) so a language toggle re-renders
  // instantly from the cache, like the live class.
  let ratingsData = null;
  let ratingsLoaded = false;

  function renderRatings(d) {
    const host = document.getElementById('ratingsWrap');
    if (!host) return;
    if (!d.count) {
      host.innerHTML = '<p class="empty">' + window.t('teacher.rateNone') + '</p>';
      return;
    }
    const avgLine = `<div class="card"><p style="font-size:1.25rem">${window.t('teacher.rateAvg')}: <b>${bn(d.average)} / ${bn(5)}</b> ${window.starsHtml(d.average)}</p>
      <p class="muted">${window.t('teacher.rateCount')}: ${bn(d.count)} · ${window.t('teacher.rateClasses')}: ${bn(d.classes_count)}</p></div>`;
    const perClass = d.classes.length ? `<h3>${window.t('teacher.ratePerClass')}</h3>` + d.classes.map((c) => `<div class="card">
      <div class="row between"><div><b>${esc(c.book)}</b><br><span class="muted">${esc(window.fmtDay(c.class_date + 'T00:00:00Z'))}</span></div>
      <div style="text-align:right">${window.starsHtml(c.average)} <b>${bn(c.average)} / ${bn(5)}</b><br><span class="muted">${bn(c.count)} ${window.t('teacher.rateRatings')}</span></div></div>
    </div>`).join('') : '';
    const comments = d.comments.length ? `<h3>${window.t('teacher.rateComments')}</h3>` + d.comments.map((c) => `<div class="card">
      <div class="row between"><div><b>${esc(c.student_name)}</b> ${window.starsHtml(c.stars)}</div><span class="muted">${esc(window.fmtDay(c.created_at))}</span></div>
      <p>${esc(c.comment)}</p><p class="muted">${esc(c.book)} · ${esc(window.fmtDay(c.class_date + 'T00:00:00Z'))}</p>
    </div>`).join('') : `<p class="muted">${window.t('teacher.rateNoComments')}</p>`;
    host.innerHTML = avgLine + perClass + comments;
  }

  async function loadRatings() {
    const host = document.getElementById('ratingsWrap');
    if (!host) return;
    if (ratingsData) { renderRatings(ratingsData); return; }
    try {
      const d = await window.api('/api/teacher/ratings');
      ratingsData = d;
      renderRatings(d);
      ratingsLoaded = true;
    } catch (ex) {
      host.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
  }

  function refreshRatings() {
    if (!ratingsData) { loadRatings(); return; }
    renderRatings(ratingsData);
    window.api('/api/teacher/ratings').then((d) => { ratingsData = d; renderRatings(d); }).catch(() => { /* keep cache */ });
  }

  // ---------- my salary (MY salary only) ----------
  // GET /api/teacher/salary returns only my own salary — another
  // teacher's salary never appears here. Default view: the current
  // (running) month's unpaid count + total (or "Paid" when this month is
  // already settled). A date-range form shows any month/period; the
  // unpaid summary (all unpaid months together) is at the top; paid
  // months live only in the "আগের পেমেন্ট" history. Cached (salaryData)
  // so a language toggle re-renders instantly from the cache, like the
  // ratings section.
  let salaryData = null;
  let salaryLoaded = false;
  let salaryFrom = '';
  let salaryTo = '';

  function salaryMonthLabel(monthKey) {
    try {
      return new Date(monthKey + '-01T00:00:00Z').toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', month: 'long', year: 'numeric' });
    } catch { return monthKey; }
  }

  function renderSalary(d) {
    const host = document.getElementById('salaryWrap');
    if (!host) return;
    const cm = d.current_month;
    const curCard = cm.paid
      ? `<div class="card"><p style="font-size:1.25rem">${window.t('teacher.salThisMonth')} (${esc(salaryMonthLabel(cm.month))}): <span class="badge badge-done">${window.t('teacher.salPaid')}</span></p>
        <p class="muted">${window.t('teacher.salClasses')}: ${bn(cm.class_count)} · ${bn(cm.payment ? cm.payment.total : 0)} (${bn(cm.class_count)} × ${bn(d.teacher.rate)}) · ${esc(window.fmtDay(cm.payment.paid_at))}</p></div>`
      : `<div class="card"><p style="font-size:1.25rem">${window.t('teacher.salThisMonth')} (${esc(salaryMonthLabel(cm.month))}): <b>${bn(cm.total)}</b></p>
        <p class="muted">${window.t('teacher.salClasses')}: ${bn(cm.class_count)} · ${window.t('teacher.salUnpaid')}: ${bn(cm.unpaid_count)} · ${window.t('teacher.salRate')}: ${bn(d.teacher.rate)}</p></div>`;
    const unpaid = d.unpaid_total.count
      ? `<div class="card"><p style="font-size:1.25rem">${window.t('teacher.salUnpaidTotal')}: <b>${bn(d.unpaid_total.amount)}</b> (${bn(d.unpaid_total.count)} ${window.t('teacher.salClasses')})</p>
        ${d.unpaid_by_month.map((m) => `<p>${esc(salaryMonthLabel(m.month))}: ${bn(m.count)} ${window.t('teacher.salClasses')} · <b>${bn(m.amount)}</b></p>`).join('')}</div>`
      : `<p class="muted">${window.t('teacher.salNoUnpaid')}</p>`;
    const range = d.range;
    const rangeHtml = `<h3>${window.t('teacher.salPeriod')} (${esc(window.fmtDay(range.from + 'T00:00:00Z'))} — ${esc(window.fmtDay(range.to + 'T00:00:00Z'))})</h3>
      <div class="card"><p>${window.t('teacher.salClasses')}: <b>${bn(range.classes.length)}</b> · ${window.t('teacher.salUnpaid')}: <b>${bn(range.unpaid_count)}</b> · ${window.t('teacher.salTotal')}: <b>${bn(range.total)}</b> ${range.paid ? `<span class="badge badge-done">${window.t('teacher.salPaid')}</span>` : ''}</p></div>
      ${range.classes.length ? `<table class="tbl card"><thead><tr><th>${window.t('admin.salDateCol')}</th><th>${window.t('admin.salBookCol')}</th><th></th></tr></thead><tbody>
        ${range.classes.map((c) => `<tr><td>${esc(window.fmtDay(c.class_date + 'T00:00:00Z'))}</td><td>${esc(c.book)}</td>
        <td>${c.paid ? `<span class="badge badge-done">${window.t('teacher.salPaid')}</span>` : `<span class="badge badge-closed">${window.t('teacher.salUnpaid')}</span>`}</td></tr>`).join('')}
        </tbody></table>` : `<p class="muted">${window.t('teacher.salNoClasses')}</p>`}`;
    const history = `<h3>${window.t('teacher.salHistory')}</h3>` + (d.payments.length ? d.payments.map((p) => `<div class="card">
      <div class="row between"><div><b>${esc(window.fmtDay(p.period_start + 'T00:00:00Z'))} — ${esc(window.fmtDay(p.period_end + 'T00:00:00Z'))}</b></div><b>${bn(p.total)}</b></div>
      <p class="muted">${bn(p.class_count)} ${window.t('teacher.salClasses')} × ${bn(p.rate)} · ${esc(window.fmtDay(p.paid_at))}</p></div>`).join('') : `<p class="muted">${window.t('teacher.salNoHistory')}</p>`);
    const form = `<div class="card"><div class="grid2">
      <div class="field"><label>${window.t('teacher.salFrom')}</label><input id="salTFrom" type="date" value="${salaryFrom}"></div>
      <div class="field"><label>${window.t('teacher.salTo')}</label><input id="salTTo" type="date" value="${salaryTo}"></div>
      </div><button class="btn btn-em btn-sm" id="salTShow">${window.t('teacher.salShow')}</button></div>`;
    host.innerHTML = curCard + unpaid + form + rangeHtml + history;
    document.getElementById('salTShow').addEventListener('click', async () => {
      salaryFrom = document.getElementById('salTFrom').value;
      salaryTo = document.getElementById('salTTo').value;
      await loadSalary(true);
    });
  }

  async function loadSalary(force) {
    const host = document.getElementById('salaryWrap');
    if (!host) return;
    if (salaryData && !force) { renderSalary(salaryData); return; }
    try {
      const q = (salaryFrom && salaryTo) ? `?from=${encodeURIComponent(salaryFrom)}&to=${encodeURIComponent(salaryTo)}` : '';
      const d = await window.api('/api/teacher/salary' + q);
      salaryData = d;
      salaryFrom = d.range.from; salaryTo = d.range.to;
      renderSalary(d);
      salaryLoaded = true;
    } catch (ex) {
      host.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
  }

  function refreshSalary() {
    if (!salaryData) { loadSalary(); return; }
    renderSalary(salaryData);
    const q = (salaryFrom && salaryTo) ? `?from=${encodeURIComponent(salaryFrom)}&to=${encodeURIComponent(salaryTo)}` : '';
    window.api('/api/teacher/salary' + q).then((d) => { salaryData = d; renderSalary(d); }).catch(() => { /* keep cache */ });
  }

  // ---------- tabs (same pattern as the student panel) ----------
  // One section visible at a time; the rest are hidden. All sections
  // still load at login, so switching tabs is instant. Exposed on
  // window so the test harness can drive it.
  const TEACHER_VIEWS = ['scripts', 'live', 'routine', 'syllabus', 'questions', 'bank', 'ratings', 'salary'];
  window.setTeacherView = function (v) {
    if (!TEACHER_VIEWS.includes(v)) return;
    document.querySelectorAll('#teacherTabs button').forEach((b) => {
      b.classList.toggle('on', b.dataset.view === v);
    });
    TEACHER_VIEWS.forEach((x) => {
      const el = document.getElementById('tv-' + x);
      if (el) el.hidden = x !== v;
    });
  };
  function bindTeacherTabs() {
    const tabs = document.getElementById('teacherTabs');
    if (tabs) {
      tabs.addEventListener('click', (ev) => {
        const b = ev.target.closest('button[data-view]');
        if (b) window.setTeacherView(b.dataset.view);
      });
    }
  }
  bindTeacherTabs();

  if (window.onExamLangChange) window.onExamLangChange(() => {
    load();
    if (liveLoaded) refreshLiveClass();
    if (lastRoutineExams) renderRoutine(lastRoutineExams, lastRoutineTeacher);
    loadMyQuestions();
    if (ratingsLoaded) refreshRatings();
    if (salaryLoaded) refreshSalary();
  });

  window.guard(['teacher']).then((user) => { me = user; load(); loadSyllabus(user); initQuestionForm(user); loadMyQuestions(); loadLiveClass(); loadRatings(); loadSalary(); }).catch(() => { /* redirect handled in guard */ });
})();
