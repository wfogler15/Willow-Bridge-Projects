/* App shell (Dec 3). One frame around every screen:
   - the app bar gets a search across properties and sale comps (Ctrl/⌘ K or "/"), so you can jump anywhere from anywhere
   - the full property page sits inside the shell (under the app bar, beside the sidebar) instead of covering it
   - the sidebar keeps working while a property is open: picking a tab leaves the property for that tab */
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usdK = (v) => (v == null || isNaN(v) ? '' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : '$' + Math.round(v / 1000) + 'K');
  const ym = (d) => { const m = String(d || '').match(/^(\d{4})-(\d{2})/); return m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + m[1] : ''; };

  // ---------- the property page fits the shell's content area ----------
  function fit() {
    const root = document.documentElement;
    const nav = document.querySelector('.wb-nav'), main = document.querySelector('.app > .main, .main');
    const top = nav && getComputedStyle(nav).display !== 'none' ? Math.max(0, Math.round(nav.getBoundingClientRect().bottom)) : 0;
    const left = main ? Math.max(0, Math.round(main.getBoundingClientRect().left)) : 0;
    root.style.setProperty('--shell-top', top + 'px');
    root.style.setProperty('--shell-left', left + 'px');
    // search lines up with the content column (or just after the brand when the brand is wider than the sidebar)
    const brand = nav && nav.querySelector('.brand');
    const bR = brand ? Math.round(brand.getBoundingClientRect().right) : 0;
    root.style.setProperty('--search-left', Math.max(left + 28, bR + 24) + 'px');
  }
  window.wbShellFit = fit;
  window.addEventListener('resize', fit);
  const side = document.querySelector('.sidebar');
  if (side && window.ResizeObserver) new ResizeObserver(fit).observe(side);
  fit();

  // ---------- sidebar while a property page is open ----------
  document.addEventListener('click', (e) => {
    const m = document.getElementById('modal');
    if (!m || !m.classList.contains('prop-page')) return;
    const t = e.target.closest && e.target.closest('.sidebar .tab[data-view]');
    if (!t) return;
    // leave the property; the tab's own handler still runs and switches the view
    if (typeof window.wbPropBack === 'function') window.wbPropBack();
  }, true);

  // ---------- app bar search ----------
  function index() {
    const out = [];
    try {
      RAW_DATA.map((p) => (typeof applyUserEdits === 'function' ? applyUserEdits(p) : p)).forEach((p) => out.push({
        kind: 'Property', id: String(p.id), name: p.name || 'Unnamed', sub: [p.address, p.submarket, p.status !== 'Existing' ? p.status : null, p.units ? p.units.toLocaleString() + ' units' : null].filter(Boolean).join(' · '),
        hay: [p.name, p.address, p.city, p.owner, p.developer, p.submarket].filter(Boolean).join(' ').toLowerCase(), w: p.units || 0,
      }));
    } catch (e) { /* data not loaded yet */ }
    ['investment', 'land'].forEach((type) => {
      try {
        getAllComps(type).forEach((c) => out.push({
          kind: type === 'land' ? 'Land sale' : 'Investment sale', type, ref: c._isCustom ? { customId: c.id } : { builtinIdx: c._builtinIdx },
          name: c.name || c.address || 'Sale', sub: [ym(c.saleDate) && 'Sold ' + ym(c.saleDate), usdK(c.salePrice), c.city, c.buyer].filter(Boolean).join(' · '),
          hay: [c.name, c.address, c.city, c.buyer, c.seller].filter(Boolean).join(' ').toLowerCase(), w: (c.salePrice || 0) / 1e5,
        }));
      } catch (e) { /* no comps */ }
    });
    return out;
  }
  function score(it, q) {
    const n = it.name.toLowerCase();
    if (n.startsWith(q)) return 0;
    if (n.includes(q)) return 1;
    if (it.hay.includes(q)) return 2;
    const words = q.split(/\s+/).filter(Boolean);
    return words.length > 1 && words.every((w) => it.hay.includes(w)) ? 3 : 9;
  }
  function open(it) {
    if (it.kind === 'Property') { if (typeof window.openPropertyPage === 'function') window.openPropertyPage(it.id); else openDetail(it.id); }
    else { try { openSaleCompDetail(it.type, it.ref); } catch (e) { /* not available */ } }
  }

  function gearMenu(nav) {
    const rep = nav.querySelector('#overview-report-btn'), set = nav.querySelector('#settings-btn');
    if (!set || set.__menu) return; set.__menu = true;
    const wrap = document.createElement('div'); wrap.className = 'wbs-gear';
    set.parentNode.insertBefore(wrap, set); wrap.appendChild(set);
    set.removeAttribute('onclick'); set.setAttribute('aria-haspopup', 'true');
    const m = document.createElement('div'); m.className = 'wbs-gear-menu'; m.hidden = true;
    m.innerHTML = `${rep ? '<button type="button" data-g="report">Market report<span>Download the PDF for this market</span></button>' : ''}<button type="button" data-g="settings">Settings<span>Data sources, defaults and access</span></button>`;
    wrap.appendChild(m);
    if (rep) rep.style.setProperty('display', 'none', 'important');
    set.addEventListener('click', (e) => { e.stopPropagation(); m.hidden = !m.hidden; });
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g]'); if (!b) return; m.hidden = true;
      if (b.dataset.g === 'report' && rep) rep.click();
      if (b.dataset.g === 'settings' && typeof openSettingsModal === 'function') openSettingsModal();
    });
    document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) m.hidden = true; });
  }
  function mount() {
    const nav = document.querySelector('.wb-nav');
    if (nav && nav.querySelector('.wbs-search')) return true;
    if (!nav || (!nav.querySelector('.wbi-navacts') && (mount.n = (mount.n || 0) + 1) < 30)) return false;   // wait for the app bar's buttons
    const box = document.createElement('div'); box.className = 'wbs-search';
    const mac = /Mac|iPhone|iPad/.test(navigator.platform);
    box.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`
      + `<input type="search" placeholder="Search properties, owners, sale comps…" aria-label="Search the dashboard" autocomplete="off"><kbd>${mac ? '⌘' : 'Ctrl'} K</kbd><div class="wbs-list" hidden></div>`;
    // Dec 3: search sits on the right where Market report was; Market report moved into the Settings menu
    const right = nav.querySelector('.right'), acts = nav.querySelector('.wbi-navacts');
    if (acts) acts.prepend(box); else if (right) right.prepend(box); else nav.appendChild(box);
    gearMenu(nav);
    const inp = box.querySelector('input'), list = box.querySelector('.wbs-list');
    let all = null, hits = [], sel = 0;
    const paint = () => {
      const q = inp.value.trim().toLowerCase();
      if (q.length < 2) { list.hidden = true; return; }
      all = all || index();
      let r0 = all.map((it) => [score(it, q), it]).filter((z) => z[0] < 9).sort((a, b) => a[0] - b[0] || b[1].w - a[1].w).map((z) => z[1]);
      const props = r0.filter((it) => it.kind === 'Property').slice(0, 6), sales = r0.filter((it) => it.kind !== 'Property').slice(0, 10 - Math.min(props.length, 6));
      hits = props.concat(sales).slice(0, 10);
      sel = 0;
      let last = '';
      list.innerHTML = hits.length ? hits.map((it, k) => {
        const grp = it.kind === 'Property' ? 'Properties' : 'Sale comps';
        const h = grp !== last ? `<div class="wbs-grp">${grp}</div>` : ''; last = grp;
        return `${h}<button type="button" data-k="${k}" class="${k === 0 ? 'on' : ''}"><span class="wbs-tag ${it.type || 'prop'}">${it.kind}</span><b>${esc(it.name)}</b><span class="wbs-sub">${esc(it.sub)}</span></button>`;
      }).join('') : '<div class="wbs-none">No matches</div>';
      list.hidden = false;
    };
    const pick = (it) => { if (!it) return; list.hidden = true; inp.value = ''; inp.blur(); open(it); };
    inp.addEventListener('focus', () => { all = null; });   // rebuild on each visit so new comps and edits show
    inp.addEventListener('input', paint);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { list.hidden = true; inp.blur(); e.stopPropagation(); return; }
      if (list.hidden || !hits.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
        list.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === sel));
      } else if (e.key === 'Enter') { e.preventDefault(); pick(hits[sel]); }
    });
    list.addEventListener('mousedown', (e) => { const b = e.target.closest('button[data-k]'); if (b) { e.preventDefault(); pick(hits[+b.dataset.k]); } });
    inp.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 150));
    document.addEventListener('keydown', (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') || (document.activeElement && document.activeElement.isContentEditable);
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); inp.focus(); inp.select(); }
      else if (e.key === '/' && !typing) { e.preventDefault(); inp.focus(); }
    });
    fit();
    return true;
  }
  if (!mount()) { let n = 0; const t = setInterval(() => { if (mount() || ++n > 40) clearInterval(t); }, 250); }
})();

// ---------- every popup in the same frame as the property card (Dec 3) ----------
(function () {
  const box = document.getElementById('modal-content'); if (!box) return;
  const tag = () => { const prop = !!box.querySelector('.pcx-head') || box.classList.contains('pcx'); box.classList.toggle('wbm', !prop && !!box.firstElementChild); };
  new MutationObserver(tag).observe(box, { childList: true, attributes: true, attributeFilter: ['class'] });
  tag();
})();
// close the "edited" details when clicking anywhere else
document.addEventListener('click', (e) => { if (!e.target.closest('.wbe')) document.querySelectorAll('.wbe-pop').forEach((p) => { p.hidden = true; }); });

// ---------- occupancy history for the lease-up chart (Dec 3) ----------
// every dated reading logged in market.occ_readings, keyed by the dashboard's property id
(function () {
  window.WB_OCC = window.WB_OCC || {};
  let n = 0;
  const load = async () => {
    const W = window.WB, D = window.__WBD;
    if (!W || !W.sb || !D || !D.costarByProp) { if (++n < 60) setTimeout(load, 500); return; }
    try {
      const { data, error } = await W.sb.schema('market').from('occ_readings').select('property_id, as_of, occ, source').order('as_of');
      if (error || !data) return;   // table not set up yet: the chart falls back to CoStar's reading + the current one
      const out = {};
      data.forEach((r) => { const id = D.costarByProp[r.property_id] || r.property_id; (out[id] = out[id] || []).push({ d: new Date(r.as_of + 'T12:00:00'), occ: +r.occ, src: r.source }); });
      window.WB_OCC = out;
    } catch (e) { /* optional */ }
  };
  load();
})();
