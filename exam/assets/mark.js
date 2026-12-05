// Marking page: teacher enters marks + comments for typed/khata answers.
// MCQ is already auto-marked and shown read-only.
(function () {
  'use strict';

  let attemptId = null;

  function itemHtml(d, n) {
    if (d.type === 'mcq') {
      return `<div class="qcard">
        <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)} (টিক-মার্ক)</span><span class="qmarks">${bn(d.got)} / ${bn(d.max_marks)}</span></div>
        <p class="qtext">${esc(d.question)}</p>
        <p>শিক্ষার্থীর উত্তর: <b>${esc(d.my_answer || '(উত্তর দেয়নি)')}</b> · সঠিক উত্তর: <b>${esc(d.correct_answer)}</b></p>
        <p class="muted">টিক-মার্কের নম্বর আপনা-আপনি হয়েছে।</p>
      </div>`;
    }
    const answer = d.type === 'typed'
      ? `<p style="white-space:pre-wrap;background:var(--sand-2);border-radius:10px;padding:12px">${esc(d.my_answer || '(উত্তর দেয়নি)')}</p>`
      : (d.photo_url
        ? `<a href="${esc(d.photo_url)}" target="_blank" rel="noopener"><img class="photo-prev" src="${esc(d.photo_url)}" alt="খাতার ছবি"></a>`
        : `<p class="muted">ছবি জমা দেওয়া হয়নি।</p>`);
    return `<div class="qcard" data-aid="${d.answer_id}">
      <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)} (${d.type === 'typed' ? 'টাইপ' : 'খাতা'})</span><span class="qmarks">সর্বোচ্চ ${bn(d.max_marks)}</span></div>
      <p class="qtext">${esc(d.question)}</p>${answer}
      <div class="grid2">
        <div class="field"><label>নম্বর (০–${bn(d.max_marks)})</label>
          <input type="number" class="marks-in" min="0" max="${d.max_marks}" step="0.5"
            value="${d.got === null || d.got === undefined ? '' : d.got}" data-aid="${d.answer_id}" data-max="${d.max_marks}"></div>
        <div class="field"><label>মতামত (ঐচ্ছিক)</label>
          <input type="text" data-aid="${d.answer_id}" class="comment-in" value="${esc(d.comment || '')}" placeholder="যেমন: বানান ঠিক করুন"></div>
      </div>
    </div>`;
  }

  async function load() {
    const wrap = document.getElementById('markWrap');
    attemptId = new URLSearchParams(location.search).get('attempt');
    if (!attemptId) { wrap.innerHTML = '<p class="empty">খাতা ঠিক করা হয়নি।</p>'; return; }
    let d;
    try {
      d = await window.api(`/api/teacher/scripts/${encodeURIComponent(attemptId)}`);
    } catch (ex) {
      wrap.innerHTML = `<p class="empty">${esc(ex.message)}</p>`;
      return;
    }
    const byType = { mcq: [], typed: [], khata: [] };
    d.detail.forEach((x) => byType[x.type].push(x));
    let n = 0;
    const sec = (title, list) => list.length
      ? `<h2>${title}</h2>` + list.map((x) => itemHtml(x, ++n)).join('') : '';
    wrap.innerHTML = `
      <h1>${esc(d.exam.title)}</h1>
      <p class="lede">${esc(d.student.name)} (${esc(d.student.id)}) · ${esc(d.exam.type)} · জমা: ${fmtDT(d.attempt.submitted_at)}</p>
      <div class="card"><div class="row between">
        <div>বর্তমান মোট: <b id="totalNow">${bn(d.attempt.total_marks)}</b></div>
        <div>${d.attempt.status === 'marked' ? '<span class="badge badge-open">সব চিহ্নিত ✓</span>' : '<span class="badge badge-soon">চিহ্নিত করা বাকি</span>'}</div>
      </div></div>
      ${sec('টিক-মার্ক (আপনা-আপনি নম্বর হয়েছে)', byType.mcq)}
      ${sec('টাইপ করা উত্তর', byType.typed)}
      ${sec('খাতার ছবি', byType.khata)}
      <div class="card" style="text-align:center">
        <button class="btn btn-em" id="saveBtn" style="width:100%;min-height:52px">নম্বর ও মতামত জমা দিন</button>
        <p class="muted">আংশিক জমা দেওয়া যাবে — বাকিটা পরে শেষ করতে পারবেন।</p>
        <a class="btn btn-ghost" href="/exam/teacher.html">খাতার তালিকায় ফিরুন</a>
      </div>`;
    document.getElementById('saveBtn').addEventListener('click', async () => {
      const marks = [];
      wrap.querySelectorAll('input.marks-in').forEach((inp) => {
        const commentEl = wrap.querySelector(`input.comment-in[data-aid="${inp.dataset.aid}"]`);
        marks.push({
          answerId: inp.dataset.aid,
          marks: inp.value === '' ? 0 : Number(inp.value),
          comment: commentEl ? commentEl.value : '',
        });
      });
      try {
        const r = await window.api(`/api/teacher/scripts/${encodeURIComponent(attemptId)}/mark`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ marks }),
        });
        document.getElementById('totalNow').textContent = bn(r.total_marks);
        window.toast(r.status === 'marked' ? 'সব চিহ্নিত হয়েছে ✓' : 'নম্বর জমা হয়েছে।');
        if (r.status === 'marked') load();
      } catch (ex) {
        window.toast('জমা হয়নি: ' + ex.message, true);
      }
    });
  }

  window.guard(['teacher']).then(load).catch(() => { /* redirect handled in guard */ });
})();
