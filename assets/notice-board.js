// Public notice board: shows the notices the office marked "ওয়েবসাইটেও দেখান"
// in the campus admin panel, above the notices written into the page.
// On the home page it shows only the newest one, above the hero photo.
// If they cannot be loaded, the page simply stays as it is.
(function () {
  'use strict';
  var get = function (url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r;
    });
  };

  var home = document.querySelector('#homeNotice .hn-item');
  if (home) {
    var show = function (title, iso, urgent) {
      if (iso) {
        var part = function (o) {
          o.timeZone = 'Asia/Dhaka';
          return new Date(iso).toLocaleDateString('bn-BD', o);
        };
        var date = document.createElement('span');
        date.className = 'hn-date';
        [['b', { day: 'numeric' }], ['small', { month: 'long' }], ['small', { year: 'numeric' }]].forEach(function (x) {
          var el = document.createElement(x[0]);
          el.textContent = part(x[1]);
          date.appendChild(el);
        });
        home.appendChild(date);
      }
      var t = document.createElement('span');
      t.className = 'hn-title';
      if (urgent) {
        var tag = document.createElement('span');
        tag.className = 'hn-tag';
        tag.textContent = 'জরুরি';
        t.appendChild(tag);
      }
      t.appendChild(document.createTextNode(title));
      home.appendChild(t);
      home.hidden = false;
    };
    // No notice from the campus yet (or it failed): use the first one
    // written into the notice board page, which has no date of its own.
    var fromPage = function () {
      return get('/notice-board/').then(function (r) { return r.text(); }).then(function (html) {
        var h = new DOMParser().parseFromString(html, 'text/html').querySelector('main .notice h2');
        if (h) show(h.textContent);
      });
    };
    get('/api/website-notices?latest=1').then(function (r) { return r.json(); }).then(function (d) {
      var n = (d.notices || [])[0];
      if (!n) return fromPage();
      show(n.title, n.created_at, n.urgent);
    }).catch(function () { if (home.hidden) return fromPage(); }).catch(function () {});
    return;
  }

  var first = document.querySelector('main .notice');
  if (!first) return;

  // Plain text only; https links in it become clickable.
  function fill(p, text) {
    text.split(/(https?:\/\/[^\s<>"']+)/).forEach(function (part, i) {
      if (i % 2 === 0) { p.appendChild(document.createTextNode(part)); return; }
      var url = part.replace(/[.,;:!?)।]+$/, '');
      var a = document.createElement('a');
      a.href = url; a.textContent = url; a.target = '_blank'; a.rel = 'noopener';
      p.appendChild(a);
      p.appendChild(document.createTextNode(part.slice(url.length)));
    });
  }

  get('/api/website-notices').then(function (r) { return r.json(); }).then(function (d) {
    (d.notices || []).forEach(function (n) {
      var box = document.createElement('div');
      box.className = 'notice';
      if (n.urgent) box.style.borderLeftColor = '#b3261e';
      var h = document.createElement('h2');
      h.textContent = n.title;
      if (n.urgent) {
        var tag = document.createElement('span');
        tag.textContent = 'জরুরি';
        tag.style.cssText = 'display:inline-block;margin-left:8px;padding:2px 9px;border-radius:6px;background:#b3261e;color:#fff;font-size:.85rem;font-weight:700;vertical-align:middle';
        h.appendChild(tag);
      }
      var p = document.createElement('p');
      p.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere';
      fill(p, n.body);
      var when = document.createElement('p');
      when.style.cssText = 'margin-bottom:0;font-size:.9rem;opacity:.75';
      when.textContent = new Date(n.created_at).toLocaleDateString('bn-BD', {
        timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric',
      });
      box.append(h, p, when);
      first.parentNode.insertBefore(box, first);
    });
  }).catch(function () {});
})();
