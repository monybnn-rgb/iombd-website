// IOMBD Exam App — AI সহকারী চ্যাট (তলাবা ক্যাম্পাসের ভেতরে)।
// তিন প্যানেলেই (ছাত্র/শিক্ষক/অ্যাডমিন) একই ফাইল: নিচে ডানদিকে সোনালি
// গোল "AI" বোতাম, চাপলে চ্যাট প্যানেল খোলে। মোবাইলে প্যানেলটা নিচ থেকে
// ওঠা শিটের মতো হয়। উত্তর আসে POST /api/assistant/chat থেকে —
// সার্ভারই দেখে কে জিজ্ঞেস করছে, তাই এখানে কোনো তথ্য ছাঁকা হয় না।
// উত্তর plain text হিসেবে দেখানো হয় (HTML escape করে) — AI-র লেখা
// কখনো HTML হিসেবে চলে না।
(function () {
  'use strict';

  function T(key, fb) { return (typeof window.t === 'function') ? window.t(key) : fb; }

  var CHIPS = {
    student: ['asst.chipMyResult', 'asst.chipNextExam', 'asst.chipMyBooks'],
    teacher: ['asst.chipMyScripts', 'asst.chipMySalary', 'asst.chipHowMark'],
    admin: ['asst.chipStudents', 'asst.chipTodayExams', 'asst.chipHowExam'],
  };
  var CHIP_FB = {
    'asst.chipMyResult': 'আমার রেজাল্ট',
    'asst.chipNextExam': 'আগামী পরীক্ষা',
    'asst.chipMyBooks': 'আমার বই',
    'asst.chipMyScripts': 'আমার খাতা',
    'asst.chipMySalary': 'আমার বেতন',
    'asst.chipHowMark': 'খাতা কিভাবে দেখবো',
    'asst.chipStudents': 'কতজন শিক্ষার্থী',
    'asst.chipTodayExams': 'আজকের পরীক্ষা',
    'asst.chipHowExam': 'পরীক্ষা কিভাবে বানাবো',
  };
  var WELCOME = {
    student: ['asst.welcomeStudent', 'আসসালামু আলাইকুম! আপনার পরীক্ষা, ফলাফল, বই আর রেকর্ডের ব্যাপারে জিজ্ঞেস করতে পারেন।'],
    teacher: ['asst.welcomeTeacher', 'আসসালামু আলাইকুম! আপনার খাতা, বেতন আর বিষয়ের ব্যাপারে জিজ্ঞেস করতে পারেন।'],
    admin: ['asst.welcomeAdmin', 'আসসালামু আলাইকুম! শিক্ষার্থী, পরীক্ষা, ফলাফল আর বেতনের ব্যাপারে জিজ্ঞেস করতে পারেন।'],
  };
  var SUBTITLE = {
    student: ['asst.subtitleStudent', 'শুধু আপনার তথ্য দেখতে পারে'],
    teacher: ['asst.subtitleTeacher', 'শুধু আপনার বিষয় ও খাতা'],
    admin: ['asst.subtitleAdmin', 'সব তথ্য দেখতে পারে'],
  };

  var busy = false;

  function escHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function textHtml(s) {
    return escHtml(s).replace(/\n/g, '<br>');
  }

  function addMsg(bodyEl, text, kind) {
    var d = document.createElement('div');
    d.className = 'asst-msg ' + kind;
    d.innerHTML = textHtml(text);
    bodyEl.appendChild(d);
    bodyEl.scrollTop = bodyEl.scrollHeight;
    return d;
  }

  async function send(bodyEl, inputEl, text) {
    text = (text || '').trim();
    if (!text || busy) return;
    busy = true;
    addMsg(bodyEl, text, 'q');
    inputEl.value = '';
    var typing = addMsg(bodyEl, T('asst.typing', 'লিখছে…'), 'a asst-typing');
    try {
      var d = await window.api('/api/assistant/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      typing.remove();
      addMsg(bodyEl, (d && d.answer) || T('asst.error', 'দুঃখিত, এখন উত্তর দেওয়া যাচ্ছে না — অফিসে যোগাযোগ করুন (০১৬৪৭-৩৯৯৩০৩)।'), 'a');
    } catch (e) {
      typing.remove();
      addMsg(bodyEl, T('asst.error', 'দুঃখিত, এখন উত্তর দেওয়া যাচ্ছে না — অফিসে যোগাযোগ করুন (০১৬৪৭-৩৯৯৩০৩)।'), 'a');
    }
    busy = false;
    inputEl.focus();
  }

  async function init() {
    if (document.getElementById('asstFab')) return;
    // exam.js defines window.me as an async function returning the
    // logged-in user; tolerate a plain object too, so the widget never
    // dies silently if a page sets window.me directly.
    var user = window.me;
    if (typeof user === 'function') {
      try { user = await user(); } catch (e) { return; }
    }
    if (!user || !user.role || user.viewed_by) return; // no chat while an admin only views
    var role = user.role;
    var w = WELCOME[role] || WELCOME.student;
    var st = SUBTITLE[role] || SUBTITLE.student;

    var fab = document.createElement('button');
    fab.id = 'asstFab';
    fab.type = 'button';
    fab.className = 'asst-fab';
    fab.title = T('asst.title', 'AI সহকারী');
    fab.textContent = 'AI';
    document.body.appendChild(fab);

    var panel = document.createElement('div');
    panel.id = 'asstPanel';
    panel.className = 'asst-panel';
    panel.hidden = true;
    panel.innerHTML =
      '<div class="asst-head"><div><b>' + escHtml(T('asst.title', 'AI সহকারী')) + '</b>' +
      '<span>' + escHtml(T(st[0], st[1])) + '</span></div>' +
      '<button type="button" class="asst-close" aria-label="' + escHtml(T('asst.close', 'বন্ধ করুন')) + '">✕</button></div>' +
      '<div class="asst-body" id="asstBody"></div>' +
      '<div class="asst-chips" id="asstChips"></div>' +
      '<div class="asst-form"><input id="asstInput" type="text" maxlength="500" autocomplete="off" placeholder="' +
      escHtml(T('asst.placeholder', 'প্রশ্ন লিখুন…')) + '">' +
      '<button type="button" id="asstSend">' + escHtml(T('asst.send', 'পাঠান')) + '</button></div>';
    document.body.appendChild(panel);

    var bodyEl = panel.querySelector('#asstBody');
    var inputEl = panel.querySelector('#asstInput');
    var chipsEl = panel.querySelector('#asstChips');
    addMsg(bodyEl, T(w[0], w[1]), 'a');

    (CHIPS[role] || CHIPS.student).forEach(function (key) {
      var c = document.createElement('button');
      c.type = 'button';
      c.className = 'asst-chip';
      c.textContent = T(key, CHIP_FB[key] || key);
      c.addEventListener('click', function () {
        panel.hidden = false;
        send(bodyEl, inputEl, c.textContent);
      });
      chipsEl.appendChild(c);
    });

    fab.addEventListener('click', function () {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) inputEl.focus();
    });
    panel.querySelector('.asst-close').addEventListener('click', function () {
      panel.hidden = true;
    });
    panel.querySelector('#asstSend').addEventListener('click', function () {
      send(bodyEl, inputEl, inputEl.value);
    });
    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); send(bodyEl, inputEl, inputEl.value); }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
