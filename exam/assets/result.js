// Student result detail: total + per-question marks and teacher comments.
(function () {
  'use strict';

  function itemHtml(d, n) {
    let body = '';
    if (d.type === 'mcq') {
      body = `<p>${t('result.yourAnswer')}<b>${esc(d.my_answer || t('result.noAnswer'))}</b> ${d.is_correct ? '<span class="badge badge-open">' + t('result.correct') + '</span>' : '<span class="badge badge-red">' + t('result.wrong') + '</span>'}</p>
        ${d.is_correct ? '' : `<p class="muted">${t('result.correctAnswer')}${esc(d.correct_answer)}</p>`}`;
    } else if (d.type === 'typed') {
      body = `<p style="white-space:pre-wrap">${esc(d.my_answer || t('result.noAnswer'))}</p>`;
    } else {
      body = d.photo_url
        ? `<a href="${esc(d.photo_url)}" target="_blank" rel="noopener"><img class="photo-prev" src="${esc(d.photo_url)}" alt="${t('mark.photoAlt')}"></a>`
        : `<p class="muted">${t('mark.photoNone')}</p>`;
    }
    const got = d.got === null || d.got === undefined
      ? '<span class="badge badge-soon">' + t('result.checking') + '</span>'
      : `<b>${bn(d.got)} / ${bn(d.max_marks)}</b>`;
    return `<div class="qcard">
      <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)}</span><span class="qmarks">${got}</span></div>
      <p class="qtext">${esc(d.question)}</p>${body}
      ${d.comment ? `<p class="muted">${t('result.teacherComment')}${esc(d.comment)}</p>` : ''}
    </div>`;
  }

  async function load() {
    const wrap = document.getElementById('resultWrap');
    const id = new URLSearchParams(location.search).get('attempt');
    if (!id) { wrap.innerHTML = '<p class="empty">' + t('result.notSet') + '</p>'; return; }
    let d;
    try {
      d = await window.api(`/api/student/results/${encodeURIComponent(id)}`);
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
      <p class="lede">${esc(d.exam.type)} · ${esc(d.exam.subject)} · জমা: ${fmtDT(d.submitted_at)}</p>
      <div class="card" style="text-align:center">
        <div style="font-size:.95rem;color:var(--ink-2)">${t('result.totalLabel')}</div>
        <div style="font-size:2.2rem;font-weight:800;color:var(--emerald)">${bn(d.total_marks)}</div>
        <div class="muted">${d.status === 'marked' ? t('result.allMarked') : t('result.partial')}</div>
      </div>
      ${sec(t('result.mcqSection'), byType.mcq)}
      ${sec(t('result.typedSection'), byType.typed)}
      ${sec(t('result.khataSection'), byType.khata)}
      <p style="text-align:center"><a class="btn btn-ghost" href="/exam/student.html">${t('result.backBtn')}</a></p>`;
  }

  window.onExamLangChange(() => load()); // read-only page — nothing typed to preserve

  window.guard(['student']).then(load).catch(() => { /* redirect handled in guard */ });
})();
