// Teacher dashboard: scripts for my subject only, with marking progress,
// plus question creation (my subject only) and my bank questions.
(function () {
  'use strict';

  const TYPE_BN = { mcq: 'টিক-মার্ক', typed: 'টাইপ', khata: 'খাতা (ছবি)' };
  let me = null; // logged-in teacher (for the routine's teacher name)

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
      el.innerHTML = '<p class="empty">এখন কোনো জমা দেওয়া খাতা নেই। শিক্ষার্থীরা পরীক্ষা জমা দিলে এখানে আসবে।</p>';
      return;
    }
    el.innerHTML = `<table class="tbl card"><thead><tr>
      <th>শিক্ষার্থী</th><th>পরীক্ষা</th><th>জমা</th><th>খাতা দেখা</th><th>মোট</th><th></th>
    </tr></thead><tbody>` + d.scripts.map((s) => {
      const done = s.written_marked >= s.written_total;
      return `<tr>
        <td><b>${esc(s.student_name)}</b><br><span class="muted">${esc(s.student_id)}</span></td>
        <td>${esc(s.exam_title)}<br><span class="muted">${esc(s.exam_type)}</span></td>
        <td>${fmtDT(s.submitted_at)}</td>
        <td>${bn(s.written_marked)} / ${bn(s.written_total)} ${done ? '<span class="badge badge-open">শেষ ✓</span>' : '<span class="badge badge-soon">বাকি</span>'}</td>
        <td><b>${bn(s.total_marks)}</b></td>
        <td><a class="btn btn-em btn-sm" href="/exam/mark.html?attempt=${encodeURIComponent(s.attempt_id)}">খাতা দেখুন</a></td>
      </tr>`;
    }).join('') + '</tbody></table>';
  }

  // ---------- exam routine (my subject's exams, grouped by date) ----------
  function routineCard(e, teacherName) {
    const now = Date.now();
    const start = Date.parse(e.start_at), end = Date.parse(e.end_at);
    const status = now < start ? 'upcoming' : now <= end ? 'open' : 'closed';
    const badge = status === 'open' ? '<span class="badge badge-open">চলছে</span>'
      : status === 'upcoming' ? '<span class="badge badge-soon">আসছে</span>'
      : '<span class="badge badge-closed">শেষ</span>';
    return `<div class="card">
      <div class="row between"><h3>${esc(e.title)}</h3>${badge}</div>
      <p><span class="badge badge-done">${esc(e.type)}</span> ${esc(e.subject)} · শিক্ষক: ${esc(teacherName)}</p>
      <p class="muted">সময়: ${fmtDT(e.start_at)} — ${fmtTime(e.end_at)}</p>
      ${e.syllabus ? syllabusHtml(e.syllabus) : '<p class="muted">সিলেবাস এখনো দেওয়া হয়নি — নিচে সিলেবাস দিন।</p>'}
      ${status === 'open' ? '<p class="muted">পরীক্ষা চলছে — শিক্ষার্থীরা এখন পরীক্ষা দিচ্ছে।</p>' : ''}
    </div>`;
  }
  function renderRoutine(exams, teacherName) {
    const el = document.getElementById('routineList');
    if (!exams.length) {
      el.innerHTML = '<p class="empty">আপনার বিষয়ের কোনো পরীক্ষা এখনো তৈরি হয়নি — অফিস পরীক্ষা বানালে এখানে আসবে।</p>';
      return;
    }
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
    let html = `<h3>আজকের পরীক্ষা <span class="badge badge-open">আজ</span></h3>`;
    html += todayExams.length
      ? todayExams.map((e) => routineCard(e, teacherName)).join('')
      : '<p class="empty">আজ আপনার কোনো পরীক্ষা নেই।</p>';
    if (futureDays.length) {
      html += '<h3>আগামী পরীক্ষা</h3>';
      futureDays.forEach((k) => {
        html += `<h3>${fmtDay(groups[k][0].start_at)}</h3>` + groups[k].map((e) => routineCard(e, teacherName)).join('');
      });
    }
    if (pastDays.length) {
      html += '<h3>শেষ হওয়া পরীক্ষা</h3>';
      pastDays.forEach((k) => {
        html += `<h3>${fmtDay(groups[k][0].start_at)}</h3>` + groups[k].map((e) => routineCard(e, teacherName)).join('');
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
    renderRoutine(d.exams || [], user ? user.name : '');
    if (!d.exams.length) {
      el.innerHTML = '<p class="empty">আপনার বিষয়ের কোনো পরীক্ষা এখনো তৈরি হয়নি — অফিস পরীক্ষা বানালে এখানে আসবে।</p>';
      return;
    }
    el.innerHTML = d.exams.map((e) => {
      const s = e.syllabus || {};
      return `<div class="card" data-exam="${esc(e.id)}">
      <div class="row between"><h3>${esc(e.title)}</h3>
      <span class="badge ${e.published ? 'badge-open' : 'badge-soon'}">${e.published ? 'প্রকাশিত' : 'অপ্রকাশিত'}</span></div>
      <p class="muted">${esc(e.type)} · ${fmtDT(e.start_at)} — ${fmtDT(e.end_at)}</p>
      ${e.syllabus ? syllabusHtml(e.syllabus) : '<p class="muted">সিলেবাস এখনো দেওয়া হয়নি।</p>'}
      <form class="sylForm">
        <div class="grid2">
          <div class="field"><label>অধ্যায় (থেকে)</label><input name="from_chapter" required value="${esc(s.from_chapter || '')}" placeholder="যেমন: ১ম অধ্যায়"></div>
          <div class="field"><label>অধ্যায় (পর্যন্ত)</label><input name="to_chapter" required value="${esc(s.to_chapter || '')}" placeholder="যেমন: ৩য় অধ্যায়"></div>
        </div>
        <div class="field"><label>অধ্যায়ের নাম (ঐচ্ছিক)</label><input name="chapter_names" value="${esc(s.chapter_names || '')}" placeholder="যেমন: আলিফ-বা ও হারাকাত, তানবীন, জযম"></div>
        <div class="grid2">
          <div class="field"><label>পৃষ্ঠা (থেকে, ঐচ্ছিক)</label><input name="pages_from" type="number" min="1" value="${s.pages_from || ''}" placeholder="১"></div>
          <div class="field"><label>পৃষ্ঠা (পর্যন্ত, ঐচ্ছিক)</label><input name="pages_to" type="number" min="1" value="${s.pages_to || ''}" placeholder="১০"></div>
        </div>
        <div class="field"><label>শিক্ষকের মতামত — কীভাবে পড়তে হবে (ঐচ্ছিক)</label><textarea name="advice" placeholder="যেমন: প্রতিদিন ১০ মিনিট করে পড়ুন — নতুন শব্দ মুখস্থ করে খাতায় লিখে অভ্যাস করুন।">${esc(s.advice || '')}</textarea></div>
        <div class="row">
          <button class="btn btn-em btn-sm" type="submit">সিলেবাস জমা দিন</button>
          ${e.syllabus ? '<button class="btn btn-ghost btn-sm" type="button" data-clear>সিলেবাস মুছুন</button>' : ''}
        </div>
      </form>
    </div>`;
    }).join('');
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
          window.toast('সিলেবাস জমা হয়েছে — শিক্ষার্থীরা এখন দেখতে পাবে।');
          loadSyllabus(me);
        } catch (ex) { window.toast(ex.message, true); }
      });
      const clearBtn = form.querySelector('[data-clear]');
      if (clearBtn) clearBtn.addEventListener('click', async () => {
        if (!confirm('এই পরীক্ষার সিলেবাস মুছবেন তো?')) return;
        const examId = form.closest('[data-exam]').dataset.exam;
        try {
          await window.api('/api/teacher/syllabus', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ examId, syllabus: null }) });
          window.toast('সিলেবাস মোছা হয়েছে।');
          loadSyllabus(me);
        } catch (ex) { window.toast(ex.message, true); }
      });
    });
  }

  // ---------- my bank questions ----------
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
      el.innerHTML = '<p class="empty">আপনার বিষয়ের ব্যাংকে এখনো কোনো প্রশ্ন নেই — উপরে প্রথম প্রশ্ন লিখুন।</p>';
      return;
    }
    const qRow = (q) => {
      let extra = '';
      if (q.type === 'mcq') {
        const o = JSON.parse(q.options_json || '{}');
        extra = `<br><span class="muted">ক) ${esc(o['ক'] || '')} · খ) ${esc(o['খ'] || '')} · গ) ${esc(o['গ'] || '')} · ঘ) ${esc(o['ঘ'] || '')} · সঠিক: ${esc(q.correct_answer)}</span>`;
      }
      return `<tr><td>${esc(q.question)}${extra}</td><td>${TYPE_BN[q.type]}</td><td>${bn(q.marks)}</td></tr>`;
    };
    el.innerHTML = `<table class="tbl card"><thead><tr><th>প্রশ্ন</th><th>ধরণ</th><th>নম্বর</th></tr></thead><tbody>
      ${d.questions.filter((q) => q.type === 'mcq').map(qRow).join('')}
      ${d.questions.filter((q) => q.type === 'typed').map(qRow).join('')}
      ${d.questions.filter((q) => q.type === 'khata').map(qRow).join('')}
    </tbody></table>`;
  }

  // ---------- question creation form (same design as the office manual form) ----------
  function initQuestionForm(user) {
    const subjEl = document.getElementById('tqSubject');
    subjEl.textContent = user.subject || 'ঠিক করা হয়নি — অফিসকে জানান';
    document.getElementById('tqType').addEventListener('change', (e) => {
      document.getElementById('tqOpts').style.display = e.target.value === 'mcq' ? '' : 'none';
    });
    document.getElementById('tqForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const type = f.get('type');
      const payload = { type, question: f.get('question') };
      if (type === 'mcq') {
        payload.options = { 'ক': f.get('ok'), 'খ': f.get('okh'), 'গ': f.get('og'), 'ঘ': f.get('ogh') };
        payload.correct_answer = f.get('correct_answer');
      }
      try {
        await window.api('/api/teacher/questions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        window.toast('প্রশ্ন ব্যাংকে যোগ হয়েছে।');
        ev.target.reset();
        document.getElementById('tqOpts').style.display = '';
        loadMyQuestions();
      } catch (ex) { window.toast(ex.message, true); }
    });
  }

  window.guard(['teacher']).then((user) => { me = user; load(); loadSyllabus(user); initQuestionForm(user); loadMyQuestions(); }).catch(() => { /* redirect handled in guard */ });
})();
