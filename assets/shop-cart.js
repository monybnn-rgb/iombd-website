// বুক শপ — হার্ড কপির কার্ট ও অর্ডার মেমো।
// Books and prices are read from the page itself: every hard-copy button
// (data-kind="cod" with data-book / data-price) gets an "add to cart"
// button, so changing a price in the page changes the cart too. The cart
// keeps only { book id: quantity } in this browser (localStorage). Name,
// mobile and address are never stored or sent by this script — they go
// only into the memo the customer copies, saves or opens in WhatsApp.
(function () {
  'use strict';
  var WA = '8801647399303', OFFICE = '০১৬৪৭-৩৯৯৩০৩', ADVANCE = 200, MAX_QTY = 50;
  var KEY = 'iombd-shop-cart', PAY = 'https://sslw.xyz/ZmFmM2F';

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
    add.addEventListener('click', function () {
      if (!cart[card.id]) { cart[card.id] = 1; changed(); }
      openCart();
    });
    btn.insertAdjacentElement('afterend', add);
  });
  if (!order.length) return;

  // ---- state ----
  var cart = {}, memo = null, lastFocus = null;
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
    memo = null;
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
    '<form id="cartForm" novalidate><h4>কার কাছে পাঠাব?</h4>' +
    '<label>নাম<input id="cartName" autocomplete="name" maxlength="80"></label>' +
    '<label>মোবাইল নম্বর<input id="cartPhone" type="tel" autocomplete="tel" maxlength="20"></label>' +
    '<label>পূর্ণ ঠিকানা<textarea id="cartAddr" rows="3" autocomplete="street-address" maxlength="300" placeholder="গ্রাম/বাসা, ডাকঘর, থানা, জেলা"></textarea></label>' +
    '<p class="cart-err" id="cartErr" role="alert"></p>' +
    '<button type="submit" class="btn btn-em">মেমো তৈরি করুন</button></form></div>' +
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
        '<p class="cart-note">হার্ড কপির দাম। ডেলিভারি চার্জ আলাদা — অফিস থেকে জানানো হবে।</p>';
    $('cartForm').hidden = !list.length;
    $('cartView').hidden = !!memo; $('memoView').hidden = !memo;
    $('cartTitle').textContent = memo ? 'আপনার অর্ডার মেমো' : 'আপনার কার্ট';
    if (memo) renderMemo();
  }

  // ---- memo ----
  function makeMemo(name, phone, addr) {
    var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); }, list = lines(), t = totals(list);
    return {
      no: 'BK-' + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()),
      date: bn(p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear()),
      name: name, phone: phone, addr: addr, lines: list, qty: t.qty, sum: t.sum
    };
  }
  // Advance and what is left of the book price (delivery charge not included).
  function payRows(m) {
    var rows = [['বইয়ের মোট দাম', '৳' + bn(m.sum)], ['Advance (অর্ডারের সময়)', '৳' + bn(ADVANCE)]];
    if (m.sum > ADVANCE) rows.push(['বইয়ের দাম থেকে বাকি', '৳' + bn(m.sum - ADVANCE)]);
    rows.push(['ডেলিভারি চার্জ', 'অফিস জানাবে']);
    return rows;
  }
  function memoText(m) {
    return ['আসসালামু আলাইকুম, আমি নিচের বইগুলোর হার্ড কপি নিতে চাই।', '', '*বই অর্ডার মেমো — IOMBD*', 'মেমো নং: ' + m.no, 'তারিখ: ' + m.date, '',
      'নাম: ' + m.name, 'মোবাইল: ' + m.phone, 'ঠিকানা: ' + m.addr, '']
      .concat(m.lines.map(function (l, i) { return bn(i + 1) + '. ' + l.name + ' — ' + bn(l.qty) + 'টি × ৳' + bn(l.price) + ' = ৳' + bn(l.sum); }))
      .concat(['', 'মোট বই: ' + bn(m.qty) + 'টি'], payRows(m).map(function (r) { return r[0] + ': ' + r[1]; })).join('\n');
  }
  function renderMemo() {
    var m = memo;
    $('memoView').innerHTML = '<div class="memo"><div class="memo-top"><img src="/assets/logo.png" alt=""><div><b>ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশ</b><span>বই অর্ডার মেমো · অফিস ' + OFFICE + '</span></div></div>' +
      '<p class="memo-meta"><span>মেমো নং: <b>' + m.no + '</b></span><span>তারিখ: ' + m.date + '</span></p>' +
      '<p class="memo-cust"><b>' + esc(m.name) + '</b> · ' + esc(m.phone) + '<br>' + esc(m.addr) + '</p>' +
      '<table><thead><tr><th>বই</th><th>সংখ্যা</th><th>দাম</th></tr></thead><tbody>' +
      m.lines.map(function (l) { return '<tr><td>' + esc(l.name) + '</td><td>' + bn(l.qty) + ' × ৳' + bn(l.price) + '</td><td>৳' + bn(l.sum) + '</td></tr>'; }).join('') +
      '</tbody></table><div class="memo-pay">' + payRows(m).map(function (r) { return '<p><span>' + r[0] + '</span><b>' + r[1] + '</b></p>'; }).join('') + '</div></div>' +
      '<div class="memo-act"><a class="btn btn-em" target="_blank" rel="noopener" href="https://wa.me/' + WA + '?text=' + encodeURIComponent(memoText(m)) + '">WhatsApp-এ অফিসে পাঠান</a>' +
      '<button type="button" class="btn btn-gold" id="memoImg">মেমোর ছবি সেভ করুন</button>' +
      '<button type="button" class="btn btn-ghost" id="memoCopy">মেমোর লেখা কপি করুন</button></div>' +
      '<p class="cart-note" id="memoMsg" role="status"></p>' +
      '<p class="cart-note"><b>অর্ডার এখনো অফিসে যায়নি।</b> মেমোটি WhatsApp-এ অফিসে পাঠান, তারপর <a href="' + PAY + '" target="_blank" rel="noopener">২০০ টাকা Advance দিন</a> এবং পেমেন্টের স্ক্রিনশট পাঠান। বাকি টাকা বই হাতে পেয়ে দেবেন।</p>' +
      '<div class="memo-foot"><button type="button" id="memoBack">← কার্ট বদলান</button><button type="button" id="memoClear">কার্ট খালি করুন</button></div>';
    $('memoBack').onclick = function () { memo = null; render(); };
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
      F(24); wrapText(c, m.addr, W - 2 * P).forEach(function (l) { T(l, P, y, '#44544c'); y += 34; });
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
  function openCart() {
    if (!$('cartBack').hidden) return;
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
      var f = [].filter.call($('cartBack').querySelectorAll('button:not(:disabled),a[href],input,textarea'), function (x) { return x.offsetParent; });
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
  $('cartForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('cartName').value.trim(), phone = $('cartPhone').value.trim(), addr = $('cartAddr').value.trim();
    var digits = phone.replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); }).replace(/\D/g, '');
    var bad = !name ? ['cartName', 'আপনার নাম লিখুন।'] : digits.length < 10 || digits.length > 15 ? ['cartPhone', 'সঠিক মোবাইল নম্বর লিখুন।'] : !addr ? ['cartAddr', 'বই পাঠানোর ঠিকানা লিখুন।'] : null;
    $('cartErr').textContent = bad ? bad[1] : '';
    if (bad) { $(bad[0]).focus(); return; }
    memo = makeMemo(name, phone, addr); render();
    document.querySelector('.cart-panel').scrollTop = 0; $('cartClose').focus();
  });
  render();
})();
