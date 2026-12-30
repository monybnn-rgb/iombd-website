// Student and teacher panels: what the left menu needs on top of
// admin-menu.js (which opens and closes the menus), and the small building
// blocks of the first page, সারসংক্ষেপ. Load order: exam.js, i18n.js,
// admin-menu.js, this file, then student.js / teacher.js.
//
// Every page is <section id="pv-NAME">, every menu button has data-tab="NAME".
// data-mode on a main menu says who gets it: "alim", "quran" or both.
(function () {
  'use strict';
  const nav = document.getElementById('tabs');
  const en = () => window.examLang() === 'en';
  const esc = (s) => window.esc(s);
  let user = null, now = 'home', show = null;

  const button = (v) => nav.querySelector(`[data-tab="${v}"]`);
  function title() {
    const b = button(now), name = b.querySelector('.adm-name').textContent;
    document.getElementById('panelCrumb').hidden = b.classList.contains('adm-top');
    document.getElementById('pageTitle').textContent = now === 'home' ? `${window.t('panel.hello')}, ${user.name}` : name;
    document.title = `${name} | ${window.t('admin.menuBrand')}`;
  }

  // ---------- pages ----------
  const panel = window.panel = {
    has: (v) => !!button(v),
    // Show page v, whose content is in section #pv-<section>.
    open(v, section) {
      now = v;
      document.querySelectorAll('.exam-main > section').forEach((s) => { s.hidden = s.id !== 'pv-' + section; });
      window.admMenuSync(v);
      title();
      // Remembered in the address, so refresh and "back" from a script or a
      // result return to the same page.
      try { history.replaceState(null, '', v === 'home' ? location.pathname + location.search : '#' + v); } catch { /* ignore */ }
    },
    // Called once, when we know what this person has: leave out the menus
    // that are not theirs, then open the first page.
    async start(mode, view, without) {
      nav.querySelectorAll('.adm-group').forEach((g) => { if (!g.dataset.mode.split(' ').includes(mode)) g.remove(); });
      (without || []).forEach((v) => { if (button(v)) button(v).remove(); });
      user = await window.me();
      document.getElementById('admWho').textContent = `${user.name} (${user.id})`;
      if (user.viewed_by) document.getElementById('admLogout').remove(); // the office is only looking
      show = view;
      nav.classList.add('ready');
      const v = location.hash.slice(1);
      show(/^\w+$/.test(v) && panel.has(v) ? v : 'home');
    },

    // ---------- first page ----------
    num: (n) => Number(n || 0).toLocaleString(en() ? 'en-US' : 'bn-BD'),
    taka: (n) => panel.num(n) + '৳',
    count: (n) => panel.num(n) + (en() ? '' : 'টি'),
    people: (n) => panel.num(n) + (en() ? '' : ' জন'),
    date: (iso) => new Date(iso).toLocaleDateString(en() ? 'en-GB' : 'bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long' }),
    // "৪ জানুয়ারি, সকাল ১০:০০": the browser's own Bengali format says "AM/PM".
    dateTime(iso) {
      const [h, m] = new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' }).split(':');
      const n = +h, clock = `${n % 12 || 12}:${m}`;
      if (en()) return `${panel.date(iso)}, ${clock} ${n < 12 ? 'AM' : 'PM'}`;
      const part = n < 4 ? 'রাত' : n < 6 ? 'ভোর' : n < 12 ? 'সকাল' : n < 15 ? 'দুপুর' : n < 18 ? 'বিকাল' : n < 20 ? 'সন্ধ্যা' : 'রাত';
      return `${panel.date(iso)}, ${part} ${window.bn(clock)}`;
    },
    month: (m) => new Date(m + '-01T00:00:00Z').toLocaleDateString(en() ? 'en-GB' : 'bn-BD', { timeZone: 'UTC', month: 'long' }),
    // Day of the week in Dhaka as the routine counts it: 0 = শনিবার.
    today: () => (new Date(window.todayKey() + 'T00:00:00Z').getUTCDay() + 1) % 7,
    // The routine entry that comes next; one whose time has passed today
    // counts for next week.
    nextClass(routine) {
      const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
      const at = (r) => ((r.hour % 12) + (r.ampm === 'PM' ? 12 : 0)) * 60 + r.minute;
      const wait = (r) => { const w = ((r.day - panel.today() + 7) % 7) * 1440 + at(r) - (h * 60 + m); return w < 0 ? w + 7 * 1440 : w; };
      const r = [...routine].sort((a, b) => wait(a) - wait(b))[0];
      return r ? { ...r, today: r.day === panel.today() && wait(r) < 1440 } : null;
    },
    // Callers pass value as ready HTML (numbers, dates or escaped names);
    // the other texts are escaped here.
    card: (go, name, value, note, cls) => (panel.has(go) ? `<button type="button" class="adm-card ${cls || ''}" data-go="${go}"><span class="t">${name}</span><b>${value}</b><span class="n">${esc(note)}</span></button>` : ''),
    cards: (list) => `<div class="adm-cards">${list.join('')}</div>`,
    head: (name, go, more) => `<div class="adm-head"><h2>${name}</h2><button type="button" class="adm-link" data-go="${go}">${more}</button></div>`,
    row: (name, note, end) => `<div class="pn-row"><div class="tx"><b>${esc(name)}</b>${note ? `<span>${esc(note)}</span>` : ''}</div>${end || ''}</div>`,
    box: (rows) => `<div class="pn-box">${rows.join('')}</div>`,
    live: (l, note) => `<div class="pn-live"><div class="tx"><h2>${window.t('panel.live')} · ${esc(l.year_name)}</h2>${note ? `<p>${note}</p>` : ''}</div>
      <a class="btn btn-gold" href="${esc(l.meet_link)}" target="_blank" rel="noopener">${window.t('panel.join')}</a></div>`,
  };

  nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b && show) show(b.dataset.tab);
  });
  document.querySelector('.exam-main').addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b && show) { show(b.dataset.go); window.scrollTo(0, 0); }
  });
  window.addEventListener('hashchange', () => {
    const v = location.hash.slice(1) || 'home';
    if (show && /^\w+$/.test(v) && v !== now && panel.has(v)) show(v);
  });
  window.onExamLangChange(() => { if (show) title(); });
})();
