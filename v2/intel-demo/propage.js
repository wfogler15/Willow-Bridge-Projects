/* Property page (Nov 24). The property modal becomes a quick summary (top figures, unit mix, lease-up) with an
   "Open full page" button. The full page is the same property card laid out across the whole screen in two
   columns, with its own link (#property/<id>) so the browser's Back button works and it can be shared,
   plus previous / next through the properties in the current filter.
   app.js renders the card as before; wbPropLayout() regroups it into sections and arranges them per mode. */
(function () {
  const modalEl = () => document.getElementById('modal');
  const isPage = () => { const m = modalEl(); return !!(m && m.classList.contains('prop-page')); };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let list = [];      // property ids for previous / next
  let curTab = 'overview';
  let pushed = false; // we added the #property entry to history (so Back can return to where it came from)

  const KEY = (t) => {
    t = t.toLowerCase();
    if (/unit mix/.test(t)) return 'mix';
    if (/lease-up/.test(t)) return 'leaseup';
    if (/ownership/.test(t)) return 'owner';
    if (/realpage/.test(t)) return 'realpage';
    if (/trend|quarter/.test(t)) return 'trends';
    if (/history/.test(t)) return 'history';
    if (/location/.test(t)) return 'map';
    if (/sale/.test(t)) return 'sales';
    if (/website/.test(t)) return 'website';
    return 'other';
  };

  // group the card's flat list of blocks into <section data-sec=…> by heading
  function sections(body) {
    const kids = [...body.children];
    const groups = []; let cur = { key: 'top', els: [] }; groups.push(cur);
    kids.forEach((el) => {
      if (el.id === 'wbw') { cur = { key: 'website', els: [el] }; groups.push(cur); cur = { key: 'after-website', els: [] }; groups.push(cur); return; }
      if (el.classList && el.classList.contains('detail-section-title')) { cur = { key: KEY(el.textContent || ''), els: [] }; groups.push(cur); }
      cur.els.push(el);
    });
    return groups.filter((g) => g.els.length).map((g) => {
      const s = document.createElement('section'); s.className = 'pc-sec'; s.dataset.sec = g.key;
      g.els.forEach((el) => s.appendChild(el)); return s;
    });
  }

  window.wbPropLayout = function (p) {
    const content = document.getElementById('modal-content'); if (!content) return;
    const body = content.querySelector('.modal-body'); if (!body) return;
    const editing = body.classList.contains('editing');
    const page = isPage();
    // design hooks (propcard.css): header, body and the container; cleared when another popup reuses the box
    const head = content.querySelector('.modal-header'); if (head) head.classList.add('pcx-head');
    if (!editing) body.classList.add('pcx-body');
    content.classList.add('pcx');
    if (!content.__pcxObs) {
      content.__pcxObs = new MutationObserver(() => { if (!content.querySelector('.pcx-head')) content.classList.remove('pcx', 'pc-page', 'pc-summary'); });
      content.__pcxObs.observe(content, { childList: true });
    }
    content.classList.toggle('pc-page', page);
    content.classList.toggle('pc-summary', !page && !editing);
    const pid = String(p.id);

    // header buttons: summary gets "Open full page"; the page gets Back instead of Close
    const acts = content.querySelector('.modal-actions');
    if (acts && !editing) {
      const close = acts.querySelector('.modal-close');
      if (page) {
        if (close) close.remove();   // Dec 3: the breadcrumb trail replaces Back (Esc still leaves)
      } else if (close) {
        const b = document.createElement('button'); b.className = 'modal-btn pc-open'; b.type = 'button';
        b.textContent = 'Full page ↗'; b.onclick = () => window.openPropertyPage(pid);
        acts.insertBefore(b, close);
      }
    }
    if (editing && !page) return;   // the edit form stays one column in the modal

    const secs = sections(body);
    body.innerHTML = '';
    if (!page) {
      // quick summary: the top figures, unit mix and lease-up; everything else is on the full page
      const keep = new Set(['top', 'mix', 'leaseup']);
      secs.forEach((s) => { if (!keep.has(s.dataset.sec)) s.classList.add('pc-hide'); body.appendChild(s); });
      const more = document.createElement('div'); more.className = 'pc-more';
      more.innerHTML = `<button type="button" class="pc-more-btn">Open the full property page <span>Ownership, RealPage forecast, website, history and map →</span></button>`;
      more.querySelector('button').onclick = () => window.openPropertyPage(pid);
      body.appendChild(more);
      return;
    }
    if (editing) { secs.forEach((s) => body.appendChild(s)); return; }
    // full page (Dec 3): inside the app shell, with a breadcrumb trail, previous / next, and tabs.
    // Each tab lays the same section cards out in rows of two columns; a card can show on more than one tab.
    const byKey = {}; let top = null;
    secs.forEach((sec) => { const k = sec.dataset.sec; if (k === 'top') top = sec; else (byKey[k] = byKey[k] || []).push(sec); });
    if (top) body.appendChild(top);
    // phone (Dec 10): no tabs, every section stacked in one scroll, most useful first
    if (window.matchMedia && matchMedia('(max-width: 760px)').matches) {
      const ORDER = ['mix', 'leaseup', 'website', 'after-website', 'realpage', 'trends', 'map', 'sales', 'owner', 'history', 'other'];
      const keys = ORDER.concat(Object.keys(byKey).filter((k) => !ORDER.includes(k)));
      const stage = document.createElement('div'); stage.className = 'pc-stage pc-stack'; body.appendChild(stage);
      const hd = document.querySelector('#modal-content .pcx-head');
      if (hd && !hd.querySelector('.pc-mback')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pc-mback'; b.setAttribute('aria-label', 'Back'); b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg><span>Back</span>'; b.onclick = () => window.wbPropBack(); hd.prepend(b); }
      keys.forEach((k) => (byKey[k] || []).forEach((sec) => stage.appendChild(sec)));
      setTimeout(() => { try { const mm = document.querySelector('#prop-modal-map'); if (mm && mm.__gl) mm.__gl.resize(); if (mm && mm.__lmap) mm.__lmap.invalidateSize(); } catch (e) { /* no map */ } }, 60);
      return;
    }
    const TABS = [
      ['overview', 'Overview', [[['mix', 'leaseup'], ['map', 'owner']], [['website', 'after-website', 'other'], ['sales', 'history']]]],
      ['rents', 'Rents', [[['mix', 'realpage'], ['website', 'after-website']], [['trends'], []]]],
      ['sales', 'Sales', [[['sales'], ['map']]]],
      ['history', 'History', [[['history'], ['owner']]]],
    ];
    const known = new Set(TABS.flatMap((t) => t[2].flat(2)));
    Object.keys(byKey).forEach((k) => { if (!known.has(k)) TABS[0][2][1][0].push(k); });
    const has = (rows) => rows.flat(2).some((k) => (byKey[k] || []).length);
    const tabs = TABS.filter(([id, , rows]) => id === 'overview' || (id === 'sales' ? (byKey.sales || []).length : has(rows)));
    const bar = document.createElement('nav'); bar.className = 'pc-tabs'; bar.setAttribute('role', 'tablist');
    bar.innerHTML = tabs.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}">${label}</button>`).join('');
    if (head) head.appendChild(bar); else body.appendChild(bar);   // Dec 3: tabs sit in the header band
    const stage = document.createElement('div'); stage.className = 'pc-stage'; body.appendChild(stage);
    const lay = (id) => {
      const t = tabs.find((x) => x[0] === id) || tabs[0];
      bar.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === t[0]; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      stage.innerHTML = '';
      t[2].forEach(([lk, rk]) => {
        const L = document.createElement('div'); L.className = 'pc-col pc-left';
        const R = document.createElement('div'); R.className = 'pc-col pc-right';
        lk.forEach((k) => (byKey[k] || []).forEach((sec) => L.appendChild(sec)));
        rk.forEach((k) => (byKey[k] || []).forEach((sec) => R.appendChild(sec)));
        if (!L.children.length && !R.children.length) return;
        const grid = document.createElement('div'); grid.className = 'pc-grid';
        if (!L.children.length || !R.children.length) grid.classList.add('pc-one');
        if (!L.children.length) grid.appendChild(R); else { grid.appendChild(L); if (R.children.length) grid.appendChild(R); }
        stage.appendChild(grid);
      });
      // maps moved between tabs need to re-measure
      setTimeout(() => { try { const mm = document.querySelector('#prop-modal-map'); if (mm && mm.__lmap) mm.__lmap.invalidateSize(); if (mm && mm.__gl) mm.__gl.resize(); window.dispatchEvent(new Event('resize')); } catch (e) { /* no map */ } }, 30);
      return t[0];
    };
    const want = (location.hash.match(/^#property\/[^/]+\/(\w+)/) || [])[1];
    curTab = lay(want || curTab || 'overview');
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]'); if (!b) return;
      curTab = lay(b.dataset.tab);
      history.replaceState(null, '', '#property/' + encodeURIComponent(pid) + (curTab === 'overview' ? '' : '/' + curTab));
    });
    setTimeout(() => {
      const me = document.getElementById('prop-modal-map'); if (!me || me.__pcxRO || !window.ResizeObserver) return;
      me.__pcxRO = new ResizeObserver(() => { try { me.__lmap && me.__lmap.invalidateSize(); } catch (e) { /* map not ready */ } });
      me.__pcxRO.observe(me);
    }, 0);

    // breadcrumb trail + previous / next, above the name
    if (head && !head.querySelector('.pc-crumbs')) {
      const mk = ((window.__WBD && window.__WBD.label) || 'Market').split(',')[0];
      const vb = document.querySelector('.sidebar .tab.active');
      const view = vb ? vb.textContent.trim() : 'Property Index';
      const i = list.indexOf(pid), n = list.length;
      const cr = document.createElement('div'); cr.className = 'pc-crumbs';
      // Dec 3: a back arrow, and the comp set you came from when you came from one
      let setName = '';
      try { const st = (typeof state !== 'undefined') && state, cs = st && st.activeCompSetId && typeof compSets !== 'undefined' && compSets[st.activeCompSetId]; if (vb && vb.dataset.view === 'compsets' && cs) setName = cs.name; } catch (e) { /* none */ }
      cr.innerHTML = `<nav aria-label="Breadcrumb"><button type="button" class="pc-backarrow" data-crumb="back" aria-label="Back" title="Back (Esc)">←</button><button type="button" data-crumb="market">${esc(String(mk).replace(/ MSA$/, '') + ' MSA')}</button><i>›</i><button type="button" data-crumb="view">${esc(view)}</button><i>›</i>${setName ? `<button type="button" data-crumb="set">${esc(setName)}</button><i>›</i>` : ''}<span>${esc(p.name || 'Property')}</span></nav>`
        + (n > 1 && i >= 0 ? `<div class="pc-step"><button type="button" data-step="-1" ${i === 0 ? 'disabled' : ''} aria-label="Previous property">‹</button><span>${(i + 1).toLocaleString()} of ${n.toLocaleString()}</span><button type="button" data-step="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Next property">›</button></div>` : '');
      head.prepend(cr);
      // Dec 3: previous / next and Actions share the trail's row (no stacking)
      const acts3 = head.querySelector('.modal-actions');
      if (acts3) { const right = document.createElement('div'); right.className = 'pc-crright'; const st = cr.querySelector('.pc-step'); if (st) right.appendChild(st); right.appendChild(acts3); cr.appendChild(right); }
      cr.addEventListener('click', (e) => {
        const c = e.target.closest('[data-crumb]'), st = e.target.closest('[data-step]');
        if (st && !st.disabled) { const j = i + +st.dataset.step; if (list[j]) go(list[j], true); return; }
        if (!c) return;
        window.wbPropBack();
        if (c.dataset.crumb === 'view' && setName) setTimeout(() => { const all = [...document.querySelectorAll('#view-compsets a, #view-compsets button')].find((x) => /all comp sets/i.test(x.textContent)); if (all) all.click(); }, 0);
        if (c.dataset.crumb === 'market') setTimeout(() => { const o = document.querySelector('.sidebar .tab[data-view="overview"]'); if (o) o.click(); }, 0);
      });
    }

    // jump to any property: Dec 3 the app bar's search (shell.js) replaces the box that sat in this header
    const acts2 = null;
    if (acts2 && !acts2.querySelector('.pc-find')) {
      const f = document.createElement('div'); f.className = 'pc-find';
      f.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><input type="search" placeholder="Find a property…" aria-label="Find a property" autocomplete="off"><div class="pc-find-list" hidden></div>';
      acts2.insertBefore(f, acts2.firstChild);
      const inp = f.querySelector('input'), box = f.querySelector('.pc-find-list'); let hits = [], sel = 0;
      const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const show = () => {
        const q = inp.value.trim().toLowerCase(); if (q.length < 2) { box.hidden = true; return; }
        const sc = (x) => { const n = String(x.name || '').toLowerCase(), a = String(x.address || '').toLowerCase(); return n.startsWith(q) ? 0 : n.includes(q) ? 1 : a.includes(q) ? 2 : 9; };
        hits = RAW_DATA.map((x) => [sc(x), x]).filter((z) => z[0] < 9 && String(z[1].id) !== String(pid)).sort((a, b) => a[0] - b[0] || (b[1].units || 0) - (a[1].units || 0)).slice(0, 8).map((z) => z[1]);
        sel = 0;
        box.innerHTML = hits.length ? hits.map((x, k) => `<button type="button" data-k="${k}" class="${k === 0 ? 'on' : ''}"><b>${esc(x.name || 'Unnamed')}</b><span>${esc([x.address, x.submarket, x.status !== 'Existing' ? x.status : null].filter(Boolean).join(' · '))}</span></button>`).join('') : '<div class="pc-find-none">No matches</div>';
        box.hidden = false;
      };
      const pick = (x) => { if (!x) return; box.hidden = true; inp.value = ''; if (!list.includes(String(x.id))) list = [String(x.id)]; go(String(x.id), true); };
      inp.addEventListener('input', show);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { box.hidden = true; inp.blur(); e.stopPropagation(); return; }
        if (box.hidden || !hits.length) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; box.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === sel)); }
        else if (e.key === 'Enter') { e.preventDefault(); pick(hits[sel]); }
      });
      box.addEventListener('mousedown', (e) => { const b = e.target.closest('button[data-k]'); if (b) { e.preventDefault(); pick(hits[+b.dataset.k]); } });
      inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
    }
  };

  // previous / next follow the list the card was opened from (comp set table, property index...), in its on-screen order
  let lastRow = null;
  const idOf = (el) => (el.dataset && el.dataset.pid) || (((el.getAttribute && el.getAttribute('onclick')) || '').match(/Detail\('([^']+)'/) || [])[1] || null;
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('#modal')) return;
    const row = e.target.closest && e.target.closest('[data-pid], [onclick*="Detail(\'"]');
    if (row && idOf(row)) lastRow = row;
  }, true);
  function rowList(pid) {
    if (!lastRow || !lastRow.isConnected) return null;
    const box = lastRow.closest('tbody, table, ul, ol') || (lastRow.tagName === 'TR' && lastRow.closest('[id^="view-"]')) || lastRow.parentElement; if (!box) return null;   // Dec 3: the row's own table (a comp set's page has several)
    const tag = lastRow.tagName;
    const ids = [];
    box.querySelectorAll(`${tag}[data-pid], ${tag}[onclick*="Detail('"]`).forEach((el) => {
      if (!el.getClientRects().length) return;   // hidden rows (filtered out) are skipped
      const id = idOf(el); if (id && !ids.includes(String(id))) ids.push(String(id));
    });
    return ids.includes(String(pid)) && ids.length > 1 ? ids : null;
  }
  function currentList(pid) {
    const fromRows = rowList(pid); if (fromRows) return fromRows;
    try { const ids = (typeof getFiltered === 'function' ? getFiltered() : []).map((x) => String(x.id)); if (ids.includes(String(pid))) return ids; } catch (e) { /* fall through */ }
    return [String(pid)];
  }
  function go(pid, replace) {
    const h = '#property/' + encodeURIComponent(pid) + (curTab && curTab !== 'overview' ? '/' + curTab : '');
    if (replace) history.replaceState(null, '', h); else { history.pushState(null, '', h); pushed = true; }
    route();
  }
  window.openPropertyPage = function (pid) {
    curTab = 'overview';
    list = currentList(pid);
    try { sessionStorage.setItem('wb_page_list', JSON.stringify(list)); } catch (e) { /* optional */ }
    go(String(pid), false);
  };
  window.wbPropBack = function () {
    if (pushed) { pushed = false; history.back(); return; }
    history.replaceState(null, '', location.pathname + location.search);
    route();
  };

  let tries = 0, savedY = 0;
  function route() {
    const m = location.hash.match(/^#property\/([^/]+)(?:\/\w+)?$/);
    const modal = modalEl(); if (!modal) return;
    if (m) {
      const pid = decodeURIComponent(m[1]);
      if (modal.classList.contains('prop-page') && modal.dataset.pid === pid && document.querySelector('#modal-content .pc-tabs')) return;   // tab change only
      modal.dataset.pid = pid;
      if (window.wbShellFit) window.wbShellFit();
      if (typeof RAW_DATA === 'undefined' || !RAW_DATA.length || typeof openDetail !== 'function') {   // opened from a link: wait for the market's data
        if (tries++ < 60) setTimeout(route, 250); return;
      }
      if (!list.length) { try { list = JSON.parse(sessionStorage.getItem('wb_page_list') || '[]'); } catch (e) { list = []; } if (!list.includes(pid)) list = currentList(pid); }
      // Dec 17: the page sits over the app; put the app (and its left menu) back at the top while it's open, restore on leaving
      if (!modal.classList.contains('prop-page')) { savedY = window.scrollY || 0; window.scrollTo(0, 0); }
      modal.classList.add('prop-page');
      openDetail(pid);
      modal.scrollTop = 0;
    } else if (modal.classList.contains('prop-page')) {
      modal.classList.remove('prop-page'); delete modal.dataset.pid; curTab = 'overview';
      origClose();
      const y = savedY; savedY = 0; if (y) requestAnimationFrame(() => window.scrollTo(0, y));
    }
  }
  // closing while on the page (Esc, a link that closes the card) leaves the page through the history too
  const origClose = window.closeModal;
  window.closeModal = function () {
    if (isPage() && /^#property\//.test(location.hash)) { window.wbPropBack(); return; }
    const m = modalEl(); if (m) m.classList.remove('prop-page');
    return origClose.apply(this, arguments);
  };
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  if (/^#property\//.test(location.hash)) route();
})();
