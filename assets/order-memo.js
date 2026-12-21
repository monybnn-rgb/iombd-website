// The book order memo, drawn the same way for the customer (book shop) and
// for the office (campus admin, "বই অর্ডার" tab).
// m = { no, date, name, phone, place: [lines], lines: [{ name, qty, price, sum }],
//       sum, deliv: { charge } | null, dist, india, advance }
(function () {
  'use strict';
  var OFFICE = '০১৬৪৭-৩৯৯৩০৩';
  function bn(n) { return String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[d]; }); }

  // With a known delivery charge: grand total and what is left after the
  // advance. Without it: what is left of the book price only.
  function payRows(m) {
    if (m.india) return [['বইয়ের মোট দাম', '৳' + bn(m.sum)], ['ডেলিভারি চার্জ', 'অফিস জানাবে'], ['টাকা পাঠানোর নিয়ম', 'অফিস জানাবে']];
    if (m.deliv) {
      var all = m.sum + m.deliv.charge, r = [['সর্বমোট', '৳' + bn(all)], ['বইয়ের দাম', '৳' + bn(m.sum)], ['ডেলিভারি ও প্যাকেজিং (' + m.dist + ')', '৳' + bn(m.deliv.charge)], ['Advance (অর্ডারের সময়)', '৳' + bn(m.advance)]];
      if (all > m.advance) r.push(['বই হাতে পেয়ে দেবেন', '৳' + bn(all - m.advance)]);
      return r;
    }
    var rows = [['বইয়ের মোট দাম', '৳' + bn(m.sum)], ['Advance (অর্ডারের সময়)', '৳' + bn(m.advance)]];
    if (m.sum > m.advance) rows.push(['বইয়ের দাম থেকে বাকি', '৳' + bn(m.sum - m.advance)]);
    rows.push(['ডেলিভারি চার্জ', 'অফিস জানাবে']);
    return rows;
  }
  // The memo as a PNG (drawn on a canvas, 900px wide, as tall as needed).
  function wrapText(c, text, width) {
    var out = [];
    String(text).split('\n').forEach(function (para) {
      var cur = '';
      para.split(/\s+/).forEach(function (w) {
        while (c.measureText(w).width > width) { // one very long word
          var n = w.length; while (n > 1 && c.measureText(w.slice(0, n)).width > width) n--;
          if (cur) { out.push(cur); cur = ''; }
          out.push(w.slice(0, n)); w = w.slice(n);
        }
        var next = cur ? cur + ' ' + w : w;
        if (c.measureText(next).width > width) { out.push(cur); cur = w; } else cur = next;
      });
      out.push(cur);
    });
    return out;
  }
  function drawMemo(m, logo) {
    var W = 900, P = 48, cv = document.createElement('canvas'), c = cv.getContext('2d');
    var F = function (s, b) { c.font = (b ? 'bold ' : '') + s + 'px SolaimanLipi, "Hind Siliguri", sans-serif'; };
    function paint(dry) {
      var y = 0, T = function (t, x, yy, col, al) { if (dry) return; c.fillStyle = col || '#1d2b25'; c.textAlign = al || 'left'; c.fillText(t, x, yy); };
      var rule = function (col) { if (!dry) { c.fillStyle = col || '#d9d2bd'; c.fillRect(P, y, W - 2 * P, 2); } };
      if (!dry) { c.fillStyle = '#fff'; c.fillRect(0, 0, W, cv.height); c.fillStyle = '#0b3d2e'; c.fillRect(0, 0, W, 130); if (logo) { c.fillStyle = '#fff'; c.fillRect(P, 21, 88, 88); var k = Math.min(80 / logo.naturalWidth, 80 / logo.naturalHeight), lw = logo.naturalWidth * k, lh = logo.naturalHeight * k; c.drawImage(logo, P + 44 - lw / 2, 65 - lh / 2, lw, lh); } }
      F(34, 1); T('ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশ', P + 108, 62, '#fff');
      F(24); T('বই অর্ডার মেমো · অফিস ' + OFFICE, P + 108, 100, '#f0dfa8');
      y = 180; F(24); T('মেমো নং: ' + m.no, P, y); T('তারিখ: ' + m.date, W - P, y, null, 'right');
      y += 48; F(28, 1); wrapText(c, m.name + ' · ' + m.phone, W - 2 * P).forEach(function (l) { T(l, P, y); y += 38; });
      F(24); wrapText(c, m.place.join('\n'), W - 2 * P).forEach(function (l) { T(l, P, y, '#44544c'); y += 34; });
      rule('#0b3d2e'); y += 42;
      m.lines.forEach(function (l) {
        F(26); T(bn(l.qty) + ' × ৳' + bn(l.price), W - P - 150, y, '#44544c', 'right');
        F(26, 1); T('৳' + bn(l.sum), W - P, y, null, 'right');
        F(26); wrapText(c, l.name, W - 2 * P - 330).forEach(function (n) { T(n, P, y); y += 36; });
        y -= 14; rule(); y += 40;
      });
      y += 6;
      payRows(m).forEach(function (r, i) { F(i ? 25 : 32, !i); T(r[0], P, y, i ? '#44544c' : '#0b3d2e'); F(i ? 25 : 32, 1); T(r[1], W - P, y, i ? null : '#0b3d2e', 'right'); y += i ? 38 : 46; });
      return y + 14;
    }
    cv.width = W; cv.height = 10; var h = paint(true); cv.height = h; paint(false);
    return cv;
  }
  // -> Promise of a PNG blob; rejects when the picture cannot be made
  function toPng(m) {
    var ready = document.fonts && document.fonts.load ? document.fonts.load('26px SolaimanLipi', 'বই').catch(function () {}) : Promise.resolve();
    return ready.then(function () {
      return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = '/assets/logo.png'; });
    }).then(function (logo) {
      return new Promise(function (ok, no) { drawMemo(m, logo).toBlob(function (b) { if (b) ok(b); else no(new Error('no image')); }, 'image/png'); });
    });
  }
  function download(blob, no) {
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = 'IOMBD-memo-' + no + '.png'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }
  window.OrderMemo = { payRows: payRows, toPng: toPng, download: download };
})();
