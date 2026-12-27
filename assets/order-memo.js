// The book order memo, drawn the same way for the customer (book shop) and
// for the office (campus admin, "বই অর্ডার" tab).
// m = { no, date, name, phone, place: [lines], lines: [{ name, qty, price, sum }],
//       sum, deliv: { charge } | null, dist, india, advance }
(function () {
  'use strict';
  var OFFICE = '০১৬৪৭-৩৯৯৩০৩';
  function bn(n) { return String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[d]; }); }

  // ---- delivery charge (Steadfast, home delivery, parcel type "Book") ----
  // Read from steadfast.com.bd/pricing on 2026-12-19 for pickup from
  // Chapainawabganj: first kg 55 inside the district, 95 to every other
  // district; each further started kg adds 20, every 7th extra kg free.
  // EXTRA_PCT plus PACKING taka per parcel is added for packaging, VAT and COD fee,
  // and the result is rounded up to the next 5 taka. Customers see it as
  // "ডেলিভারি ও প্যাকেজিং".
  // SET_WEIGHT: grams of ALL hard-copy books of a year together (the
  // office's estimate, 2026-12-19). A single book's share is estimated from
  // its price within the set, so a full set always gives the exact total.
  // WEIGHT: book id -> grams; a weight written here wins over the estimate.
  // While any book in the cart has no weight, the charge is not guessed:
  // the memo says the office will tell.
  var SET_WEIGHT = { 'প্রথম বর্ষ': 1400, 'দ্বিতীয় বর্ষ': 2700, 'তৃতীয় বর্ষ': 5800 };
  var WEIGHT = {};
  var HOME = 'চাঁপাইনবাবগঞ্জ', FIRST_HOME = 55, FIRST_AWAY = 95, PER_KG = 20, EXTRA_PCT = 10, PACKING = 30;
  var DISTRICTS = ('কক্সবাজার কিশোরগঞ্জ কুড়িগ্রাম কুমিল্লা কুষ্টিয়া খাগড়াছড়ি খুলনা গাইবান্ধা গাজীপুর গোপালগঞ্জ চট্টগ্রাম চাঁদপুর চাঁপাইনবাবগঞ্জ চুয়াডাঙ্গা জয়পুরহাট জামালপুর ঝালকাঠি ঝিনাইদহ টাঙ্গাইল ঠাকুরগাঁও ঢাকা দিনাজপুর নওগাঁ নড়াইল নরসিংদী নাটোর নারায়ণগঞ্জ নীলফামারী নেত্রকোণা নোয়াখালী পঞ্চগড় পটুয়াখালী পাবনা পিরোজপুর ফরিদপুর ফেনী বগুড়া বরগুনা বরিশাল বাগেরহাট বান্দরবান ব্রাহ্মণবাড়িয়া ভোলা ময়মনসিংহ মাগুরা মাদারীপুর মানিকগঞ্জ মুন্সিগঞ্জ মেহেরপুর মৌলভীবাজার যশোর রংপুর রাঙ্গামাটি রাজবাড়ী রাজশাহী লক্ষ্মীপুর লালমনিরহাট শরীয়তপুর শেরপুর সাতক্ষীরা সিরাজগঞ্জ সিলেট সুনামগঞ্জ হবিগঞ্জ').split(' ');
  // -> { grams, charge } or null when it cannot be worked out
  function delivery(list, district) { // list: [{ grams, qty }]
    if (!district || !list.length || !list.every(function (l) { return l.grams > 0; })) return null;
    var g = Math.round(list.reduce(function (t, l) { return t + l.grams * l.qty; }, 0)), extra = Math.max(1, Math.ceil(g / 1000)) - 1;
    if (g > 20000) return null; // heavier than the rates checked
    var courier = (district === HOME ? FIRST_HOME : FIRST_AWAY) + PER_KG * (extra - Math.floor(extra / 7));
    return { grams: g, charge: Math.ceil(courier * (100 + EXTRA_PCT) / 500) * 5 + PACKING };
  }

  // Every hard-copy book on the book shop page (this page, or the page
  // fetched and parsed): [{ id, name, price, year, grams }], grams 0 = unknown.
  function readBooks(doc) {
    var out = [];
    doc.querySelectorAll('.book-grid').forEach(function (grid) {
      var h = grid.previousElementSibling;
      while (h && !h.classList.contains('year-head')) h = h.previousElementSibling;
      var tag = h && h.querySelector('.tag'), year = tag ? tag.textContent.trim() : '', here = [];
      grid.querySelectorAll('button[data-kind="cod"][data-price]').forEach(function (btn) {
        var card = btn.closest('.book-card'), price = Number(btn.getAttribute('data-price'));
        if (card && card.id && price > 0) here.push({ id: card.id, name: btn.getAttribute('data-book'), price: price, year: year });
      });
      var key = Object.keys(SET_WEIGHT).filter(function (k) { return k.normalize('NFC') === year.normalize('NFC'); })[0];
      var sum = here.reduce(function (t, b) { return t + b.price; }, 0);
      here.forEach(function (b) { b.grams = WEIGHT[b.id] || (key ? SET_WEIGHT[key] * b.price / sum : 0); out.push(b); });
    });
    return out;
  }

  // With a known delivery charge: grand total and what is left after the
  // advance. Without it: what is left of the book price only.
  function payRows(m) {
    if (m.india && !m.deliv) return [['বইয়ের মোট দাম', '৳' + bn(m.sum)], ['ডেলিভারি চার্জ', 'অফিস জানাবে'], ['টাকা পাঠানোর নিয়ম', 'অফিস জানাবে']];
    if (m.deliv) {
      var all = m.sum + m.deliv.charge, r = [['সর্বমোট', '৳' + bn(all)], ['বইয়ের দাম', '৳' + bn(m.sum)], ['ডেলিভারি ও প্যাকেজিং (' + (m.india ? 'ভারত' : m.dist) + ')', '৳' + bn(m.deliv.charge)]];
      if (m.advance) r.push(['Advance (অর্ডারের সময়)', '৳' + bn(m.advance)]);
      if (all > m.advance) r.push([m.india ? 'বাকি' : 'বই হাতে পেয়ে দেবেন', '৳' + bn(all - m.advance)]);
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
  window.OrderMemo = { DISTRICTS: DISTRICTS, delivery: delivery, readBooks: readBooks, payRows: payRows, toPng: toPng, download: download };
})();
