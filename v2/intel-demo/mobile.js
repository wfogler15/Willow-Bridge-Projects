/* Phone shell (Dec 10): hamburger + drawer for the left rail, five-tab bar at the bottom. CSS in mobile.css (max-width 760px). */
(function () {
  const TABS = [
    ['overview', 'Overview', '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'],
    ['submarkets', 'Map', '<path d="M3 6l6-2.5 6 2.5 6-2.5v14.5l-6 2.5-6-2.5-6 2.5z"/><path d="M9 3.5v14.5M15 6v14.5"/>'],
    ['compsets', 'Comp sets', '<rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7M14 17.5h7"/>'],
    ['salecomps', 'Sale comps', '<path d="M12.5 3.5h7v7l-9 9-7-7z"/><circle cx="16" cy="7.5" r="1.3"/>'],
    ['__more', 'More', '<path d="M4 7h16M4 12h16M4 17h16"/>'],
  ];
  const $ = (s, r = document) => r.querySelector(s);
  const mq = window.matchMedia('(max-width: 760px)');
  const html = document.documentElement;
  const open = (on) => { html.classList.toggle('wbm-drawer', on); };
  let bar = null;

  function railTab(v) { return document.querySelector(`.wbi-rail .tab[data-view="${v}"], .sidebar .tab[data-view="${v}"], .tabs .tab[data-view="${v}"]`); }
  function sync() {
    if (!bar) return;
    const act = document.querySelector('.wbi-rail .tab.active, .tabs .tab.active');
    const v = act ? act.dataset.view : 'overview';
    const propOpen = !!document.querySelector('#modal.prop-page');
    bar.querySelectorAll('button').forEach((b) => { const k = b.dataset.v; b.classList.toggle('on', !propOpen && (k === v || (k === '__more' && !TABS.some((t) => t[0] === v)))); });
  }
  function build() {
    const nav = $('.wb-nav'), side = $('.app > .sidebar');
    if (!nav || !side || !$('.wbi-rail')) return false;
    if (!$('.wbm-burger')) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'wbm-burger'; b.setAttribute('aria-label', 'Menu');
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
      b.onclick = (e) => { e.stopPropagation(); open(!html.classList.contains('wbm-drawer')); };
      nav.prepend(b);
      const s = document.createElement('div'); s.className = 'wbm-scrim'; s.onclick = () => open(false); document.body.appendChild(s);
      // picking a view in the drawer closes it
      side.addEventListener('click', (e) => { if (mq.matches && e.target.closest('.tab[data-view]')) setTimeout(() => open(false), 60); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
    }
    // app bar title on the phone; search folds into an icon that opens full width
    const brand = nav.querySelector('.brand');
    if (brand && !brand.querySelector('.wbm-title')) brand.insertAdjacentHTML('beforeend', '<span class="wbm-title"><small>Willow Bridge</small>Market Intel</span>');
    const sbox = nav.querySelector('.wbs-search');
    if (sbox && !sbox.__wbm) {
      sbox.__wbm = true;
      const inp = sbox.querySelector('input');
      sbox.addEventListener('click', () => { if (mq.matches && !html.classList.contains('wbm-search')) { html.classList.add('wbm-search'); setTimeout(() => inp && inp.focus(), 30); } });
      if (inp) inp.addEventListener('blur', () => setTimeout(() => { if (!inp.value) html.classList.remove('wbm-search'); }, 150));
      const x = document.createElement('button'); x.type = 'button'; x.className = 'wbm-sx'; x.setAttribute('aria-label', 'Close search'); x.textContent = 'Cancel';
      x.onclick = (e) => { e.stopPropagation(); if (inp) { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.blur(); } html.classList.remove('wbm-search'); };
      sbox.appendChild(x);
    }
    if (!bar) {
      bar = document.createElement('nav'); bar.className = 'wbm-tabs'; bar.setAttribute('aria-label', 'Main views');
      bar.innerHTML = TABS.map(([v, l, ic]) => `<button type="button" data-v="${v}"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg><span>${l}</span></button>`).join('');
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.v === '__more') { open(true); return; }
        const t = railTab(b.dataset.v); if (t) t.click();
        window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
        setTimeout(sync, 50);
      });
      document.body.appendChild(bar);
      const mo = new MutationObserver(sync);
      document.querySelectorAll('.wbi-rail .tab').forEach((t) => mo.observe(t, { attributes: true, attributeFilter: ['class'] }));
      const m = document.getElementById('modal'); if (m) mo.observe(m, { attributes: true, attributeFilter: ['class'] });
    }
    // phone: tapping a property goes straight to its full page (one scroll), not the pop-up card
    if (!window.__wbmOpen && typeof window.openDetail === 'function' && typeof window.openPropertyPage === 'function') {
      const orig = window.openDetail;
      window.__wbmOpen = true;
      window.openDetail = function (id) {
        const m = document.getElementById('modal');
        if (mq.matches && !(m && m.classList.contains('prop-page')) && !/^#property\//.test(location.hash)) { open(false); return window.openPropertyPage(id); }
        return orig.apply(this, arguments);
      };
    }
    sync();
    if (window.wbShellFit) window.wbShellFit();
    return true;
  }
  // no export / download buttons on the phone: anything labelled that way is hidden (desktop keeps them)
  const EXP = /^\s*[↓⤓⬇]?\s*(export|download)\b/i;
  function hideExports(root) {
    if (!mq.matches) return;
    (root || document).querySelectorAll('button, a[role="button"], a.btn, a[download]').forEach((b) => { if (!b.classList.contains('wbm-hide') && EXP.test(b.textContent || '')) b.classList.add('wbm-hide'); });
  }
  new MutationObserver(() => { clearTimeout(hideExports.t); hideExports.t = setTimeout(() => hideExports(), 120); }).observe(document.documentElement, { childList: true, subtree: true });

  // swipe a bottom sheet down to close it
  const SHEETS = '#modal:not(.prop-page) > #modal-content, #sc-modal > #sc-modal-content, #cp-modal > .modal, #cm-modal > .modal, .yx-modal > .yx-modal-card, .csx-modal > *';
  let drag = null;
  document.addEventListener('touchstart', (e) => {
    if (!mq.matches) return;
    const sh = e.target.closest && e.target.closest(SHEETS); if (!sh || sh.scrollTop > 0) return;
    const y = e.touches[0].clientY, top = sh.getBoundingClientRect().top;
    if (y - top > 90) return;   // only from the top strip (grab bar and header)
    drag = { sh, y0: y, dy: 0 }; sh.classList.add('wbm-drag');
  }, { passive: true });
  document.addEventListener('touchmove', (e) => { if (!drag) return; drag.dy = Math.max(0, e.touches[0].clientY - drag.y0); drag.sh.style.transform = `translateY(${drag.dy}px)`; }, { passive: true });
  document.addEventListener('touchend', () => {
    if (!drag) return; const { sh, dy } = drag; drag = null; sh.classList.remove('wbm-drag');
    if (dy > 110) {
      const box = sh.parentElement;
      const x = sh.querySelector('.modal-close, .yx-modal-x, .csx-x, [data-close], [aria-label="Close"]');
      sh.style.transform = '';
      if (box && box.id === 'modal' && typeof closeModal === 'function') closeModal();
      else if (box && box.id === 'sc-modal' && typeof closeSaleCompModal === 'function') closeSaleCompModal();
      else if (x) x.click(); else if (box) box.click();
    } else { sh.style.transition = 'transform .2s'; sh.style.transform = ''; setTimeout(() => { sh.style.transition = ''; }, 220); }
  });

  let n = 0; (function wait() { if (build() || ++n > 120) return; setTimeout(wait, 250); })();
  mq.addEventListener ? mq.addEventListener('change', () => { open(false); if (window.wbShellFit) window.wbShellFit(); }) : null;
})();
