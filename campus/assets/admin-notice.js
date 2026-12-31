// Admin panel, "নোটিশ" tab: give a notice to teachers, to students of
// chosen years / the Quran class, or to everybody (/api/admin/notices).
// admin.js calls window.loadNoticeTab() when the tab opens. The notice
// appears in their panels at once: bell with unread count, list behind
// it, latest as a card on সারসংক্ষেপ; "জরুরি" stays pinned as a red card.
(function () {
  'use strict';
  const host = () => document.getElementById('tab-notice');
  const esc = (s) => window.esc(s);
  const AUD = [
    ['all', 'সবাই (শিক্ষক + সব শিক্ষার্থী)'],
    ['teachers', 'শিক্ষক'],
    ['y1', 'শিক্ষার্থী ১ম বর্ষ'],
    ['y2', 'শিক্ষার্থী ২য় বর্ষ'],
    ['y3', 'শিক্ষার্থী ৩য় বর্ষ'],
    ['y4', 'শিক্ষার্থী ৪র্থ বর্ষ'],
    ['quran', 'কোরআন ক্লাস'],
  ];
  const audLabel = (a) => (AUD.find(([k]) => k === a) || [, a])[1];
  const post = (d) => window.api('/api/admin/notices', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d),
  });
  let built = false, sending = false;

  function build() {
    built = true;
    host().innerHTML = `
    <div class="card"><h3>🔔 নতুন নোটিশ দিন</h3>
      <form id="ntcForm">
        <div class="field"><label>শিরোনাম</label>
          <input type="text" name="title" required maxlength="200" placeholder="যেমন: আগামী মাসের পরীক্ষার তারিখ"></div>
        <div class="field"><label>বিস্তারিত</label>
          <textarea name="body" required maxlength="4000" rows="5" placeholder="নোটিশের পুরো লেখা এখানে লিখুন…"></textarea></div>
        <div class="field"><label>কাদের জন্য? (একাধিক select করা যাবে)</label>
          <div class="ntc-aud">${AUD.map(([k, label]) =>
            `<label><input type="checkbox" name="aud" value="${k}"> ${label}</label>`).join('')}</div>
          <p class="muted" style="margin:4px 0 0">“সবাই” select করলে বাকিগুলো আর লাগবে না — শিক্ষক ও সব শিক্ষার্থীই পাবে।</p></div>
        <div class="field"><label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" name="website" style="width:18px;height:18px;accent-color:#00623e">
          🌐 ওয়েবসাইটেও দেখান (iombd.com-এর নোটিশ বোর্ডে)</label>
          <p class="muted" style="margin:4px 0 0">টিক দিলে login ছাড়াই যে কেউ নোটিশটি দেখতে পাবে। শুধু ওয়েবসাইটে দিতে চাইলে উপরে কাউকে select না করলেও চলবে।</p></div>
        <div class="field"><label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" name="urgent" style="width:18px;height:18px;accent-color:#b3261e">
          জরুরি নোটিশ (সারসংক্ষেপের উপরে লাল কার্ডে আটকে থাকবে)</label></div>
        <button class="btn btn-em" type="submit" id="ntcSend">নোটিশ পাঠান</button>
      </form></div>
    <div class="card"><h3>দেওয়া নোটিশ</h3><div id="ntcList"><p class="empty">লোড হচ্ছে…</p></div></div>`;

    const form = host().querySelector('#ntcForm');
    const boxes = [...form.querySelectorAll('input[name="aud"]')];
    boxes.forEach((b) => b.addEventListener('change', () => {
      // "সবাই" and the rest exclude each other, so the choice stays clear.
      if (b.value === 'all' && b.checked) boxes.forEach((x) => { if (x !== b) x.checked = false; });
      if (b.value !== 'all' && b.checked) boxes.find((x) => x.value === 'all').checked = false;
    }));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (sending) return;
      const audience = boxes.filter((b) => b.checked).map((b) => b.value);
      const website = form.website.checked;
      if (!audience.length && !website) { window.toast('কাদের জন্য নোটিশটি, তা select করুন।', true); return; }
      sending = true;
      const btn = host().querySelector('#ntcSend');
      btn.disabled = true;
      try {
        await post({
          title: form.title.value, body: form.body.value,
          audience, urgent: form.urgent.checked, website,
        });
        form.reset();
        window.toast('নোটিশ পাঠানো হয়েছে।');
        await loadList();
      } catch (err) { window.toast(err.message, true); }
      sending = false;
      btn.disabled = false;
    });

    host().querySelector('#ntcList').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-ntc-act]');
      if (!b) return;
      const id = Number(b.dataset.id);
      if (b.dataset.ntcAct === 'delete'
        && !window.confirm('এই নোটিশটি একেবারে মুছে ফেলবেন?')) return;
      b.disabled = true;
      if (b.dataset.ntcAct === 'web-on' || b.dataset.ntcAct === 'web-off') {
        const website = b.dataset.ntcAct === 'web-on';
        try {
          await post({ action: 'website', id, website });
          window.toast(website ? 'নোটিশ ওয়েবসাইটে দেখানো হচ্ছে।' : 'নোটিশ ওয়েবসাইট থেকে সরানো হয়েছে।');
          await loadList();
        } catch (err) { window.toast(err.message, true); b.disabled = false; }
        return;
      }
      try {
        await post(b.dataset.ntcAct === 'delete'
          ? { action: 'delete', id }
          : { action: 'toggle', id, active: b.dataset.ntcAct === 'show' });
        window.toast(b.dataset.ntcAct === 'delete' ? 'নোটিশ মুছে ফেলা হয়েছে।'
          : b.dataset.ntcAct === 'show' ? 'নোটিশ আবার দেখানো হচ্ছে।' : 'নোটিশ বন্ধ করা হয়েছে।');
        await loadList();
      } catch (err) { window.toast(err.message, true); b.disabled = false; }
    });
  }

  async function loadList() {
    const el = host().querySelector('#ntcList');
    try {
      const d = await window.api('/api/admin/notices');
      const list = d.notices || [];
      el.innerHTML = list.length ? list.map((n) => `
        <div class="ntc-list-item${n.active ? '' : ' off'}">
          <h3>${esc(n.title)}${n.urgent ? ' <span class="ntc-urgent-tag">জরুরি</span>' : ''}${n.active ? '' : ' <span class="badge badge-red">বন্ধ</span>'}${n.website && n.active ? ' <span class="badge badge-done">🌐 ওয়েবসাইটে আছে</span>' : ''}</h3>
          <p>${esc(n.body)}</p>
          <span class="ntc-meta">কাদের জন্য: ${n.audience.map(audLabel).join(', ') || 'শুধু ওয়েবসাইট'} ·
            ${esc(window.fmtDT(n.created_at))} · পড়েছেন ${window.bn(n.read_count)} জন</span>
          <div class="ntc-actions">
            ${n.active
              ? `<button type="button" class="btn btn-ghost btn-sm" data-ntc-act="hide" data-id="${n.id}">বন্ধ করুন</button>`
              : `<button type="button" class="btn btn-em btn-sm" data-ntc-act="show" data-id="${n.id}">আবার দেখান</button>`}
            ${n.active ? `<button type="button" class="btn btn-ghost btn-sm" data-ntc-act="${n.website ? 'web-off' : 'web-on'}" data-id="${n.id}">${n.website ? 'ওয়েবসাইট থেকে সরান' : 'ওয়েবসাইটে দেখান'}</button>` : ''}
            <button type="button" class="btn btn-ghost btn-sm" data-ntc-act="delete" data-id="${n.id}">মুছে ফেলুন</button>
          </div>
        </div>`).join('')
        : '<p class="empty">এখনো কোনো নোটিশ দেওয়া হয়নি।</p>';
    } catch (err) {
      el.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
    }
  }

  window.loadNoticeTab = function () {
    if (!built) build();
    loadList();
  };
})();
