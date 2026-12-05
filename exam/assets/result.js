// Student result detail: total + per-question marks and teacher comments.
(function () {
  'use strict';

  function itemHtml(d, n) {
    let body = '';
    if (d.type === 'mcq') {
      body = `<p>আপনার উত্তর: <b>${esc(d.my_answer || '(উত্তর দেয়নি)')}</b> ${d.is_correct ? '<span class="badge badge-open">সঠিক ✓</span>' : '<span class="badge badge-red">ভুল</span>'}</p>
        ${d.is_correct ? '' : `<p class="muted">সঠিক উত্তর: ${esc(d.correct_answer)}</p>`}`;
    } else if (d.type === 'typed') {
      body = `<p style="white-space:pre-wrap">${esc(d.my_answer || '(উত্তর দেয়নি)')}</p>`;
    } else {
      body = d.photo_url
        ? `<a href="${esc(d.photo_url)}" target="_blank" rel="noopener"><img class="photo-prev" src="${esc(d.photo_url)}" alt="খাতার ছবি"></a>`
        : `<p class="muted">ছবি জমা দেওয়া হয়নি।</p>`;
    }
    const got = d.got === null || d.got === undefined
      ? '<span class="badge badge-soon">শিক্ষক দেখছেন</span>'
      : `<b>${bn(d.got)} / ${bn(d.max_marks)}</b>`;
    return `<div class="qcard">
      <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)}</span><span class="qmarks">${got}</span></div>
      <p class="qtext">${esc(d.question)}</p>${body}
      ${d.comment ? `<p class="muted">শিক্ষকের মতামত: ${esc(d.comment)}</p>` : ''}
    </div>`;
  }

  async function load() {
    const wrap = document.getElementById('resultWrap');
    const id = new URLSearchParams(location.search).get('attempt');
    if (!id) { wrap.innerHTML = '<p class="empty">ফলাফল ঠিক করা হয়নি।</p>'; return; }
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
        <div style="font-size:.95rem;color:var(--ink-2)">মোট নম্বর</div>
        <div style="font-size:2.2rem;font-weight:800;color:var(--emerald)">${bn(d.total_marks)}</div>
        <div class="muted">${d.status === 'marked' ? 'সব খাতা দেখা হয়েছে' : 'কিছু খাতা এখনো দেখা বাকি — নম্বর পরে বাড়তে পারে'}</div>
      </div>
      ${sec('টিক-মার্ক', byType.mcq)}
      ${sec('টাইপ করা উত্তর', byType.typed)}
      ${sec('খাতার ছবি', byType.khata)}
      <p style="text-align:center"><a class="btn btn-ghost" href="/exam/student.html">আমার পরীক্ষায় ফিরুন</a></p>`;
  }

  window.guard(['student']).then(load).catch(() => { /* redirect handled in guard */ });
})();
