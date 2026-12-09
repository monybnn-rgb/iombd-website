// IOMBD Exam App — Google Translate switcher (the same as the main website).
// SUPERSEDED FOR THE EXAM APP (2026-12-05): no exam page loads this file
// anymore. On logged-in exam pages it did NOT work — clicking "Switch to
// English" either did nothing or navigated to the translate.goog proxy,
// which cannot carry the iombd.com login session, so the app bounced back
// to the Bengali login/student panel. The exam app now uses its own in-app
// Bengali/English toggle (exam/assets/i18n.js) instead. This file is KEPT
// (not deleted) because the PUBLIC website pages still use the Google
// Translate switcher, where it works fine.
// Bengali first (pageLanguage 'bn'); the user can switch to 8 other languages
// from the menu in the exam header. Loaded on every exam page (after exam.js);
// the header is rendered by exam.js, which calls window.initExamTranslate()
// after each render. If Google's script cannot load (offline), switching
// falls back to the translate.goog proxy URL, like the website.
(function () {
  'use strict';

  var LANGS = [
    { code: 'en', label: 'Switch to English', name: 'English / EN' },
    { code: 'bn', label: 'বাংলা', name: 'বাংলা / BD' },
    { code: 'ar', label: 'العربية', name: 'العربية' },
    { code: 'hi', label: 'हिन्दी', name: 'हिन्दी' },
    { code: 'ur', label: 'اردو', name: 'اردو' },
    { code: 'as', label: 'অসমীয়া', name: 'অসমীয়া' },
    { code: 'sw', label: 'Kiswahili', name: 'Kiswahili' },
    { code: 'id', label: 'Bahasa Indonesia', name: 'Bahasa Indonesia' },
    { code: 'tr', label: 'Türkçe', name: 'Türkçe' },
  ];
  function byCode(c) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].code === c) return LANGS[i];
    return LANGS[1];
  }
  function currentLang() {
    var m = document.cookie.match(/(?:^|; )googtrans=\/bn\/([a-z]{2})/);
    if (m) return m[1];
    if (location.hostname.indexOf('.translate.goog') > -1) {
      var q = new URLSearchParams(location.search);
      if (q.get('_x_tr_tl')) return q.get('_x_tr_tl');
    }
    return 'bn';
  }
  function originalParts() {
    var h = location.hostname, p = location.pathname, s = location.search;
    if (h.slice(-14) === '.translate.goog') {
      h = h.slice(0, -14).split('--').join('~DH~').split('-').join('.').split('~DH~').join('-');
      var sp = new URLSearchParams(s);
      ['_x_tr_sl', '_x_tr_tl', '_x_tr_hl', '_x_tr_pto'].forEach(function (k) { sp.delete(k); });
      s = sp.toString() ? ('?' + sp.toString()) : '';
    }
    return { host: h, path: p, search: s };
  }
  function proxyUrl(code) {
    var o = originalParts();
    var host = o.host.replace(/-/g, '--').split('.').join('-') + '.translate.goog';
    return 'https://' + host + o.path + o.search + (o.search ? '&' : '?') + '_x_tr_sl=bn&_x_tr_tl=' + code + '&_x_tr_hl=' + code;
  }
  // Same as the website, except the protocol is kept (the website is always
  // https, but the exam app also runs on plain http in local testing) and the
  // port is kept too — originalParts() returns only the hostname, so going
  // back to Bengali from localhost:8788 used to land on port 80 (dead).
  function originalUrl() {
    var o = originalParts();
    var host = (location.hostname.indexOf('.translate.goog') > -1) ? o.host : location.host;
    return location.protocol + '//' + host + o.path + o.search;
  }
  function setLang(code) {
    if (code === 'bn') {
      document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/;';
      document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=' + location.hostname + ';';
      location.href = originalUrl();
      return;
    }
    // The Google script loads async — give it a moment so the switch stays
    // same-origin (cookie + reload) instead of jumping to the translate.goog
    // proxy. Only fall back to the proxy if it really never loads (offline).
    var waited = 0;
    var trySet = function () {
      if (window.google && google.translate) {
        var v = '/bn/' + code;
        document.cookie = 'googtrans=' + v + '; path=/;';
        document.cookie = 'googtrans=' + v + '; path=/; domain=' + location.hostname + ';';
        location.reload();
      } else if (waited < 5000) {
        waited += 250;
        setTimeout(trySet, 250);
      } else {
        location.href = proxyUrl(code);
      }
    };
    loadTranslateScript();
    trySet();
  }

  // The Google Translate widget itself (hidden element + element.js).
  // Loads once; the element is clipped to 1px by /assets/style.css, and
  // autoDisplay:false keeps the top banner away.
  var scriptLoaded = false;
  function loadTranslateScript() {
    if (scriptLoaded) return;
    scriptLoaded = true;
    if (!document.getElementById('google_translate_element')) {
      var d = document.createElement('div');
      d.id = 'google_translate_element';
      d.setAttribute('aria-hidden', 'true');
      document.body.appendChild(d);
    }
    var s = document.createElement('script');
    s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    s.async = true;
    document.head.appendChild(s);
  }
  window.googleTranslateElementInit = function () {
    try { new google.translate.TranslateElement({ pageLanguage: 'bn', includedLanguages: 'en,bn,ar,hi,ur,as,sw,id,tr', autoDisplay: false }, 'google_translate_element'); } catch (e) { /* ignore */ }
  };

  // Outside-click / Escape close (looks the menu up live, so it keeps
  // working after the header is re-rendered).
  var docWired = false;
  function wireDoc() {
    if (docWired) return;
    docWired = true;
    document.addEventListener('click', function (e) {
      var w = document.getElementById('langSwitch');
      var m = document.getElementById('langMenu');
      var b = document.getElementById('langBtn');
      if (w && m && b && !w.contains(e.target)) { m.classList.remove('open'); b.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var m = document.getElementById('langMenu');
      var b = document.getElementById('langBtn');
      if (m) m.classList.remove('open');
      if (b) b.setAttribute('aria-expanded', 'false');
    });
  }

  // Wire the header language menu. Called by exam.js renderHeader() after
  // each render; idempotent per button (the header is re-rendered, so the
  // button is a fresh element each time — the wired flag only stops a
  // double wire when init runs twice on the same header).
  window.initExamTranslate = function () {
    var btn = document.getElementById('langBtn');
    var menu = document.getElementById('langMenu');
    var wrap = document.getElementById('langSwitch');
    var label = document.getElementById('langLabel');
    if (!btn || !menu || !wrap) return;
    var cur = currentLang();
    if (label) label.textContent = byCode(cur).name;
    if (!btn.dataset.examTranslateWired) {
      btn.dataset.examTranslateWired = '1';
      ['en', 'bn', 'ar', 'hi', 'ur', 'as', 'sw', 'id', 'tr'].forEach(function (code) {
        if (code === cur) return;
        var L = byCode(code);
        var a = document.createElement('a');
        a.href = code === 'bn' ? originalUrl() : proxyUrl(code);
        a.setAttribute('role', 'menuitem');
        a.textContent = (code === 'en' && cur === 'bn') ? 'Switch to English' : (code === 'bn' ? 'বাংলায় ফিরে যান (Switch to Bengali)' : L.label);
        a.addEventListener('click', function (e) { e.preventDefault(); setLang(code); });
        menu.appendChild(a);
      });
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var open = menu.classList.toggle('open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      wireDoc();
    }
    loadTranslateScript();
  };

  // Fallback: if the header is already in the DOM, wire it now.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { window.initExamTranslate(); });
  } else {
    window.initExamTranslate();
  }
})();
