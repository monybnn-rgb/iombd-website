// Student dashboard: my exams + my (published) results.
//
// Two separate buttons (tabs) on top:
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

  const TYPE_BADGE = { 'মাসিক': 'badge-gold', 'প্রথম সাময়িক': 'badge-done', 'দ্বিতীয় সাময়িক': 'badge-done', 'তৃতীয় সাময়িক': 'badge-done' };

  let examsData = [];
  let view = 'routine'; // 'routine' | 'questions'

  function statusBadge(e) {
    if (e.status === 'open') return '<span class="badge badge-open">চলছে</span>';
    if (e.status === 'upcoming') return '<span class="badge badge-soon">আসছে</span>';
    return '<span class="badge badge-closed">শেষ</span>';
  }

  // Syllabus toggle: click "সিলেবাস" on an exam card to show/hide that
  // exam's syllabus. Exposed on window so the mock harness can drive it.
  window.toggleSyllabus = function (id) {
    const box = document.querySelector('[data-sylbox="' + id + '"]');
    const btn = document.querySelector('[data-syl="' + id + '"]');
    if (!box || !btn) return;
    box.hidden = !box.hidden;
    btn.textContent = box.hidden ? '📖 সিলেবাস দেখুন' : '📖 সিলেবাস লুকান';
    btn.setAttribute('aria-expanded', String(!box.hidden));
  };

  function syllabusBlock(e) {
    const inner = e.syllabus ? syllabusHtml(e.syllabus) : '<p class="muted">সিলেবাস এখনো দেওয়া হয়নি।</p>';
    return `<div class="row"><button type="button" class="btn btn-ghost btn-sm" data-syl="${esc(e.id)}" aria-expanded="false">📖 সিলেবাস দেখুন</button></div>
      <div data-sylbox="${esc(e.id)}" hidden>${inner}</div>`;
  }

  // Action row for an exam card. Same take-exam flow in both views; the
  // questions view additionally locks upcoming exams with their start time.
  function actionHtml(e, mode) {
    const att = e.attempt;
    if (e.status === 'open' && !att) {
      return `<a class="btn btn-em" href="/exam/take.html?exam=${encodeURIComponent(e.id)}">পরীক্ষা দিন</a>`;
    }
    if (e.status === 'open' && att && att.status === 'in_progress') {
      return `<a class="btn btn-em" href="/exam/take.html?attempt=${encodeURIComponent(att.id)}">চালিয়ে যান</a>`;
    }
    if (att && att.status !== 'in_progress') {
      let h = '<span class="badge badge-done">জমা হয়েছে</span>';
      if (e.result_published) {
        h += ` <a class="btn btn-ghost btn-sm" href="/exam/result.html?attempt=${encodeURIComponent(att.id)}">ফলাফল দেখুন</a>`;
      } else {
        h += ' <span class="muted">ফলাফল এখনো প্রকাশ হয়নি</span>';
      }
      return h;
    }
    if (e.status === 'upcoming') {
      // Questions view: locked — start date/time shown, no questions yet.
      if (mode === 'questions') return '';
      return `<span class="muted">পরীক্ষা শুরু হবে: ${fmtDT(e.start_at)}</span>`;
    }
    return '<span class="muted">সময় শেষ</span>';
  }

  function examCard(e, mode) {
    const counts = e.counts || { mcq: 0, typed: 0, khata: 0 };
    const locked = mode === 'questions' && e.status === 'upcoming'
      ? `<p class="locked">🔒 লক করা — পরীক্ষা শুরু হবে: ${fmtDT(e.start_at)}</p>`
      : '';
    const action = actionHtml(e, mode);
    return `<div class="card">
      <div class="row between">
        <h3>${esc(e.title)}</h3>
        ${statusBadge(e)}
      </div>
      <p><span class="badge ${TYPE_BADGE[e.type] || 'badge-done'}">${esc(e.type)}</span> ${esc(e.subject)}${e.teacher ? ` · শিক্ষক: ${esc(e.teacher)}` : ''}</p>
      <p class="muted">সময়: ${fmtDT(e.start_at)} — ${fmtTime(e.end_at)} · ${bn(e.duration_min)} মিনিট · মোট ${bn(e.total_marks)} নম্বর</p>
      <p class="muted">প্রশ্ন: টিক-মার্ক ${bn(counts.mcq)}টি · টাইপ ${bn(counts.typed)}টি · খাতা ${bn(counts.khata)}টি</p>
      ${locked}
      ${syllabusBlock(e)}
      ${action ? `<div class="row">${action}</div>` : ''}
    </div>`;
  }

  // Date-grouped exam list (Dhaka time): today's exams separate and
  // highlighted, then upcoming (per-date headings), then finished.
  // Same grouping in both views — only the card's action differs.
  function groupHtml(exams, mode) {
    const today = todayKey();
    const groups = {};
    exams.forEach((e) => {
      const k = dayKey(e.start_at);
      (groups[k] = groups[k] || []).push(e);
    });
    const days = Object.keys(groups).sort();
    const todayExams = groups[today] || [];
    const futureDays = days.filter((k) => k > today);
    const pastDays = days.filter((k) => k < today).reverse();
    let html = `<h2>আজকের পরীক্ষা <span class="badge badge-open">আজ</span></h2>`;
    html += todayExams.length
      ? todayExams.map((e) => examCard(e, mode)).join('')
      : '<p class="empty">আজ কোনো পরীক্ষা নেই।</p>';
    if (futureDays.length) {
      html += '<h2>আগামী পরীক্ষা</h2>';
      futureDays.forEach((k) => {
        html += `<h3>${fmtDay(groups[k][0].start_at)}</h3>` + groups[k].map((e) => examCard(e, mode)).join('');
      });
    }
    if (pastDays.length) {
      html += '<h2>শেষ হওয়া পরীক্ষা</h2>';
      pastDays.forEach((k) => {
        html += `<h3>${fmtDay(groups[k][0].start_at)}</h3>` + groups[k].map((e) => examCard(e, mode)).join('');
      });
    }
    return html;
  }

  function renderExams() {
    const examsEl = document.getElementById('examList');
    if (!examsEl) return;
    examsEl.innerHTML = examsData.length
      ? groupHtml(examsData, view)
      : '<p class="empty">এখন কোনো পরীক্ষা নেই।</p>';
  }

  // Switch between the two views. Exposed on window so the mock harness
  // can drive it.
  window.setStudentView = function (v) {
    if (v !== 'routine' && v !== 'questions') return;
    view = v;
    document.querySelectorAll('#viewTabs button').forEach((b) => {
      b.classList.toggle('on', b.dataset.view === v);
    });
    renderExams();
  };

  function bindTabs() {
    const tabs = document.getElementById('viewTabs');
    if (tabs) {
      tabs.addEventListener('click', (ev) => {
        const b = ev.target.closest('button[data-view]');
        if (b) window.setStudentView(b.dataset.view);
      });
    }
    const list = document.getElementById('examList');
    if (list) {
      list.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-syl]');
        if (b) window.toggleSyllabus(b.dataset.syl);
      });
    }
  }

  async function load() {
    bindTabs();
    const examsEl = document.getElementById('examList');
    const resEl = document.getElementById('resultList');
    try {
      const d = await window.api('/api/student/exams');
      examsData = d.exams || [];
      renderExams();
    } catch (ex) {
      examsEl.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
    try {
      const r = await window.api('/api/student/results');
      resEl.innerHTML = r.results.length
        ? r.results.map((x) => `<div class="card"><div class="row between">
            <div><h3>${esc(x.title)}</h3>
            <p class="muted">${esc(x.type)} · ${esc(x.subject)} · জমা: ${fmtDT(x.submitted_at)}</p></div>
            <div style="text-align:right"><div style="font-size:1.4rem;font-weight:800;color:var(--emerald)">${bn(x.total_marks)} / ${bn(x.max_marks)}</div>
            <a class="btn btn-ghost btn-sm" href="/exam/result.html?attempt=${encodeURIComponent(x.attempt_id)}">বিস্তারিত</a></div>
          </div></div>`).join('')
        : '<p class="empty">এখনো কোনো ফলাফল প্রকাশ হয়নি।</p>';
    } catch (ex) {
      resEl.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
    }
  }

  window.guard(['student']).then(load).catch(() => { /* redirect handled in guard */ });
})();
