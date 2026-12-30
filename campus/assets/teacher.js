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

  // ---------- scripts, grouped by exam ----------
  // The list used to show every subject's scripts in one long table.
  // Now the default view is one row per EXAM; opening an exam shows
  // only that exam's students (the same table as before). Grouping is
  // client-side — each script row already carries its exam.
  let scriptsError = '';
  let scriptsData = null;   // last fetched scripts array
  let scriptsExam = null;   // exam_id open now, or null = exam list

  function groupScripts(scripts) {
    const byId = {};
    const groups = [];
    scripts.forEach((s) => {
      let g = byId[s.exam_id];
      if (!g) {
        g = byId[s.exam_id] = {
          exam_id: s.exam_id, exam_title: s.exam_title, exam_type: s.exam_type,
          exam_subject: s.exam_subject, marks_locked: !!s.marks_locked,
          scripts: [], marked: 0, total: 0, latest: '',
        };
        groups.push(g);
      }
      g.scripts.push(s);
      g.marked += Number(s.written_marked) || 0;
      g.total += Number(s.written_total) || 0;
      if (String(s.submitted_at || '') > String(g.latest)) g.latest = s.submitted_at;
    });
    // Most recent submission first.
    groups.sort((a, b) => String(b.latest).localeCompare(String(a.latest)));
    return groups;
  }

  function scriptRowHtml(s) {
    const done = s.written_marked >= s.written_total;
    return `<tr>
        <td><b>${esc(s.student_name)}</b><br><span class="muted">${esc(s.student_id)}</span></td>
        <td>${esc(s.exam_title)}${s.marks_locked ? ' <span class="badge badge-closed">' + window.t('teacher.locked') + '</span>' : ''}<br><span class="muted">${s.exam_subject ? esc(s.exam_subject) + ' · ' : ''}${esc(s.exam_type)}</span></td>
        <td>${fmtDT(s.submitted_at)}</td>
        <td>${bn(s.written_marked)} / ${bn(s.written_total)} ${done ? '<span class="badge badge-open">' + window.t('teacher.markingDone') + '</span>' : '<span class="badge badge-soon">' + window.t('teacher.markingLeft') + '</span>'}</td>
        <td><b>${bn(s.total_marks)}</b></td>
        <td><a class="btn btn-em btn-sm" href="/campus/mark.html?attempt=${encodeURIComponent(s.attempt_id)}">${window.t('teacher.viewScript')}</a></td>
      </tr>`;
  }

  function scriptsTableHtml(scripts) {
    return `<div class="tbl-wrap"><table class="tbl card"><thead><tr>
      <th>${window.t('teacher.studentCol')}</th><th>${window.t('teacher.examCol')}</th><th>${window.t('teacher.submittedCol')}</th><th>${window.t('teacher.markedCol')}</th><th>${window.t('teacher.totalCol')}</th><th></th>
    </tr></thead><tbody>` + scripts.map(scriptRowHtml).join('') + '</tbody></table></div>';
  }

  function renderScripts() {
    const el = document.getElementById('scriptList');
    if (!el) return;
    if (!scriptsData || !scriptsData.length) {
      el.innerHTML = '<p class="empty">' + window.t('teacher.noScripts') + '</p>';
      return;
    }
    if (scriptsExam) {
      const g = groupScripts(scriptsData).find((x) => x.exam_id === scriptsExam);
      if (!g) { scriptsExam = null; renderScripts(); return; }
      el.innerHTML = `<div class="row"><button class="btn btn-ghost btn-sm" data-scripts-back>${window.t('teacher.backToExams')}</button></div>
      <h3>${esc(g.exam_title)}${g.marks_locked ? ' <span class="badge badge-closed">' + window.t('teacher.locked') + '</span>' : ''}</h3>
      <p class="muted">${g.exam_subject ? esc(g.exam_subject) + ' · ' : ''}${esc(g.exam_type)} · ${window.t('teacher.submittedWord')} ${bn(g.scripts.length)} ${window.t('teacher.studentsUnit')} · ${window.t('teacher.markedCol')}: ${bn(g.marked)} / ${bn(g.total)}</p>`
        + scriptsTableHtml(g.scripts);
      const back = el.querySelector('[data-scripts-back]');
      if (back) back.addEventListener('click', () => { scriptsExam = null; renderScripts(); });
      return;
    }
    const groups = groupScripts(scriptsData);
    el.innerHTML = `<h3>${window.t('teacher.examListTitle')}</h3>` + groups.map((g) => {
      const done = g.marked >= g.total;
      return `<div class="card"><div class="row between"><div>
        <h3>${esc(g.exam_title)}${g.marks_locked ? ' <span class="badge badge-closed">' + window.t('teacher.locked') + '</span>' : ''}</h3>
        <p class="muted">${g.exam_subject ? esc(g.exam_subject) + ' · ' : ''}${esc(g.exam_type)}</p>
        <p>${window.t('teacher.submittedWord')} ${bn(g.scripts.length)} ${window.t('teacher.studentsUnit')} · ${window.t('teacher.markedCol')}: ${bn(g.marked)} / ${bn(g.total)}${done ? ' <span class="badge badge-open">' + window.t('teacher.markingDone') + '</span>' : ''}</p>
      </div><button class="btn btn-em btn-sm" data-exam-open="${esc(g.exam_id)}">${window.t('teacher.viewScript')}</button></div></div>`;
    }).join('');
    el.querySelectorAll('[data-exam-open]').forEach((b) => b.addEventListener('click', () => {
      scriptsExam = b.dataset.examOpen;
      renderScripts();
    }));
  }

  // Exposed on window so the test harness can drive the views.
  window.showScriptsExam = function (id) { scriptsExam = id; renderScripts(); };
  window.showScriptsExams = function () { scriptsExam = null; renderScripts(); };
  window.renderScripts = renderScripts;

  async function load() {
    const el = document.getElementById('scriptList');
    let d;
    try {
      d = await window.api('/api/teacher/scripts');
    } catch (ex) {
      el.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      scriptsError = ex.message;
      renderHome();
      return;
    }
    scriptsData = d.scripts || [];
    renderHome();
    if (!scriptsData.length) {
      el.innerHTML = '<p class="empty">' + window.t('teacher.noScripts') + '</p>';
      return;
    }
    // If the open exam has no scripts any more, fall back to the list.
    if (scriptsExam && !scriptsData.some((s) => s.exam_id === scriptsExam)) scriptsExam = null;
    renderScripts();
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
    renderHome();
    renderRoutine(lastRoutineExams, lastRoutineTeacher);
    const upcoming = d.exams.filter((e) => Date.now() <= Date.parse(e.end_at));
    if (!upcoming.length) {
      el.innerHTML = '<p class="empty">' + window.t('teacher.noUpcomingSyl') + '</p>';
      return;
    }
    el.innerHTML = upcoming.map((e) => {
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
    el.innerHTML = `<div class="tbl-wrap"><table class="tbl card bank-tbl"><colgroup><col class="bank-q"><col class="bank-type"><col class="bank-marks"></colgroup><thead><tr><th>${window.t('teacher.qLabel')}</th><th>${window.t('teacher.qType')}</th><th>${window.t('mark.marksLabel')}</th></tr></thead><tbody>
      ${d.questions.filter((q) => q.type === 'mcq').map(qRow).join('')}
      ${d.questions.filter((q) => q.type === 'typed').map(qRow).join('')}
      ${d.questions.filter((q) => q.type === 'khata').map(qRow).join('')}
    </tbody></table></div>`;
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

  // ---------- full question paper (one page: type + year + subject) ----------
  // The teacher picks 3 dropdowns; the full pattern form appears directly
  // below on the SAME page, all questions serially together. Counts and
  // marks are FIXED (shown as text, never inputs) — only the office can
  // change marks, at publish time. Submit sends the paper to the office
  // as a draft; students never see it before the office publishes it.
  // Year -> subjects mirrors admin.js SUBJECTS_BY_YEAR (same routine data).
  const PAPER_SUBJECTS_BY_YEAR = {
    '১ম বর্ষ': ['এসো আরবী শিখি', 'ছফওয়াতুল মাছাদির', 'মীযান ও মুনশাইব', 'এসো উর্দূ শিখি', 'এসো ফিক্বহ শিখি', 'আল ফিকহুল মুয়াস্সার', 'শরহে মিয়াতে আমেল', 'এসো নাহব শিখি', 'আত তামরীন আল কিতাবী', 'তালীমুল ইসলাম ১ম খণ্ড', 'আদাবুল মুতাল্লিমিন', 'এসো নাহব শিখি ও শরহে মিয়াতে আমেল', 'আত-তামরীনুল কিতাবী'],
    '২য় বর্ষ': ['সহজ নাহ্-বেমীর', 'কুদুরী', 'হেদায়াতুন নাহু', 'এসো ছরফ শিখি', 'এসো আরবী শিখি ৩য় খণ্ড', 'কাসাসুন নাবিয়্যিন', 'তারিখুল ইসলাম', 'আল ফিকহুল মুয়াস্সার', 'তারিখুল ইসলাম ও আল ফিকহুল মুয়াস্সার'],
    '৩য় বর্ষ': ['শরহে বেকায়া', 'কাফিয়া', 'হেদায়া', 'কুরআন তরজমা', 'উসূলুশ শাশী', 'মাবাদীউল উসুল', 'এসো বালাগাত শিখি', 'যাদুত তালেবীন', 'এসো বালাগাত শিখি ও যাদুত তালিবিন', 'এসো ছরফ শিখি'],
  };
  // Pattern per exam type: how many questions to write, fixed marks per
  // question, and how many the student must answer. Matches the server
  // defaults (functions/api/admin/exams.js EXAM_DEFAULTS + paper.js
  // PAPER_COUNTS) — the teacher's form never invents numbers.
  const PAPER_PATTERNS = {
    'মাসিক': { counts: { mcq: 10, typed: 3, khata: 2 }, marks: { mcq: 3, typed: 6, khata: 14 }, req: { mcq: 8, typed: 2, khata: 1 } },
    'প্রথম সাময়িক': { counts: { mcq: 15, typed: 6, khata: 6 }, marks: { mcq: 4, typed: 5, khata: 10 }, req: { mcq: 10, typed: 4, khata: 4 } },
    'দ্বিতীয় সাময়িক': { counts: { mcq: 15, typed: 6, khata: 6 }, marks: { mcq: 4, typed: 5, khata: 10 }, req: { mcq: 10, typed: 4, khata: 4 } },
    'বার্ষিক পরীক্ষা': { counts: { mcq: 15, typed: 6, khata: 6 }, marks: { mcq: 4, typed: 5, khata: 10 }, req: { mcq: 10, typed: 4, khata: 4 } },
  };
  // The teacher's subjects for one year: subjects the routine teaches in
  // that year, plus any of their subjects that belong to NO year in the
  // routine (e.g. a combined subject) — offered under every year, so a
  // subject is never hidden from the paper form.
  function paperSubjectsForYear(subjects, year) {
    const inYear = PAPER_SUBJECTS_BY_YEAR[year] || [];
    const unlisted = subjects.filter((s) => !Object.values(PAPER_SUBJECTS_BY_YEAR).some((list) => list.includes(s)));
    return [...new Set([...subjects.filter((s) => inYear.includes(s)), ...unlisted])];
  }
  function paperYears(subjects) {
    // Only years where the teacher has a subject the routine teaches in
    // that year. (A subject that belongs to no year is offered under the
    // years that do qualify — it never opens a year on its own.)
    const inYear = (y) => subjects.some((s) => (PAPER_SUBJECTS_BY_YEAR[y] || []).includes(s));
    const years = window.YEAR_NAMES.filter(inYear);
    // A teacher whose subjects are ALL unlisted still needs somewhere to
    // write: fall back to all years.
    return years.length ? years : window.YEAR_NAMES.slice();
  }
  function paperSectionHtml(typeKey, type, n) {
    const pat = PAPER_PATTERNS[typeKey];
    const mark = pat.marks[type];
    let slots = '';
    for (let i = 0; i < n; i++) {
      const label = `${bn(i + 1)} — ${bn(mark)} ${window.t('teacher.paperMarksWord')}`;
      if (type === 'mcq') {
        slots += `<div class="field"><label>${label}</label><textarea name="mcq_q_${i}" required placeholder="${window.t('teacher.qPh')}"></textarea>
          <div class="grid2">
            <div class="field"><label>${window.t('teacher.qOptA')}</label><input name="mcq_ok_${i}" required></div>
            <div class="field"><label>${window.t('teacher.qOptB')}</label><input name="mcq_okh_${i}" required></div>
            <div class="field"><label>${window.t('teacher.qOptC')}</label><input name="mcq_og_${i}"></div>
            <div class="field"><label>${window.t('teacher.qOptD')}</label><input name="mcq_ogh_${i}"></div>
          </div>
          <div class="field"><label>${window.t('teacher.qCorrect')}</label><select name="mcq_correct_${i}"><option value="ক">ক</option><option value="খ">খ</option><option value="গ">গ</option><option value="ঘ">ঘ</option></select></div></div>`;
      } else {
        slots += `<div class="field"><label>${label}</label><textarea name="${type}_q_${i}" required placeholder="${window.t('teacher.qPh')}"></textarea></div>`;
      }
    }
    return `<h3>${typeBn(type)} — ${bn(n)}${window.t('teacher.paperCountSuffix')} × ${bn(mark)} ${window.t('teacher.paperMarksWord')} <span class="muted">(${window.t('teacher.paperAnswer')}: ${bn(pat.req[type])}${window.t('teacher.paperCountSuffix')})</span></h3>` + slots;
  }
  // Exposed on window so the test harness can check the pattern form.
  window.paperFormHtml = function (type) {
    const pat = PAPER_PATTERNS[type];
    if (!pat) return '';
    return paperSectionHtml(type, 'mcq', pat.counts.mcq)
      + paperSectionHtml(type, 'typed', pat.counts.typed)
      + paperSectionHtml(type, 'khata', pat.counts.khata)
      + `<button class="btn btn-em" type="submit">${window.t('teacher.paperSend')}</button>`;
  };
  window.paperPatterns = PAPER_PATTERNS;
  window.paperSubjectsForYear = paperSubjectsForYear;
  window.paperYears = paperYears;

  function initPaperForm(user) {
    const subjects = mySubjects(user);
    const typeEl = document.getElementById('ppType');
    const yearEl = document.getElementById('ppYear');
    const subjEl = document.getElementById('ppSubject');
    const formEl = document.getElementById('ppForm');
    const msgEl = document.getElementById('ppMsg');
    yearEl.innerHTML = paperYears(subjects).map((y) => `<option>${esc(y)}</option>`).join('');
    function renderPaperForm() {
      const type = typeEl.value, year = yearEl.value, subject = subjEl.value;
      if (!type || !year || !subject) {
        formEl.innerHTML = `<p class="muted">${window.t('teacher.paperPickAll')}</p>`;
        return;
      }
      formEl.innerHTML = window.paperFormHtml(type);
      if (window.applyExamLang) window.applyExamLang();
    }
    function fillSubjects() {
      const list = paperSubjectsForYear(subjects, yearEl.value);
      subjEl.innerHTML = list.map((s) => `<option>${esc(s)}</option>`).join('');
      renderPaperForm();
    }
    typeEl.addEventListener('change', renderPaperForm);
    yearEl.addEventListener('change', fillSubjects);
    subjEl.addEventListener('change', renderPaperForm);
    formEl.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const type = typeEl.value;
      const pat = PAPER_PATTERNS[type];
      if (!pat) return;
      const questions = { mcq: [], typed: [], khata: [] };
      for (let i = 0; i < pat.counts.mcq; i++) {
        questions.mcq.push({
          question: f.get(`mcq_q_${i}`),
          options: { 'ক': f.get(`mcq_ok_${i}`), 'খ': f.get(`mcq_okh_${i}`), 'গ': f.get(`mcq_og_${i}`), 'ঘ': f.get(`mcq_ogh_${i}`) },
          correct_answer: f.get(`mcq_correct_${i}`),
        });
      }
      for (const t of ['typed', 'khata']) {
        for (let i = 0; i < pat.counts[t]; i++) questions[t].push({ question: f.get(`${t}_q_${i}`) });
      }
      try {
        await window.api('/api/teacher/paper', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, year: yearEl.value, subject: subjEl.value, questions }) });
        msgEl.textContent = window.t('teacher.paperSent');
        renderPaperForm();
        loadMyPapers();
      } catch (ex) { window.toast(ex.message, true); }
    });
    fillSubjects();
  }

  // ---------- my submitted papers (drafts + published) ----------
  let papersLoaded = false;
  async function loadMyPapers() {
    const el = document.getElementById('ppList');
    if (!el) return;
    let d;
    try {
      d = await window.api('/api/teacher/papers');
    } catch (ex) {
      el.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      return;
    }
    papersLoaded = true;
    if (!d.papers.length) {
      el.innerHTML = '<p class="empty">' + window.t('teacher.paperNoPapers') + '</p>';
      return;
    }
    el.innerHTML = d.papers.map((p) => `<div class="card"><div class="row between"><div>
      <h3>${esc(p.title)}</h3>
      <p class="muted">${esc(p.subject)} · ${esc(p.type)} · ${esc(p.year)}</p>
      <p class="muted">${window.t('teacher.paperQuestionsWord')}: ${typeBn('mcq')} ${bn(p.counts.mcq)} · ${typeBn('typed')} ${bn(p.counts.typed)} · ${typeBn('khata')} ${bn(p.counts.khata)} · ${fmtDT(p.created_at)}</p></div>
      <span class="badge ${p.status === 'draft' ? 'badge-soon' : 'badge-open'}">${p.status === 'draft' ? window.t('teacher.paperDraft') : window.t('teacher.published')}</span>
    </div></div>`).join('');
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
      renderHome();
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
    const profile = d.profile || { this_month_payable: cm.total, total_due: d.unpaid_total.amount, quran_due: 0, alim_due: d.unpaid_total.amount };
    const head = `${d.notice ? `<div class="card"><p style="color:#8c1d1d"><b>${esc(d.notice)}</b></p></div>` : ''}
      <div class="sal-stats">
        <div class="sal-stat"><small>চলতি মাসে পাবেন (${esc(salaryMonthLabel(cm.month))})</small><b>৳${bn(profile.this_month_payable)}</b></div>
        <div class="sal-stat due"><small>মোট বকেয়া, সব মাস (Due)</small><b>৳${bn(profile.total_due)}</b></div>
      </div>`;
    // ---- Alim section (class-based) — shown when the teacher has classes ----
    const range = d.range;
    const alimHtml = `<h3>আলেম ক্লাসের বেতন (ক্লাস অনুযায়ী)</h3>
      <div class="card">
        <p>মোট ক্লাস: <b>${bn(d.alim ? d.alim.total_classes : range.classes.length)}টি</b> · Paid: <b>${bn(d.alim ? d.alim.paid_classes : range.paid_count)}টি</b> · Due: <b>${bn(d.alim ? d.alim.due_classes : range.unpaid_count)}টি</b> · প্রতি ক্লাস: <b>৳${bn(d.teacher.rate)}</b></p>
        <p>আলেম বকেয়া (সব মাস): <b style="color:#b3261e">৳${bn(profile.alim_due)}</b> (${bn(d.unpaid_total.count)} ক্লাস)</p>
        ${d.unpaid_by_month.length ? d.unpaid_by_month.map((m) => `<p>${esc(salaryMonthLabel(m.month))}: ${bn(m.count)} ক্লাস · <b>৳${bn(m.amount)}</b></p>`).join('') : '<p class="muted">আলেম ক্লাসে কোনো বকেয়া নেই।</p>'}
      </div>
      <div class="card"><div class="grid2">
        <div class="field"><label>${window.t('teacher.salFrom')}</label><input id="salTFrom" type="date" value="${salaryFrom}"></div>
        <div class="field"><label>${window.t('teacher.salTo')}</label><input id="salTTo" type="date" value="${salaryTo}"></div>
        </div><button class="btn btn-em btn-sm" id="salTShow">${window.t('teacher.salShow')}</button>
        <p class="muted">${window.t('teacher.salPeriod')} (${esc(window.fmtDay(range.from + 'T00:00:00Z'))} — ${esc(window.fmtDay(range.to + 'T00:00:00Z'))}): ${bn(range.classes.length)} ক্লাস · বকেয়া ৳${bn(range.total)}</p>
      </div>
      ${range.classes.length ? `<div class="tbl-wrap"><table class="tbl card"><thead><tr><th>${window.t('admin.salDateCol')}</th><th>${window.t('admin.salBookCol')}</th><th>বাকি</th><th></th></tr></thead><tbody>
        ${range.classes.map((c) => `<tr><td>${esc(window.fmtDay(c.class_date + 'T00:00:00Z'))}</td><td>${esc(c.book)}</td>
        <td>${c.remaining ? `<b>৳${bn(c.remaining)}</b>` : '—'}</td>
        <td>${window.salBadge(c.status || (c.paid ? 'paid' : 'due'))}</td></tr>`).join('')}
        </tbody></table></div>` : `<p class="muted">${window.t('teacher.salNoClasses')}</p>`}`;
    // ---- Quran section (student + month based) ----
    const q = d.quran;
    const routineByStudent = {};
    (d.routine || []).forEach((r) => { (routineByStudent[r.student_id] = routineByStudent[r.student_id] || []).push(r); });
    const quranHtml = q && q.assignments.length ? `<h3>কোরআন ক্লাসের বেতন (শিক্ষার্থী ও মাস অনুযায়ী)</h3>
      <div class="card">
        <p>শিক্ষার্থী: <b>${bn(q.totals.students)} জন</b> · চলতি মাসে পাবেন: <b>৳${bn(q.totals.this_month_amount)}</b> · কোরআন বকেয়া (সব মাস): <b style="color:#b3261e">৳${bn(q.totals.due_amount)}</b></p>
      </div>
      ${q.assignments.map((a) => `<div class="card">
        <div class="row between"><div><b>${esc(a.student_name || a.student_id)}</b>
        <p class="muted">মাসিক ৳${bn(a.monthly_amount)}${a.pending_amount ? ` · আগামী মাস থেকে ৳${bn(a.pending_amount)}` : ''}${a.end_date ? ` · দায়িত্ব শেষ ${esc(window.fmtDay(a.end_date + 'T00:00:00Z'))}` : ''}</p>
        ${(routineByStudent[a.student_id] || []).length ? `<p class="muted">🕐 ${(routineByStudent[a.student_id]).map((r) => `${esc(r.day_name)} ${esc(window.routineTime(r))}`).join(' · ')}</p>` : ''}
        </div>${a.due_amount > 0 ? (a.paid_amount > 0 ? '<span class="badge badge-gold">আংশিক</span>' : '<span class="badge badge-red">Due</span>') : '<span class="badge badge-done">Paid ✓</span>'}</div>
        ${a.dues.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>মাস</th><th>প্রাপ্য</th><th>পরিশোধিত</th><th>বাকি</th><th></th></tr></thead><tbody>
          ${a.dues.map((x) => `<tr><td>${esc(window.salMonthLabel(x.month))}</td><td>৳${bn(x.amount)}</td><td>৳${bn(x.paid_amount)}</td><td><b>৳${bn(x.remaining)}</b></td><td>${window.salBadge(x.status)}</td></tr>`).join('')}
        </tbody></table></div>` : ''}
      </div>`).join('')}` : '';
    // ---- Memos + old payments ----
    const memos = d.memos || [];
    const memoHtml = `<h3>আগের Memo</h3>` + (memos.length ? memos.map((m) => `<div class="card">
      <div class="row between"><div><b>${esc(m.memo_no)}</b> · ${m.kind === 'quran' ? 'কোরআন ক্লাস' : 'আলেম ক্লাস'}${m.method ? ` · ${esc(m.method)}` : ''}
      <p class="muted">${esc(window.fmtDay(m.paid_at))} · বাকি Due ৳${bn(m.due_after)}</p></div>
      <div style="text-align:right"><b>৳${bn(m.total_amount)}</b><br>
      <button class="btn btn-ghost btn-sm" data-print-memo="${esc(m.id)}">Memo Download / Print</button></div></div>
    </div>`).join('') : '<p class="muted">এখনো কোনো memo হয়নি।</p>');
    const history = d.payments.length ? `<h3>${window.t('teacher.salHistory')} (পুরোনো হিসাব)</h3>` + d.payments.map((p) => `<div class="card">
      <div class="row between"><div><b>${esc(window.fmtDay(p.period_start + 'T00:00:00Z'))} — ${esc(window.fmtDay(p.period_end + 'T00:00:00Z'))}</b></div><b>৳${bn(p.total)}</b></div>
      <p class="muted">${bn(p.class_count)} ${window.t('teacher.salClasses')} × ৳${bn(p.rate)} · ${esc(window.fmtDay(p.paid_at))}</p></div>`).join('') : '';
    const hideAlim = quranOnly && !(d.alim && d.alim.total_classes) && !range.classes.length && !d.unpaid_total.count && !d.payments.length;
    host.innerHTML = head + (hideAlim ? '' : alimHtml) + quranHtml + memoHtml + history;
    const salShowBtn = document.getElementById('salTShow');
    if (salShowBtn) salShowBtn.addEventListener('click', async () => {
      salaryFrom = document.getElementById('salTFrom').value;
      salaryTo = document.getElementById('salTTo').value;
      await loadSalary(true);
    });
    host.querySelectorAll('[data-print-memo]').forEach((b) => b.addEventListener('click', () => {
      const memo = memos.find((m) => m.id === b.dataset.printMemo);
      if (memo) { memo.teacher_name = d.teacher.name; window.printSalaryMemo(memo); }
    }));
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
      renderHome();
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

  // ---------- the left menu ----------
  // One page visible at a time (teacher.html + admin-menu.js + panel.js).
  // All pages still load at login, so switching is instant. Exposed on
  // window so the test harness can drive it.
  let view = 'home';
  window.setTeacherView = function (v) {
    if (!window.panel.has(v)) return;
    view = v;
    window.panel.open(v, v);
    if (v === 'home') renderHome();
  };

  // ---------- সারসংক্ষেপ (first page) ----------
  // Every number comes from the same requests as the pages themselves.
  // A script waits for the teacher while a written answer has no marks and
  // the exam's marks are not locked.
  const waiting = (s) => !s.marks_locked && s.written_marked < s.written_total;
  function renderHome() {
    const P = window.panel, t = (k) => window.t('panel.' + k);
    const left = (scriptsData || []).filter(waiting);
    const badge = document.getElementById('scriptBadge');
    if (badge) { badge.hidden = !left.length; badge.textContent = P.num(left.length); }
    const host = document.getElementById('homeBody');
    if (!host || view !== 'home') return;
    const p = salaryData && (salaryData.profile || { this_month_payable: salaryData.current_month.total, total_due: salaryData.unpaid_total.amount });
    const pay = [
      P.card('salary', t('thisMonth'), p ? P.taka(p.this_month_payable) : '…', p ? P.month(salaryData.current_month.month) : ''),
      P.card('salary', t('due'), p ? P.taka(p.total_due) : '…', t('dueNote'), p && p.total_due > 0 ? 'due' : ''),
    ];
    const quran = quranData && (quranOnly || (quranData.students || []).length) ? quranData : null;
    const routine = (quran && quran.routine) || [];
    const today = routine.filter((r) => r.day === P.today());
    const quranHtml = quran ? P.head(t('todayQuran'), 'quran', t('seeAll'))
      + (today.length ? P.box(today.map((r) => P.row(r.student_name || r.student_id, '', `<span class="badge badge-gold">${esc(window.routineTime(r))}</span>`))) : `<p class="empty">${t('noClassToday')}</p>`) : '';
    if (quranOnly) {
      const next = P.nextClass(routine);
      host.innerHTML = P.cards([
        P.card('quran', t('myStudents'), P.people(quran.students.filter((s) => s.active).length), t('quranClass')),
        P.card('quran', t('nextClass'), next ? (next.today ? t('today') : esc(next.day_name)) : t('none'), next ? window.routineTime(next) : ''),
        ...pay]) + quranHtml;
      return;
    }
    const now = Date.now();
    const next = (lastRoutineExams || []).filter((e) => Date.parse(e.end_at) >= now).sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)))[0];
    const links = ((liveData && liveData.links) || []).filter((l) => l.meet_link);
    const groups = groupScripts(left);
    const all = (id) => scriptsData.filter((s) => s.exam_id === id).length;
    host.innerHTML = links.map((l) => P.live(l, '')).join('')
      + P.cards([
        P.card('scripts', t('toMark'), scriptsData ? P.count(left.length) : '…', scriptsData ? `${t('allScripts')} ${P.count(scriptsData.length)}` : '', left.length ? 'due' : ''),
        P.card('routine', t('nextExam'), next ? (Date.parse(next.start_at) <= now ? t('examNow') : P.date(next.start_at)) : lastRoutineExams ? t('none') : '…', next ? next.title : ''),
        ...pay])
      + quranHtml
      + P.head(t('unmarked'), 'scripts', t('allList'))
      + (groups.length ? P.box(groups.slice(0, 3).map((g) => P.row(g.exam_title, `${t('allScripts')} ${P.count(all(g.exam_id))} · ${t('left')} ${P.count(g.scripts.length)}`,
        `<button type="button" class="btn btn-em" data-home-exam="${esc(g.exam_id)}">${window.t('teacher.viewScript')}</button>`)))
        : `<p class="empty">${scriptsData ? (scriptsData.length ? t('allDone') : window.t('teacher.noScripts')) : esc(scriptsError) || window.t('common.loading')}</p>`);
  }
  document.getElementById('homeBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-home-exam]');
    if (!b) return;
    window.showScriptsExam(b.dataset.homeExam);
    window.setTeacherView('scripts');
    window.scrollTo(0, 0);
  });

  if (window.onExamLangChange) window.onExamLangChange(() => {
    renderHome();
    if (quranOnly) { renderTeacherQuran(); if (salaryLoaded) refreshSalary(); return; }
    load();
    if (liveLoaded) refreshLiveClass();
    if (lastRoutineExams) renderRoutine(lastRoutineExams, lastRoutineTeacher);
    loadMyQuestions();
    if (papersLoaded) loadMyPapers();
    if (ratingsLoaded) refreshRatings();
    if (salaryLoaded) refreshSalary();
  });

  // ---------- কোরআন ক্লাস (teacher) ----------
  // GET /api/teacher/quran: my Quran students, weekly routine, books — no
  // money. A Quran-only teacher (all subjects are Quran subjects, no Alim
  // year) sees ONLY this page, "আমার বেতন" and Invite; the Alim pages are left out and
  // their data is not loaded. A teacher who teaches both sees every tab.
  let quranOnly = false;
  let quranData = null;

  function renderTeacherQuran() {
    const host = document.getElementById('quranWrap');
    if (!host || !quranData) return;
    const d = quranData;
    const byStudent = {};
    (d.routine || []).forEach((r) => { (byStudent[r.student_id] = byStudent[r.student_id] || []).push(r); });
    const active = (d.students || []).filter((s) => s.active);
    const past = (d.students || []).filter((s) => !s.active);
    const stuCard = (s) => `<div class="card"><div class="row between"><div><b>${esc(s.name)}</b> <span class="muted">· ${esc(s.id)}</span>
      <p class="muted">${s.start_date ? 'ক্লাস শুরু ' + esc(window.fmtDay(s.start_date + 'T00:00:00Z')) : ''}${s.end_date ? ' · শেষ ' + esc(window.fmtDay(s.end_date + 'T00:00:00Z')) : ''}</p>
      ${(byStudent[s.id] || []).length ? '<p>🕐 ' + byStudent[s.id].map((r) => esc(r.day_name) + ' ' + esc(window.routineTime(r))).join(' · ') + '</p>' : '<p class="muted">রুটিন এখনো দেওয়া হয়নি।</p>'}
      </div>${s.active ? '' : '<span class="badge badge-closed">আগের</span>'}</div></div>`;
    // Weekly routine grouped by day (শনিবার → শুক্রবার).
    const byDay = {};
    (d.routine || []).forEach((r) => { (byDay[r.day] = byDay[r.day] || []).push(r); });
    const days = Object.keys(byDay).map(Number).sort((a, b) => a - b);
    const routineHtml = days.length ? `<div class="tbl-wrap"><table class="tbl card"><thead><tr><th>দিন</th><th>সময় ও শিক্ষার্থী</th></tr></thead><tbody>
      ${days.map((day) => `<tr><td><b>${esc(byDay[day][0].day_name)}</b></td><td>${byDay[day].map((r) => esc(window.routineTime(r)) + ' — ' + esc(r.student_name || r.student_id)).join('<br>')}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">এখনো কোনো রুটিন দেওয়া হয়নি।</p>';
    const books = d.books || [];
    const booksHtml = books.length ? '<div class="card">' + books.map((b) => `<p>📘 <a href="${esc(b.download_url)}" target="_blank" rel="noopener">${esc(b.title)}</a></p>`).join('') + '</div>' : '<p class="muted">এখনো কোনো বই যোগ করা হয়নি।</p>';
    host.innerHTML = (d.notice ? `<div class="card"><p style="color:#8c1d1d"><b>${esc(d.notice)}</b></p></div>` : '')
      + `<h3>আমার শিক্ষার্থী (${bn(active.length)} জন)</h3>`
      + (active.length ? active.map(stuCard).join('') : '<p class="muted">এখনো কোনো শিক্ষার্থী আপনার সাথে যুক্ত করা হয়নি।</p>')
      + `<h3>সাপ্তাহিক রুটিন</h3>` + routineHtml
      + `<h3>কোরআন ক্লাসের বই</h3>` + booksHtml
      + (past.length ? `<h3>আগের শিক্ষার্থী</h3>` + past.map(stuCard).join('') : '');
  }

  function loadAlim(user) { load(); loadSyllabus(user); initQuestionForm(user); initPaperForm(user); loadMyQuestions(); loadMyPapers(); loadLiveClass(); loadRatings(); }

  window.guard(['teacher']).then(async (user) => {
    me = user;
    if (window.guideVideo) window.guideVideo({ storageKey: 'guideSeen-teacher-' + user.id, videoId: '6PzShkETKv0', title: 'আগে ভিডিওটা দেখুন — শিক্ষক প্যানেল গাইড', desc: 'আসসালামু আলাইকুম। প্যানেলে পরীক্ষা বসানো, খাতা দেখে নম্বর দেওয়া, বেতন দেখাসহ সবকিছু এই ভিডিওতে দেখানো হয়েছে।' });
    try {
      quranData = await window.api('/api/teacher/quran');
      quranOnly = !!quranData.quran_only;
    } catch { quranData = null; quranOnly = false; }
    renderTeacherQuran();
    const hasQuran = quranData && (quranData.students || []).length;
    window.panel.start(quranOnly ? 'quran' : 'alim', window.setTeacherView, quranOnly || hasQuran ? [] : ['quran']);
    if (!quranOnly) loadAlim(user);
    loadSalary();
  }).catch(() => { /* redirect handled in guard */ });
})();
