// Admin panel: left sidebar menu (main menus + sub-menus) and the first page,
// সারসংক্ষেপ. Loaded before admin.js. The student and teacher panels use the
// same menu (same ids), but their first page is in panel.js, not here.
//
// The menu markup is in admin.html. Every page button has data-tab="..." and
// admin.js opens the page (showTab), then calls window.admMenuSync(tab, sub)
// so the menu always shows where you are.
// To add a main menu WITHOUT a sub-menu, copy the সারসংক্ষেপ button; to show a
// count on any button put <span class="inv-count" hidden></span> inside it.
(function () {
  'use strict';
  const shell = document.getElementById('admShell');
  const side = document.getElementById('admSide');
  const nav = document.getElementById('tabs');
  const burger = document.getElementById('admBurger');
  const find = document.getElementById('admFind');
  const rail = document.getElementById('admRail');
  const groups = [...nav.querySelectorAll('.adm-group')];
  const phone = window.matchMedia('(max-width: 960px)');
  const t = (k) => window.t(k);

  // ---------- open / close a main menu (one at a time) ----------
  function openGroup(g) {
    groups.forEach((x) => {
      const on = x === g, sub = x.querySelector('.adm-sub');
      if (!sub) return;
      x.classList.toggle('open', on);
      x.querySelector('.adm-top').setAttribute('aria-expanded', String(on));
      sub.hidden = !on;
    });
  }

  // ---------- desktop: small (icons only) or full menu ----------
  function setRail(on, save) {
    shell.classList.toggle('rail', on);
    rail.setAttribute('aria-expanded', String(!on));
    if (save) { try { localStorage.setItem('adm-menu', on ? 'small' : 'full'); } catch { /* private mode */ } }
  }
  try { setRail(localStorage.getItem('adm-menu') === 'small'); } catch { setRail(false); }
  rail.addEventListener('click', () => { clearFind(); setRail(!shell.classList.contains('rail'), true); });

  // ---------- phone: the menu slides in from the left ----------
  function setDrawer(on) {
    if (on === shell.classList.contains('drawer')) return;
    shell.classList.toggle('drawer', on);
    burger.setAttribute('aria-expanded', String(on));
    document.documentElement.classList.toggle('adm-lock', on);
    if (on) document.getElementById('admClose').focus();
    else { clearFind(); if (phone.matches) burger.focus(); }
  }
  burger.addEventListener('click', () => setDrawer(true));
  document.getElementById('admClose').addEventListener('click', () => setDrawer(false));
  document.getElementById('admShade').addEventListener('click', () => setDrawer(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });
  phone.addEventListener('change', () => setDrawer(false));
  document.getElementById('admLogout').addEventListener('click', () => window.logout());

  // ---------- clicks ----------
  // Buttons with data-tab are opened by admin.js; here only the main menus.
  nav.addEventListener('click', (e) => {
    const top = e.target.closest('.adm-top');
    if (top && !top.dataset.tab) {
      const g = top.closest('.adm-group');
      if (shell.classList.contains('rail') && !phone.matches) { setRail(false, true); openGroup(g); return; }
      openGroup(g.classList.contains('open') ? null : g);
      return;
    }
    if (e.target.closest('[data-tab]')) { clearFind(); setDrawer(false); window.scrollTo(0, 0); }
  });

  // ---------- search ----------
  function applyFind() {
    const q = find.value.trim().toLowerCase();
    nav.classList.toggle('finding', !!q);
    let any = false;
    groups.forEach((g) => {
      if (!g.isConnected) return; // panel.js removed it for this person
      const has = (el) => el.textContent.toLowerCase().includes(q);
      const whole = has(g.querySelector('.adm-top'));
      let n = 0;
      g.querySelectorAll('.adm-sub button').forEach((b) => { b.hidden = !!q && !whole && !has(b); if (!b.hidden) n++; });
      g.hidden = !!q && !whole && !n;
      if (!g.hidden) any = true;
      const sub = g.querySelector('.adm-sub');
      if (sub) sub.hidden = q ? false : !g.classList.contains('open');
    });
    document.getElementById('admNone').hidden = any;
  }
  function clearFind() { if (find.value) { find.value = ''; applyFind(); } }
  find.addEventListener('input', applyFind);
  find.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !find.value.trim()) return;
    const first = [...nav.querySelectorAll('[data-tab]')].find((b) => !b.hidden && !b.closest('.adm-group').hidden);
    if (first) first.click();
  });

  // ---------- where am I ----------
  let here = ['home', null];
  window.admMenuSync = function (tab, sub) {
    here = [tab, sub];
    let btn = null;
    nav.querySelectorAll('[data-tab]').forEach((b) => {
      const on = b.dataset.tab === tab && (!b.dataset.sal || b.dataset.sal === sub);
      b.classList.toggle('on', on);
      if (on) { btn = b; b.setAttribute('aria-current', 'page'); } else b.removeAttribute('aria-current');
    });
    if (!btn) return;
    const g = btn.closest('.adm-group');
    groups.forEach((x) => x.classList.toggle('here', x === g));
    openGroup(g);
    const name = (el) => el.querySelector('.adm-name').textContent;
    document.getElementById('admCrumbGroup').textContent = btn.classList.contains('adm-top') ? '' : name(g.querySelector('.adm-top'));
    document.getElementById('admCrumbPage').textContent = name(btn);
  };

  // ---------- সারসংক্ষেপ ----------
  const home = document.getElementById('tab-home');
  const num = (n) => Number(n || 0).toLocaleString(window.examLang() === 'en' ? 'en-US' : 'bn-BD');
  const people = (n) => window.examLang() === 'en' ? num(n) : num(n) + ' জন';
  const card = (title, value, note, cls) => `<div class="adm-card ${cls || ''}"><span class="t">${title}</span><b>${value}</b><span class="n">${note || ''}</span></div>`;
  let salary = null, users = null; // last good answers, so coming back shows them at once

  function salaryHtml() {
    if (salary instanceof Error) return failHtml(salary);
    const paid = salary.totals.paid_amount || 0, due = salary.totals.due_amount || 0, all = paid + due;
    // Rounded, but never "100%" while something is still due (or the reverse).
    let pc = all > 0 ? Math.round((paid / all) * 100) : 0;
    if (due > 0 && pc === 100) pc = 99;
    if (paid > 0 && pc === 0) pc = 1;
    const taka = (n) => num(n) + '৳';
    const tc = users instanceof Error || !users ? null : users.teachers;
    return `${salary.notice ? `<div class="card"><p><b>${window.esc(salary.notice)}</b></p></div>` : ''}
      <div class="adm-cards">
        ${card(t('admin.sumTeachers'), tc ? people(tc.active) : '—', tc ? `${t('admin.sumTeachersAll')} ${people(tc.total)}` : '')}
        ${card(t('admin.sumTotal'), taka(all), t('admin.sumTotalNote'))}
        ${card(t('admin.sumPaid'), taka(paid), 'Paid')}
        ${card(t('admin.sumDue'), taka(due), 'Due', due > 0 ? 'due' : '')}
      </div>
      ${all > 0 ? `<div class="adm-bar"><div class="l"><span>${t('admin.sumPaid')} ${num(pc)}%</span><span class="due">${t('admin.sumLeft')} ${num(100 - pc)}%</span></div>
        <div class="track" aria-hidden="true"><i style="width:${pc}%"></i></div></div>` : ''}`;
  }
  function usersHtml() {
    if (users instanceof Error) return failHtml(users);
    return `<div class="adm-cards">
        ${card(t('admin.sumUsers'), people(users.total), t('admin.sumUsersNote'))}
        ${card(t('admin.sumStudents'), people(users.students.total), `Active ${people(users.students.active)}`)}
        ${card(t('admin.sumTeacherUsers'), people(users.teachers.total), `Active ${people(users.teachers.active)}`)}
        ${card(t('admin.sumOnline'), people(users.online), `${t('admin.sumStudent')} ${num(users.students.online)}, ${t('admin.sumTeacher')} ${num(users.teachers.online)}`, 'on')}
      </div><p class="muted">${t('admin.sumOnlineNote')}</p>`;
  }
  const failHtml = (ex) => `<div class="card"><p><b>${t('admin.sumFail')}</b> ${window.esc(ex.message)}</p><button type="button" class="btn btn-em btn-sm" data-sum-retry>${t('admin.sumRetry')}</button></div>`;
  const waitHtml = () => `<p class="empty">${t('common.loading')}</p>`;
  const go = (tab, label) => `<button type="button" class="adm-link" data-go="${tab}">${label}</button>`;

  function renderHome() {
    home.innerHTML = `
      <div class="adm-head"><h2>${t('admin.menuSalary')}</h2>${go('salary', t('admin.sumMore'))}</div>
      ${salary ? salaryHtml() : waitHtml()}
      <div class="adm-head"><h2>${t('admin.sumUsersTitle')}</h2>${go('users', t('admin.sumList'))}</div>
      ${users ? usersHtml() : waitHtml()}`;
  }
  window.loadHomeTab = async function () {
    if (salary instanceof Error) salary = null;
    if (users instanceof Error) users = null;
    renderHome();
    const get = (path, keep) => window.api(path).then(keep, (ex) => keep(ex instanceof Error ? ex : new Error(String(ex)))).then(renderHome);
    await Promise.all([
      get('/api/admin/salary/overview', (d) => { salary = d; }),
      get('/api/admin/summary', (d) => { users = d; }),
    ]);
  };
  if (home) home.addEventListener('click', (e) => {
    if (e.target.closest('[data-sum-retry]')) { window.loadHomeTab(); return; }
    const b = e.target.closest('[data-go]');
    if (b) nav.querySelector(`[data-tab="${b.dataset.go}"]`).click();
  });

  if (window.onExamLangChange) window.onExamLangChange(() => {
    applyFind();
    window.admMenuSync(here[0], here[1]);
    if (home && here[0] === 'home') renderHome();
  });
})();
