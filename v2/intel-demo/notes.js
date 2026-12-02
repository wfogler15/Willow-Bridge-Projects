// Property events added by hand (Dec 2026): a refinance, recap, ownership or management change read in the news.
// Shown on the property's History card and in Full history. Saved in core.property_notes (editors of the market).
(() => {
  const KINDS = [['refinance', 'Refinance'], ['sale', 'Sale'], ['recap', 'Recapitalization'], ['ownership', 'Ownership change'], ['management', 'Management change'], ['construction', 'Construction'], ['other', 'Other']];
  const LABEL = Object.fromEntries(KINDS);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const monYr = (d) => { const [y, m] = String(d || '').split('-'); return y && m ? MON[+m - 1] + ' ' + y : ''; };
  const C = () => WB.sb.schema('core');
  const canEdit = () => { try { return window.wbCsCanEdit ? window.wbCsCanEdit() : false; } catch (e) { return false; } };
  const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(v || ''));
  let cur = null;   // { pid, notes, adding }

  function paint() {
    const host = document.querySelector('#modal-content .wb-notes'); if (!host || !cur) return;
    const rows = cur.notes.map((n) => `<li><span class="wbn-d">${esc(monYr(n.on_date))}</span><span class="wbn-t"><b>${esc(LABEL[n.kind] || 'Event')}</b>${n.detail ? ' · ' + esc(n.detail) : ''}${n.source_url ? ` <a href="${esc(n.source_url)}" target="_blank" rel="noopener">source</a>` : ''}</span>${canEdit() ? `<button type="button" class="wbn-x" data-wbn-del="${esc(n.id)}" title="Remove">×</button>` : ''}</li>`).join('');
    const now = new Date(), mv = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const form = cur.adding ? `<div class="wbn-form">
        <select class="edit-input" id="wbn-kind">${KINDS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <input class="edit-input" id="wbn-date" type="month" value="${mv}" aria-label="Month">
        <input class="edit-input" id="wbn-detail" type="text" placeholder="e.g. $85M construction take-out, Bank OZK" aria-label="What happened">
        <input class="edit-input" id="wbn-url" type="url" placeholder="Link (optional)" aria-label="Source link">
        <button type="button" class="wbn-save" data-wbn="save">Save</button><button type="button" class="wbn-cancel" data-wbn="cancel">Cancel</button><span class="wbn-msg"></span>
      </div>` : '';
    host.innerHTML = (rows ? `<ul class="wbn-list">${rows}</ul>` : '') + form
      + (!cur.adding && canEdit() ? '<button type="button" class="wbn-add" data-wbn="add">+ Add event</button>' : '');
    if (cur.adding) { const d = host.querySelector('#wbn-detail'); if (d) d.focus(); }
  }

  async function load(pid) {
    cur = { pid, notes: [], adding: false };
    if (!isUuid(pid)) { paint(); return; }
    const { data } = await C().from('property_notes').select('*').eq('property_id', pid).order('on_date', { ascending: false }).limit(20);
    if (!cur || cur.pid !== pid) return;
    cur.notes = data || []; paint();
  }

  async function save() {
    const host = document.querySelector('#modal-content .wb-notes'), msg = host.querySelector('.wbn-msg');
    const ym = host.querySelector('#wbn-date').value, url = host.querySelector('#wbn-url').value.trim();
    if (!ym) { msg.textContent = 'Pick the month'; return; }
    if (url && !/^https?:\/\//i.test(url)) { msg.textContent = 'Link must start with https://'; return; }
    const market = (window.__WBD || {}).market;
    const row = { property_id: cur.pid, market_id: market, on_date: ym + '-01', kind: host.querySelector('#wbn-kind').value, detail: host.querySelector('#wbn-detail').value.trim() || null, source_url: url || null };
    msg.textContent = 'Saving…';
    const { data, error } = await C().from('property_notes').insert(row).select('*');
    if (error || !data || !data.length) { msg.textContent = 'Couldn’t save: ' + ((error && error.message) || 'you need edit access to this market'); return; }
    cur.notes = [data[0], ...cur.notes].sort((a, b) => (a.on_date < b.on_date ? 1 : -1)); cur.adding = false; paint();
    WB.toast && WB.toast('Added to history');
  }

  document.addEventListener('click', async (e) => {
    const a = e.target.closest('#modal-content [data-wbn]'), d = e.target.closest('#modal-content [data-wbn-del]');
    if (!a && !d) return;
    e.preventDefault();
    if (d) {
      if (!confirm('Remove this event from the property’s history?')) return;
      const { error } = await C().from('property_notes').delete().eq('id', d.dataset.wbnDel);
      if (error) return alert('Couldn’t remove: ' + error.message);
      cur.notes = cur.notes.filter((n) => n.id !== d.dataset.wbnDel); return paint();
    }
    if (a.dataset.wbn === 'add') { cur.adding = true; return paint(); }
    if (a.dataset.wbn === 'cancel') { cur.adding = false; return paint(); }
    if (a.dataset.wbn === 'save') return save();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest && e.target.closest('#modal-content .wbn-form input')) { e.preventDefault(); save(); } });

  window.wbNotesFill = (pid) => { load(pid).catch((err) => console.warn('[notes]', err)); };
  window.wbNoteLabel = (k) => LABEL[k] || 'Event';
})();
