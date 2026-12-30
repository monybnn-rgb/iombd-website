// Marking page: teacher enters marks + comments for typed/khata answers.
// MCQ is already auto-marked and shown read-only.
(function () {
  'use strict';

  let attemptId = null;

  function itemHtml(d, n) {
    if (d.type === 'mcq') {
      return `<div class="qcard">
        <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)} (${t('teacher.qMcq')})</span><span class="qmarks">${bn(d.got)} / ${bn(d.max_marks)}</span></div>
        <p class="qtext">${esc(d.question)}</p>
        <p>শিক্ষার্থীর উত্তর: <b>${esc(d.my_answer || t('mark.noAnswer'))}</b> · ${t('result.correctAnswer')}<b>${esc(d.correct_answer)}</b></p>
        <p class="muted">${t('mark.mcqNote')}</p>
      </div>`;
    }
    const answer = d.type === 'typed'
      ? `<p style="white-space:pre-wrap;background:#f3ecd9;color:#1d2b25;border-radius:10px;padding:12px">${esc(d.my_answer || t('mark.noAnswer'))}</p>`
      : (d.photo_url
        ? `<a href="${esc(d.photo_url)}" target="_blank" rel="noopener"><img class="photo-prev" src="${esc(d.photo_url)}" alt="${t('mark.photoAlt')}"></a>`
        : `<p class="muted">${t('mark.photoNone')}</p>`);
    return `<div class="qcard" data-aid="${d.answer_id}">
      <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)} (${d.type === 'typed' ? t('teacher.qTyped') : 'খাতা'})</span><span class="qmarks">সর্বোচ্চ ${bn(d.max_marks)}</span></div>
      <p class="qtext">${esc(d.question)}</p>${answer}
      <div class="grid2">
        <div class="field"><label>${t('mark.marksLabel')} (০–${bn(d.max_marks)})</label>
          <input type="number" class="marks-in" min="0" max="${d.max_marks}" step="0.5"
            value="${d.got === null || d.got === undefined ? '' : d.got}" data-aid="${d.answer_id}" data-max="${d.max_marks}"></div>
        <div class="field"><label>${t('mark.commentLabel')}</label>
          <input type="text" data-aid="${d.answer_id}" class="comment-in" value="${esc(d.comment || '')}" placeholder="${t('mark.commentPh')}"></div>
      </div>
    </div>`;
  }

  async function load() {
    const wrap = document.getElementById('markWrap');
    attemptId = new URLSearchParams(location.search).get('attempt');
    if (!attemptId) { wrap.innerHTML = '<p class="empty">' + t('mark.notSet') + '</p>'; return; }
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
        <div>${t('mark.currentTotal')}<b id="totalNow">${bn(d.attempt.total_marks)}</b></div>
        <div>${d.attempt.status === 'marked' ? '<span class="badge badge-open">' + t('mark.allMarked') + '</span>' : '<span class="badge badge-soon">' + t('mark.markingLeft') + '</span>'}</div>
      </div></div>
      ${d.exam.marks_locked ? `<div class="card"><p><b>${t('mark.lockedNote')}</b></p></div>` : ''}
      ${sec(t('mark.mcqSection'), byType.mcq)}
      ${sec(t('mark.typedSection'), byType.typed)}
      ${sec(t('mark.khataSection'), byType.khata)}
      <div class="card" style="text-align:center">
        <button class="btn btn-em" id="saveBtn" style="width:100%;min-height:52px">${t('mark.saveBtn')}</button>
        <p class="muted">${t('mark.partialNote')}</p>
        <a class="btn btn-ghost" href="/campus/teacher.html#scripts">${t('mark.backBtn')}</a>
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
        window.toast(r.status === 'marked' ? t('mark.allDone') : t('mark.saved'));
        if (r.status === 'marked') load();
      } catch (ex) {
        window.toast('জমা হয়নি: ' + ex.message, true);
      }
    });
    if (d.exam.marks_locked) {
      wrap.querySelectorAll('input.marks-in, input.comment-in').forEach((inp) => { inp.disabled = true; });
      const sb = document.getElementById('saveBtn');
      if (sb) sb.disabled = true;
    }
  }

  // Re-render on language change, preserving anything the teacher has
  // already typed: read marks/comments out of the DOM first, re-render
  // from the server, then restore the typed values (the server still
  // holds the old values until Save is pressed).
  window.onExamLangChange(async () => {
    const typed = {};
    document.querySelectorAll('input.marks-in').forEach((inp) => {
      typed[inp.dataset.aid] = typed[inp.dataset.aid] || {};
      typed[inp.dataset.aid].marks = inp.value;
    });
    document.querySelectorAll('input.comment-in').forEach((inp) => {
      typed[inp.dataset.aid] = typed[inp.dataset.aid] || {};
      typed[inp.dataset.aid].comment = inp.value;
    });
    await load();
    Object.keys(typed).forEach((aid) => {
      const m = document.querySelector(`input.marks-in[data-aid="${aid}"]`);
      if (m && typed[aid].marks !== undefined) m.value = typed[aid].marks;
      const c = document.querySelector(`input.comment-in[data-aid="${aid}"]`);
      if (c && typed[aid].comment !== undefined) c.value = typed[aid].comment;
    });
  });

  window.guard(['teacher']).then(load).catch(() => { /* redirect handled in guard */ });
})();
