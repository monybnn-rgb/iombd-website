// বুক শপ — হার্ড কপির কার্ট ও অর্ডার মেমো।
// Books and prices are read from the page itself: every hard-copy button
// (data-kind="cod" with data-book / data-price) gets an "add to cart"
// button, so changing a price in the page changes the cart too. The cart
// keeps only { book id: quantity } in this browser (localStorage). When a
// memo is made it is also saved for the office (POST /api/book-orders), so
// the admin panel lists it; the form says so. If saving fails nothing
// breaks: the customer still sends the memo on WhatsApp.
// Steps: 1 books + district (all the money), 2 name and address, 3 memo.
// Adding a book never opens the panel, so people can pick several first.
(function () {
  'use strict';
  var WA = '8801647399303', OFFICE = '০১৬৪৭-৩৯৯৩০৩', ADVANCE = 200, MAX_QTY = 50;
  var KEY = 'iombd-shop-cart', PAY = 'https://sslw.xyz/ZmFmM2F';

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
  // India: own address fields; delivery and payment are told by the office.
  var IN_FIELDS = [['vill', 'গ্রাম / এলাকা', 'Village'], ['po', 'ডাকঘর', 'P.O.'], ['ps', 'থানা', 'P.S.'], ['pin', 'পিন কোড', 'PIN'], ['dist', 'জেলা', 'Dist'], ['state', 'রাজ্য', 'State'], ['land', 'ল্যান্ডমার্ক', 'Landmark']];
  // -> { grams, charge } or null when it cannot be worked out
  function delivery(list, district) {
    if (!district || !list.length || !list.every(function (l) { return WEIGHT[l.id] > 0; })) return null;
    var g = Math.round(list.reduce(function (t, l) { return t + WEIGHT[l.id] * l.qty; }, 0)), extra = Math.max(1, Math.ceil(g / 1000)) - 1;
    if (g > 20000) return null; // heavier than the rates checked
    var courier = (district === HOME ? FIRST_HOME : FIRST_AWAY) + PER_KG * (extra - Math.floor(extra / 7));
    return { grams: g, charge: Math.ceil(courier * (100 + EXTRA_PCT) / 500) * 5 + PACKING };
  }

  function bn(n) { return String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[d]; }); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }

  // ---- books on this page ----
  var books = {}, order = [];
  document.querySelectorAll('button[data-kind="cod"][data-price]').forEach(function (btn) {
    var card = btn.closest('.book-card'), price = Number(btn.getAttribute('data-price'));
    if (!card || !card.id || !(price > 0)) return;
    var img = card.querySelector('.book-img');
    books[card.id] = { name: btn.getAttribute('data-book'), price: price, img: img ? img.getAttribute('src') : '' };
    order.push(card.id);
    var add = document.createElement('button');
    add.type = 'button'; add.className = 'btn cart-add notranslate'; add.setAttribute('data-cart', card.id);
    var addedAt = 0;
    add.addEventListener('click', function () {
      if (!cart[card.id]) { cart[card.id] = 1; addedAt = Date.now(); changed(); bump(); }
      else if (Date.now() - addedAt > 800) openCart(); // not on a double tap
    });
    btn.insertAdjacentElement('afterend', add);
    btn.style.display = 'none'; // one way to order; without this script the old button stays
  });
  if (!order.length) return;
  document.querySelectorAll('.book-grid').forEach(function (grid) {
    var h = grid.previousElementSibling;
    while (h && !h.classList.contains('year-head')) h = h.previousElementSibling;
    var tag = h && h.querySelector('.tag'), year = tag ? tag.textContent.trim().normalize('NFC') : '';
    var key = Object.keys(SET_WEIGHT).filter(function (k) { return k.normalize('NFC') === year; })[0];
    var ids = order.filter(function (id) { return grid.contains(document.getElementById(id)); });
    if (!key) return;
    var sum = ids.reduce(function (t, id) { return t + books[id].price; }, 0);
    ids.forEach(function (id) { if (!WEIGHT[id]) WEIGHT[id] = SET_WEIGHT[key] * books[id].price / sum; });
  });

  // ---- state ----
  var cart = {}, memo = null, step = 1, lastFocus = null;
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    order.forEach(function (id) { var q = Math.floor(Number(saved && saved[id])); if (q > 0) cart[id] = Math.min(q, MAX_QTY); });
  } catch (e) { /* storage off: the cart lives until the page closes */ }

  function lines() {
    return order.filter(function (id) { return cart[id]; }).map(function (id) {
      return { id: id, name: books[id].name, img: books[id].img, price: books[id].price, qty: cart[id], sum: books[id].price * cart[id] };
    });
  }
  function totals(list) {
    return list.reduce(function (t, l) { return { qty: t.qty + l.qty, sum: t.sum + l.sum }; }, { qty: 0, sum: 0 });
  }
  function changed() {
    memo = null; step = 1;
    try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) { /* ignore */ }
    render();
  }

  // ---- markup ----
  var root = document.createElement('div');
  root.className = 'notranslate';
  root.innerHTML =
    '<button type="button" class="cart-bar" id="cartBar" hidden></button>' +
    '<div class="cart-back" id="cartBack" hidden><aside class="cart-panel" role="dialog" aria-modal="true" aria-labelledby="cartTitle">' +
    '<div class="cart-head"><h3 id="cartTitle">আপনার কার্ট</h3><button type="button" class="cart-x" id="cartClose" aria-label="বন্ধ করুন">×</button></div>' +
    '<div id="cartView"><div id="cartLines"></div>' +
    '<div id="cartStep1"><fieldset class="cart-country"><legend>কোন দেশে বই যাবে?</legend>' +
    '<label><input type="radio" name="cartCountry" value="BD" checked> বাংলাদেশ</label><label><input type="radio" name="cartCountry" value="IN"> ভারত (India)</label></fieldset>' +
    '<label id="distBox">কোন জেলায় বই যাবে?<select id="cartDist"><option value="">— জেলা বেছে নিন —</option>' + DISTRICTS.map(function (d) { return '<option>' + d + '</option>'; }).join('') + '</select></label>' +
    '<div id="cartDeliv" aria-live="polite"></div>' +
    '<p class="cart-err" id="distErr" role="alert"></p>' +
    '<div class="memo-act"><button type="button" class="btn btn-em" id="cartNext">পরের ধাপ: নাম ও ঠিকানা →</button>' +
    '<button type="button" class="btn btn-ghost" id="cartMore">← আরও বই বাছুন</button></div></div>' +
    '<form id="cartForm" novalidate hidden><div id="cartSum"></div><h4>কার কাছে পাঠাব?</h4>' +
    '<label>নাম<input id="cartName" autocomplete="name" maxlength="80"></label>' +
    '<label>মোবাইল নম্বর<input id="cartPhone" type="tel" autocomplete="tel" maxlength="20"></label>' +
    '<div id="inBox" hidden>' + IN_FIELDS.map(function (f) { return '<label>' + f[1] + ' <small>(' + f[2] + ')</small><input id="in_' + f[0] + '" maxlength="' + (f[0] === 'pin' ? 10 : 80) + '"' + (f[0] === 'pin' ? ' inputmode="numeric"' : '') + (f[0] === 'land' ? ' placeholder="কাছের পরিচিত জায়গা (না থাকলে খালি রাখুন)"' : '') + '></label>'; }).join('') + '</div>' +
    '<label id="addrBox">পূর্ণ ঠিকানা<textarea id="cartAddr" rows="3" autocomplete="street-address" maxlength="300" placeholder="গ্রাম/বাসা, ডাকঘর, থানা"></textarea></label>' +
    '<p class="cart-note">মেমো তৈরি করলে আপনার নাম, মোবাইল, ঠিকানা ও বইয়ের তালিকা অর্ডারের কাজে অফিসের কাছে সেভ থাকবে।</p>' +
    '<p class="cart-err" id="cartErr" role="alert"></p>' +
    '<div class="memo-act"><button type="submit" class="btn btn-em">মেমো তৈরি করুন</button>' +
    '<button type="button" class="btn btn-ghost" id="cartPrev">← বই ও দামে ফিরুন</button></div></form></div>' +
    '<div id="memoView" hidden></div></aside></div>';
  document.body.appendChild(root);

  function render() {
    var list = lines(), t = totals(list);
    document.querySelectorAll('[data-cart]').forEach(function (b) {
      var q = cart[b.getAttribute('data-cart')];
      b.classList.toggle('in', !!q);
      b.textContent = q ? '✓ কার্টে আছে (' + bn(q) + 'টি)' : '🛒 কার্টে যোগ করুন';
    });
    var bar = $('cartBar');
    bar.hidden = !t.qty;
    bar.innerHTML = '🛒 <span>' + bn(t.qty) + 'টি বই</span><b>৳' + bn(t.sum) + '</b><span>কার্ট দেখুন</span>';
    $('cartLines').innerHTML = !list.length
      ? '<p class="cart-empty">কার্ট এখনো খালি। যে বইয়ের হার্ড কপি চান, তার নিচে “কার্টে যোগ করুন” চাপুন।</p>'
      : list.map(function (l) {
        return '<div class="cart-line"><img src="' + esc(l.img) + '" alt=""><div class="cart-info"><b>' + esc(l.name) + '</b>' +
          '<span>৳' + bn(l.price) + ' × ' + bn(l.qty) + ' = <b>৳' + bn(l.sum) + '</b></span>' +
          '<div class="cart-qty"><button type="button" data-step="-1" data-id="' + l.id + '" aria-label="' + esc(l.name) + ' একটি কমান"' + (l.qty <= 1 ? ' disabled' : '') + '>−</button><i>' + bn(l.qty) + '</i>' +
          '<button type="button" data-step="1" data-id="' + l.id + '" aria-label="' + esc(l.name) + ' একটি বাড়ান"' + (l.qty >= MAX_QTY ? ' disabled' : '') + '>+</button>' +
          '<button type="button" class="cart-del" data-del="' + l.id + '" aria-label="' + esc(l.name) + ' বাদ দিন">বাদ দিন</button></div></div></div>';
      }).join('') + '<div class="cart-total"><span>মোট ' + bn(t.qty) + 'টি বই</span><b>৳' + bn(t.sum) + '</b></div>' +
        '<p class="cart-note">হার্ড কপির দাম, ডেলিভারি চার্জ ছাড়া।</p>';
    if (!list.length) step = 1;
    $('cartLines').hidden = step !== 1;
    $('cartStep1').hidden = !list.length || step !== 1;
    $('cartForm').hidden = step !== 2;
    renderDelivery();
    $('cartView').hidden = !!memo; $('memoView').hidden = !memo;
    $('cartTitle').textContent = memo ? 'আপনার অর্ডার মেমো' : step === 2 ? 'নাম ও ঠিকানা' : 'আপনার কার্ট';
    if (memo) renderMemo();
  }

  function india() { return root.querySelector('[name=cartCountry][value=IN]').checked; }
  function renderDelivery() {
    var ind = india(), dist = ind ? 'ভারত' : $('cartDist').value, list = lines(), d = ind ? null : delivery(list, dist);
    $('distBox').hidden = $('addrBox').hidden = ind; $('inBox').hidden = !ind;
    $('cartDeliv').innerHTML = ind ? '<p class="cart-note">ভারতে ডেলিভারি চার্জ ও টাকা পাঠানোর নিয়ম অফিস WhatsApp-এ জানাবে।</p>' : !dist ? '' : !d ? '<p class="cart-note">ডেলিভারি চার্জ অফিস থেকে জানানো হবে।</p>'
      : '<div class="cart-total"><span>ডেলিভারি ও প্যাকেজিং <small>(আনুমানিক ওজন ' + bn((d.grams / 1000).toFixed(1)) + ' কেজি)</small></span><b class="sm">৳' + bn(d.charge) + '</b></div>' +
        '<div class="cart-total"><span>সর্বমোট</span><b>৳' + bn(totals(list).sum + d.charge) + '</b></div>';
    $('cartSum').innerHTML = '<div class="cart-total"><span>' + bn(totals(list).qty) + 'টি বই · ' + (dist || '') + (d ? '<br><small>ডেলিভারি ও প্যাকেজিংসহ</small>' : '<br><small>ডেলিভারি চার্জ অফিস জানাবে</small>') + '</span><b>৳' + bn(totals(list).sum + (d ? d.charge : 0)) + '</b></div>';
  }

  // ---- memo ----
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    return [].map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  // Save the memo for the office; a weak connection gets two more tries.
  function saveMemo(m, tries) {
    var again = function () { if (tries > 1) setTimeout(function () { saveMemo(m, tries - 1); }, 4000); };
    fetch('/api/book-orders', {
      method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        id: m.id, memo_no: m.no, name: m.name, phone: m.phone, country: m.india ? 'IN' : 'BD', district: m.india ? '' : m.dist, place: m.place,
        items: m.lines.map(function (l) { return { name: l.name, qty: l.qty, price: l.price }; }),
        delivery: m.deliv ? m.deliv.charge : null, advance: m.india ? null : ADVANCE
      })
    }).then(function (r) { if (r.status >= 500) again(); }, again);
  }
  function makeMemo(name, phone, addr, dist, ind) { // ind: the India fields, or null
    var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); }, list = lines(), t = totals(list);
    return {
      id: newId(), no: 'BK-' + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()),
      date: bn(p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear()),
      name: name, phone: phone, dist: dist, india: !!ind, lines: list, qty: t.qty, sum: t.sum, deliv: ind ? null : delivery(list, dist),
      place: ind ? IN_FIELDS.filter(function (f) { return ind[f[0]]; }).map(function (f) { return f[1] + ': ' + ind[f[0]]; }).concat('দেশ: ভারত (India)')
        : ['ঠিকানা: ' + addr, 'জেলা: ' + dist]
    };
  }
  // With a known delivery charge: grand total and what is left after the
  // advance. Without it: what is left of the book price only.
  function payRows(m) {
    if (m.india) return [['বইয়ের মোট দাম', '৳' + bn(m.sum)], ['ডেলিভারি চার্জ', 'অফিস জানাবে'], ['টাকা পাঠানোর নিয়ম', 'অফিস জানাবে']];
    if (m.deliv) {
      var all = m.sum + m.deliv.charge, r = [['সর্বমোট', '৳' + bn(all)], ['বইয়ের দাম', '৳' + bn(m.sum)], ['ডেলিভারি ও প্যাকেজিং (' + m.dist + ')', '৳' + bn(m.deliv.charge)], ['Advance (অর্ডারের সময়)', '৳' + bn(ADVANCE)]];
      if (all > ADVANCE) r.push(['বই হাতে পেয়ে দেবেন', '৳' + bn(all - ADVANCE)]);
      return r;
    }
    var rows = [['বইয়ের মোট দাম', '৳' + bn(m.sum)], ['Advance (অর্ডারের সময়)', '৳' + bn(ADVANCE)]];
    if (m.sum > ADVANCE) rows.push(['বইয়ের দাম থেকে বাকি', '৳' + bn(m.sum - ADVANCE)]);
    rows.push(['ডেলিভারি চার্জ', 'অফিস জানাবে']);
    return rows;
  }
  function memoText(m) {
    return ['আসসালামু আলাইকুম, আমি নিচের বইগুলোর হার্ড কপি নিতে চাই।', '', '*বই অর্ডার মেমো — IOMBD*', 'মেমো নং: ' + m.no, 'তারিখ: ' + m.date, '',
      'নাম: ' + m.name, 'মোবাইল: ' + m.phone].concat(m.place, '')
      .concat(m.lines.map(function (l, i) { return bn(i + 1) + '. ' + l.name + ' — ' + bn(l.qty) + 'টি × ৳' + bn(l.price) + ' = ৳' + bn(l.sum); }))
      .concat(['', 'মোট বই: ' + bn(m.qty) + 'টি'], payRows(m).map(function (r) { return r[0] + ': ' + r[1]; })).join('\n');
  }
  function renderMemo() {
    var m = memo;
    $('memoView').innerHTML = '<div class="memo"><div class="memo-top"><img src="/assets/logo.png" alt=""><div><b>ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশ</b><span>বই অর্ডার মেমো · অফিস ' + OFFICE + '</span></div></div>' +
      '<p class="memo-meta"><span>মেমো নং: <b>' + m.no + '</b></span><span>তারিখ: ' + m.date + '</span></p>' +
      '<p class="memo-cust"><b>' + esc(m.name) + '</b> · ' + esc(m.phone) + '<br>' + m.place.map(esc).join('<br>') + '</p>' +
      '<table><thead><tr><th>বই</th><th>সংখ্যা</th><th>দাম</th></tr></thead><tbody>' +
      m.lines.map(function (l) { return '<tr><td>' + esc(l.name) + '</td><td>' + bn(l.qty) + ' × ৳' + bn(l.price) + '</td><td>৳' + bn(l.sum) + '</td></tr>'; }).join('') +
      '</tbody></table><div class="memo-pay">' + payRows(m).map(function (r) { return '<p><span>' + r[0] + '</span><b>' + r[1] + '</b></p>'; }).join('') + '</div></div>' +
      '<div class="memo-act"><a class="btn btn-em" target="_blank" rel="noopener" href="https://wa.me/' + WA + '?text=' + encodeURIComponent(memoText(m)) + '">WhatsApp-এ অফিসে পাঠান</a>' +
      '<button type="button" class="btn btn-gold" id="memoImg">মেমোর ছবি সেভ করুন</button>' +
      '<button type="button" class="btn btn-ghost" id="memoCopy">মেমোর লেখা কপি করুন</button></div>' +
      '<p class="cart-note" id="memoMsg" role="status"></p>' +
      '<p class="cart-note"><b>অর্ডার এখনো নিশ্চিত হয়নি।</b> মেমোটি WhatsApp-এ অফিসে পাঠান' + (m.india ? '। ভারতে ডেলিভারি চার্জ কত আর টাকা কীভাবে পাঠাবেন, অফিস জানিয়ে দেবে।' : ', তারপর <a href="' + PAY + '" target="_blank" rel="noopener">২০০ টাকা Advance দিন</a> এবং পেমেন্টের স্ক্রিনশট পাঠান। বাকি টাকা বই হাতে পেয়ে দেবেন।') + '</p>' +
      '<div class="memo-foot"><button type="button" id="memoBack">← কার্ট বদলান</button><button type="button" id="memoClear">কার্ট খালি করুন</button></div>';
    $('memoBack').onclick = function () { memo = null; go(1); };
    $('memoClear').onclick = function () { cart = {}; changed(); };
    $('memoCopy').onclick = function () { copy(memoText(m)); };
    $('memoImg').onclick = function () { saveImage(m); };
  }
  function say(t) { var e = $('memoMsg'); if (e) e.textContent = t; }
  function copy(text) {
    var ok = function () { say('মেমো কপি হয়েছে। এখন WhatsApp বা Messenger-এ পেস্ট করুন।'); };
    var old = function () {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      $('memoView').appendChild(ta); ta.select();
      var done = false; try { done = document.execCommand('copy'); } catch (e) { /* below */ }
      ta.remove(); if (done) ok(); else say('কপি করা যায়নি — মেমোর স্ক্রিনশট নিন।');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, old); else old();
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
  function saveImage(m) {
    var go = function (logo) {
      drawMemo(m, logo).toBlob(function (blob) {
        if (!blob) { say('ছবি তৈরি করা যায়নি — মেমোর স্ক্রিনশট নিন।'); return; }
        var a = document.createElement('a'), url = URL.createObjectURL(blob);
        a.href = url; a.download = 'IOMBD-memo-' + m.no + '.png'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
        say('মেমোর ছবি ডাউনলোড হচ্ছে। না হলে এই মেমোর স্ক্রিনশট নিন।');
      }, 'image/png');
    };
    var ready = document.fonts && document.fonts.load ? document.fonts.load('26px SolaimanLipi', 'বই').catch(function () {}) : Promise.resolve();
    ready.then(function () {
      var im = new Image(); im.onload = function () { go(im); }; im.onerror = function () { go(null); }; im.src = '/assets/logo.png';
    });
  }

  // ---- open / close / events ----
  function bump() { // the bar answers "added" without covering the books
    var b = $('cartBar'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  }
  function go(n) {
    step = n; render();
    document.querySelector('.cart-panel').scrollTop = 0; $('cartClose').focus();
  }
  function openCart() {
    if (!$('cartBack').hidden) return;
    if (!memo && step !== 1) { step = 1; render(); }
    lastFocus = document.activeElement; $('cartBack').hidden = false; document.body.style.overflow = 'hidden'; $('cartClose').focus();
  }
  function closeCart() {
    if ($('cartBack').hidden) return;
    $('cartBack').hidden = true; document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  $('cartBar').onclick = openCart;
  $('cartClose').onclick = closeCart;
  $('cartBack').addEventListener('click', function (e) { if (e.target === this) closeCart(); });
  document.addEventListener('keydown', function (e) {
    if ($('cartBack').hidden) return;
    if (e.key === 'Escape') closeCart();
    if (e.key === 'Tab') { // keep focus inside the panel
      var f = [].filter.call($('cartBack').querySelectorAll('button:not(:disabled),a[href],input,select,textarea'), function (x) { return x.offsetParent; });
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  $('cartLines').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var id = b.getAttribute('data-id'), del = b.getAttribute('data-del'), step = b.getAttribute('data-step');
    if (del) delete cart[del]; else if (id) cart[id] = Math.min(MAX_QTY, Math.max(1, cart[id] + Number(step))); else return;
    changed();
    var again = id && $('cartLines').querySelector('[data-id="' + id + '"][data-step="' + step + '"]:not(:disabled)');
    (again || $('cartClose')).focus();
  });
  $('cartDist').addEventListener('change', function () { $('distErr').textContent = ''; renderDelivery(); });
  root.querySelector('.cart-country').addEventListener('change', function () { $('distErr').textContent = $('cartErr').textContent = ''; renderDelivery(); });
  $('cartMore').onclick = closeCart;
  $('cartPrev').onclick = function () { go(1); };
  $('cartNext').onclick = function () {
    if (!india() && !$('cartDist').value) { $('distErr').textContent = 'আগে জেলা বেছে নিন।'; $('cartDist').focus(); return; }
    go(2);
  };
  $('cartForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('cartName').value.trim(), phone = $('cartPhone').value.trim(), addr = $('cartAddr').value.trim(), dist = $('cartDist').value, ind = null;
    var digits = phone.replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); }).replace(/\D/g, '');
    if (india()) { ind = {}; IN_FIELDS.forEach(function (f) { ind[f[0]] = $('in_' + f[0]).value.trim().replace(/\s+/g, ' '); }); }
    var miss = ind && IN_FIELDS.filter(function (f) { return f[0] !== 'land' && !ind[f[0]]; })[0];
    var pin = ind && ind.pin.replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); }).replace(/\s/g, '');
    var bad = !name ? ['cartName', 'আপনার নাম লিখুন।'] : digits.length < 10 || digits.length > 15 ? ['cartPhone', 'সঠিক মোবাইল নম্বর লিখুন।'] : miss ? ['in_' + miss[0], miss[1] + ' লিখুন।'] : ind && !/^[1-9]\d{5}$/.test(pin) ? ['in_pin', 'পিন কোড ৬ সংখ্যার হবে।'] : !ind && !addr ? ['cartAddr', 'বই পাঠানোর ঠিকানা লিখুন।'] : null;
    $('cartErr').textContent = bad ? bad[1] : '';
    if (bad) { $(bad[0]).focus(); return; }
    memo = makeMemo(name, phone, addr, dist, ind); saveMemo(memo, 3); render();
    document.querySelector('.cart-panel').scrollTop = 0; $('cartClose').focus();
  });
  render();
})();
