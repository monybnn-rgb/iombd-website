// Exam-taking page: timer, MCQ tick, typed answers, khata photo upload, auto-submit.
// URL: /campus/take.html?exam=<id> (start) or ?attempt=<id> (resume).
(function () {
  'use strict';

  const DISPLAY_KEYS = ['ক', 'খ', 'গ', 'ঘ'];
  let attemptId = null;
  let deadline = 0;
  let submitted = false;
  let timerInt = null;
  let saveTimers = {};
  let examTitle = '';

  function fmtLeft(ms) {
    if (ms < 0) ms = 0;
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    return bn(String(m).padStart(2, '0')) + ':' + bn(String(s % 60).padStart(2, '0'));
  }

  async function saveAnswer(qid, answer) {
    try {
      await window.api(`/api/student/attempts/${attemptId}/answers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ questionId: qid, answer }),
      });
    } catch (ex) {
      window.toast('উত্তর জমা হয়নি: ' + ex.message, true);
    }
  }
  function saveAnswerDebounced(qid, answer) {
    clearTimeout(saveTimers[qid]);
    saveTimers[qid] = setTimeout(() => saveAnswer(qid, answer), 800);
  }

  // ছবি ছোট করা (ব্রাউজারেই): লম্বা দিক সর্বোচ্চ 1600px, JPEG q0.82।
  // iPhone-এর বড় ছবি (৫–১৫ MB) এতে কয়েকশো KB হয়ে যায়, আপলোড নিশ্চিত হয়।
  // ডিকোড করা না গেলে (যেমন কিছু ব্রাউজারে HEIC) আসল ফাইলটাই ফেরত যায়।
  async function compressImage(file) {
    let src = null;
    try {
      if (window.createImageBitmap) {
        src = await createImageBitmap(file, { imageOrientation: 'from-image' });
      }
    } catch { src = null; }
    if (!src) {
      try {
        const url = URL.createObjectURL(file);
        src = await new Promise((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = () => reject(new Error('decode'));
          im.src = url;
        });
        URL.revokeObjectURL(url);
      } catch { return file; }
    }
    const w = src.naturalWidth || src.width;
    const h = src.naturalHeight || src.height;
    if (!w || !h) return file;
    const scale = Math.min(1, 1600 / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    canvas.getContext('2d').drawImage(src, 0, 0, cw, ch);
    if (src.close) src.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!blob) return file;
    return new File([blob], 'khata.jpg', { type: 'image/jpeg' });
  }

  // XHR দিয়ে আপলোড (fetch-এ progress দেখা যায় না, XHR-এ যায়)।
  function uploadFormData(url, fd, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
      };
      xhr.onload = () => {
        let d = {};
        try { d = JSON.parse(xhr.responseText); } catch { /* ignore */ }
        if (xhr.status === 401) { location.href = '/campus/'; reject(new Error('লগইন করুন।')); return; }
        if (xhr.status >= 200 && xhr.status < 300) resolve(d);
        else reject(new Error((d && d.error) || ('সমস্যা হয়েছে (' + xhr.status + ')')));
      };
      xhr.onerror = () => reject(new Error('নেটওয়ার্ক সমস্যা — ইন্টারনেট দেখে আবার চেষ্টা করুন।'));
      xhr.send(fd);
    });
  }

  let lastPhoto = {}; // qid -> File (আবার চেষ্টা করার জন্য)

  async function uploadPhoto(qid, file, statusEl, imgEl, retryEl, blockEl, attemptNo) {
    if (!file) return;
    attemptNo = attemptNo || 1;
    lastPhoto[qid] = file;
    if (retryEl) retryEl.hidden = true;
    statusEl.textContent = t('take.compressing');
    let up = file;
    try { up = await compressImage(file); } catch { up = file; }
    statusEl.textContent = t('take.uploading') + bn(0) + '%';
    const fd = new FormData();
    fd.append('questionId', qid);
    fd.append('file', up);
    try {
      const d = await uploadFormData(`/api/student/attempts/${attemptId}/upload`, fd, (frac) => {
        statusEl.textContent = t('take.uploading') + bn(Math.round(frac * 100)) + '%';
      });
      imgEl.src = d.url;
      if (blockEl) blockEl.hidden = false;
      statusEl.textContent = t('take.photoDone');
      window.toast(t('take.photoDone'));
    } catch (ex) {
      // নেটওয়ার্ক সমস্যায় একবার আপনা-আপনি আবার চেষ্টা; তারপর হাতে চেষ্টা করার বোতাম।
      if (attemptNo === 1 && ex.message.indexOf('নেটওয়ার্ক') === 0) {
        statusEl.textContent = t('take.networkRetry');
        setTimeout(() => uploadPhoto(qid, file, statusEl, imgEl, retryEl, blockEl, 2), 1500);
        return;
      }
      statusEl.textContent = 'ছবি জমা হয়নি: ' + ex.message;
      if (retryEl) retryEl.hidden = false;
      window.toast('ছবি জমা হয়নি।', true);
    }
  }

  function mcqCard(q, n, saved) {
    const opts = q.options.map((o, i) => {
      const checked = saved && saved.answer_text === o.key ? 'checked' : '';
      return `<label class="opt ${checked ? 'sel' : ''}">
        <input type="radio" name="q-${q.id}" value="${esc(o.key)}" ${checked} data-qid="${q.id}">
        <span class="okey">${DISPLAY_KEYS[i]}</span><span>${esc(o.text)}</span>
      </label>`;
    }).join('');
    return `<div class="qcard" data-qid="${q.id}">
      <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)}</span><span class="qmarks">${bn(q.marks)} ${t('student.marksWord')}</span></div>
      <p class="qtext">${esc(q.question)}</p>${opts}</div>`;
  }
  function typedCard(q, n, saved) {
    const val = saved && saved.answer_text ? saved.answer_text : '';
    return `<div class="qcard" data-qid="${q.id}">
      <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)}</span><span class="qmarks">${bn(q.marks)} ${t('student.marksWord')}</span></div>
      <p class="qtext">${esc(q.question)}</p>
      <div class="field"><textarea data-qid="${q.id}" placeholder="এখানে টাইপ করে উত্তর লিখুন…">${esc(val)}</textarea>
      <div class="hint">${t('take.typeHint')}</div></div></div>`;
  }
  function khataCard(q, n, saved) {
    const hasPhoto = saved && saved.photo_key;
    const url = hasPhoto ? `/api/photos/${saved.photo_key}` : '';
    return `<div class="qcard" data-qid="${q.id}">
      <div class="qhead"><span class="qno">প্রশ্ন ${bn(n)}</span><span class="qmarks">${bn(q.marks)} ${t('student.marksWord')}</span></div>
      <p class="qtext">${esc(q.question)}</p>
      <p class="muted">${t('take.khataNote')}</p>
      <div class="row">
        <label class="btn btn-gold" style="cursor:pointer">${t('take.camBtn')}
          <input type="file" accept="image/*" capture="environment" data-qid="${q.id}" data-src="camera" hidden>
        </label>
        <label class="btn btn-ghost" style="cursor:pointer">${t('take.galleryBtn')}
          <input type="file" accept="image/*" data-qid="${q.id}" data-src="gallery" hidden>
        </label>
      </div>
      <span class="muted photo-status" data-qid="${q.id}" translate="no">${hasPhoto ? t('take.photoDone') : ''}</span>
      <button type="button" class="btn btn-ghost btn-sm photo-retry" data-qid="${q.id}" hidden>${t('take.photoRetry')}</button>
      <div class="photo-block" data-qid="${q.id}" ${hasPhoto ? '' : 'hidden'}>
        <p class="photo-cap">প্রশ্ন ${bn(n)}-এর খাতার ছবি</p>
        <img class="photo-prev photo-prev-lg" data-qid="${q.id}" src="${url}" alt="প্রশ্ন ${bn(n)}-এর খাতার ছবি">
        <div><button type="button" class="btn btn-ghost btn-sm photo-retake" data-qid="${q.id}">${t('take.photoRetake')}</button></div>
      </div>
    </div>`;
  }

  function section(title, cards) {
    if (!cards.length) return '';
    return `<h2>${title}</h2>` + cards.join('');
  }

  async function submit(auto) {
    if (submitted) return;
    if (!auto && !confirm(t('take.submitConfirm'))) return;
    submitted = true;
    clearInterval(timerInt);
    try {
      await window.api(`/api/student/attempts/${attemptId}/submit`, { method: 'POST' });
      location.href = '/campus/student.html?submitted=1';
    } catch (ex) {
      submitted = false;
      window.toast('জমা হয়নি: ' + ex.message, true);
    }
  }

  function startTimer() {
    clearInterval(timerInt);
    const el = document.getElementById('timerText');
    const bar = document.getElementById('timerBar');
    const tick = () => {
      const left = deadline - Date.now();
      if (el) el.textContent = fmtLeft(left);
      if (bar) bar.classList.toggle('low', left < 5 * 60 * 1000);
      if (left <= 0) {
        clearInterval(timerInt);
        window.toast(t('take.timeUpToast'));
        submit(true);
      }
    };
    tick();
    timerInt = setInterval(tick, 1000);
  }

  async function load() {
    const wrap = document.getElementById('takeWrap');
    const params = new URLSearchParams(location.search);
    let data;
    try {
      if (attemptId) {
        // Language-toggle re-render: reuse the existing attempt, never re-start.
        data = await window.api(`/api/student/attempts/${attemptId}`);
      } else if (params.get('attempt')) {
        data = await window.api(`/api/student/attempts/${params.get('attempt')}`);
      } else if (params.get('exam')) {
        data = await window.api(`/api/student/exams/${params.get('exam')}/start`, { method: 'POST' });
      } else {
        throw new Error(t('take.notSet'));
      }
    } catch (ex) {
      wrap.innerHTML = `<p class="empty">${esc(ex.message)}</p><p style="text-align:center"><a class="btn btn-em" href="/campus/student.html">${t('take.backBtn')}</a></p>`;
      return;
    }
    attemptId = data.attempt.id;
    deadline = Date.parse(data.attempt.deadline);
    examTitle = data.exam.title;
    const qs = data.questions || [];
    const saved = data.answers || {};
    let n = 0;
    const mcq = qs.filter((q) => q.type === 'mcq').map((q) => mcqCard(q, ++n, saved[q.id]));
    const typed = qs.filter((q) => q.type === 'typed').map((q) => typedCard(q, ++n, saved[q.id]));
    const khata = qs.filter((q) => q.type === 'khata').map((q) => khataCard(q, ++n, saved[q.id]));
    wrap.innerHTML = `
      <h1>${esc(data.exam.title)}</h1>
      <p class="lede">${esc(data.exam.type)} · ${esc(data.exam.subject)} · মোট ${bn(qs.length)}টি প্রশ্ন</p>
      ${data.exam.syllabus ? syllabusHtml(data.exam.syllabus) : ''}
      <div class="timerbar" id="timerBar" translate="no"><span>${t('take.timeLeft')}</span><span class="t" id="timerText">--:--</span></div>
      ${section(t('take.mcqSection'), mcq)}
      ${section(t('take.typedSection'), typed)}
      ${section(t('take.khataSection'), khata)}
      <div class="card" style="text-align:center">
        <p class="muted">${t('take.submitNote')}</p>
        <button class="btn btn-em" id="submitBtn" style="width:100%;min-height:56px;font-size:1.1rem">${t('take.submitBtn')}</button>
      </div>`;
    startTimer();

    // MCQ: save immediately on change.
    wrap.querySelectorAll('input[type=radio]').forEach((r) => {
      r.addEventListener('change', () => {
        r.closest('.qcard').querySelectorAll('.opt').forEach((o) => o.classList.remove('sel'));
        r.closest('.opt').classList.add('sel');
        saveAnswer(r.dataset.qid, r.value);
      });
    });
    // Typed: debounced autosave.
    wrap.querySelectorAll('textarea[data-qid]').forEach((t) => {
      t.addEventListener('input', () => saveAnswerDebounced(t.dataset.qid, t.value));
    });
    // Khata: upload on file pick (camera OR gallery — both go to the same question).
    wrap.querySelectorAll('input[type=file][data-qid]').forEach((f) => {
      f.addEventListener('change', () => {
        const qid = f.dataset.qid;
        const statusEl = wrap.querySelector(`.photo-status[data-qid="${qid}"]`);
        const imgEl = wrap.querySelector(`img.photo-prev[data-qid="${qid}"]`);
        const retryEl = wrap.querySelector(`.photo-retry[data-qid="${qid}"]`);
        const blockEl = wrap.querySelector(`.photo-block[data-qid="${qid}"]`);
        if (f.files && f.files[0]) uploadPhoto(qid, f.files[0], statusEl, imgEl, retryEl, blockEl);
        f.value = ''; // একই ফাইল আবার বেছে নিলেও change চলবে
      });
    });
    // Khata: retry button (শেষ চেষ্টা করা ফাইলটাই আবার পাঠায়)।
    wrap.querySelectorAll('.photo-retry[data-qid]').forEach((b) => {
      b.addEventListener('click', () => {
        const qid = b.dataset.qid;
        const statusEl = wrap.querySelector(`.photo-status[data-qid="${qid}"]`);
        const imgEl = wrap.querySelector(`img.photo-prev[data-qid="${qid}"]`);
        const blockEl = wrap.querySelector(`.photo-block[data-qid="${qid}"]`);
        if (lastPhoto[qid]) uploadPhoto(qid, lastPhoto[qid], statusEl, imgEl, b, blockEl);
      });
    });
    // Khata: retake button — opens the camera again for a new photo.
    wrap.querySelectorAll('.photo-retake[data-qid]').forEach((b) => {
      b.addEventListener('click', () => {
        const cam = wrap.querySelector(`input[type=file][data-qid="${b.dataset.qid}"][data-src="camera"]`);
        if (cam) cam.click();
      });
    });
    document.getElementById('submitBtn').addEventListener('click', () => submit(false));
    window.addEventListener('beforeunload', (e) => {
      if (!submitted) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  // Flush any pending debounced typed-answer saves before re-rendering,
  // so toggling the language never loses a just-typed answer. MCQ saves
  // are immediate, so only typed answers can be pending here.
  function flushPendingSaves() {
    Object.keys(saveTimers).forEach((qid) => {
      clearTimeout(saveTimers[qid]);
      const ta = document.querySelector(`textarea[data-qid="${qid}"]`);
      if (ta) saveAnswer(qid, ta.value);
    });
    saveTimers = {};
  }

  window.onExamLangChange(() => {
    if (!attemptId) return; // first load still in flight — it renders in the new language anyway
    flushPendingSaves();
    load();
  });

  window.guard(['student']).then(load).catch(() => { /* redirect handled in guard */ });
})();
