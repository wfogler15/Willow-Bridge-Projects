/* Willow Bridge Canopy: shared client.
   - One Supabase client for every page (publishable key: safe in public code; the database
     only serves rows to signed-in users on the approved list).
   - Email-link login gate, top navigation, paged reads, small helpers. */
(function () {
  const SB_URL = 'https://wmydniiakotcliraajaa.supabase.co';
  const SB_KEY = 'sb_publishable_FWrjAmI9VJZpXWJ5Q7AmFg_2zluUmIL';
  const PAGES = [
    { id: 'home', label: 'Overview', href: '' },
    { id: 'intel', label: 'Market Intel', href: 'intel/' },
    { id: 'scout', label: 'Site Scout', href: 'scout/' },
    { id: 'comps', label: 'Sale Comps', href: 'comps/' },
    { id: 'pipeline', label: 'Opportunities', href: 'pipeline/' },
    { id: 'dev', label: 'Radar', href: 'development/' },
  ];

  // Root of the v2 site, worked out from where this script was loaded.
  const scriptSrc = document.currentScript && document.currentScript.src;
  const ROOT = scriptSrc ? scriptSrc.replace(/shared\/wb\.js.*$/, '') : './';

  // One sign-in for every tab: the session lives under its plain key, read and written with the browser's own
  // storage methods captured here, before Site Scout and Market Intel re-scope localStorage for their own keys.
  const _sGet = Storage.prototype.getItem, _sSet = Storage.prototype.setItem, _sDel = Storage.prototype.removeItem;
  const authStorage = {
    getItem: (k) => { try { return _sGet.call(window.localStorage, k); } catch (e) { return null; } },
    setItem: (k, v) => { try { _sSet.call(window.localStorage, k, v); } catch (e) { /* private mode */ } },
    removeItem: (k) => { try { _sDel.call(window.localStorage, k); } catch (e) { /* private mode */ } },
  };
  const sb = window.supabase.createClient(SB_URL, SB_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
  });

  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function toast(msg, ms = 2600) {
    let t = $('.wb-toast');
    if (!t) { t = document.createElement('div'); t.className = 'wb-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms);
  }

  // Browser storage as it was before any tool page re-scopes it (Intel and Scout prefix their own keys),
  // so the market choice is shared by every tab.
  const _get = Storage.prototype.getItem, _set = Storage.prototype.setItem;
  const store = {
    get(k) { try { return _get.call(window.localStorage, 'wb:' + k); } catch (e) { return null; } },
    set(k, v) { try { _set.call(window.localStorage, 'wb:' + k, v); } catch (e) { /* private mode */ } },
  };

  // Shared chrome stylesheet, loaded once per page.
  (function chrome() {
    const add = (href) => { const abs = new URL(href, location.href).href; if ([...document.querySelectorAll('link[rel=stylesheet]')].some((l) => l.href === abs)) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); };
    add(ROOT + 'shared/wb-chrome.css?v=202612101944');
    // one favicon everywhere (the Canopy mark), unless a page brings its own
    if (!document.querySelector('link[rel~="icon"]')) { const i = document.createElement('link'); i.rel = 'icon'; i.href = ROOT + 'shared/wb-mark.png'; document.head.appendChild(i); }
  })();

  // ---------- market context shared across tabs ----------
  let MARKETS = [];   // [{id, label, short}]
  const shortName = (label, id) => String(label || id || '').split(',')[0];
  // One market for the whole app (Will, Dec 10 2026): the picker lives in the top ribbon and every tab follows it.
  // "All markets" is the default. Tools that work one market at a time (Site Scout, Market Intel) show the last
  // single market picked while the app is on All markets.
  let PAGE = 'home', SINGLE = false;
  const isMkt = (m) => MARKETS.some((x) => x.id === m);
  const valid = (m) => m === 'all' || isMkt(m);
  function chosen() { const g = store.get('market:global'); if (g && valid(g)) return g; const old = store.get('market:' + PAGE); return old && valid(old) ? old : 'all'; }
  function getMarket() {
    const g = chosen();
    if (!SINGLE) return g;
    if (g !== 'all') return g;
    const last = store.get('market:single'); return last && isMkt(last) ? last : (MARKETS[0] || {}).id;
  }
  function activeMarket() { return getMarket(); }
  function paintToggles() { paintMarketMenu(); }
  function showMarket(id) { if (SINGLE && isMkt(id)) store.set('market:single', id); paintMarketMenu(); }
  function setMarket(id) {
    if (!valid(id)) return;
    store.set('market:global', id); if (id !== 'all') store.set('market:single', id);
    paintMarketMenu(); paintStrip();
    window.dispatchEvent(new CustomEvent('wb:market', { detail: getMarket() }));
  }
  /** Kept for pages that still place their own picker: the ribbon's menu replaces it, so this returns an empty node. */
  function marketToggle() { const el = document.createElement('span'); el.className = 'wb-mkt-gone'; el.hidden = true; return el; }
  // ---------- ribbon market menu ----------
  const CHK = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5"/></svg>';
  const CHEV = '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4l2.5 2.5L7.5 4"/></svg>';
  function marketMenuHtml() {
    return `<div class="wb-mm"><button type="button" class="wb-mm-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Market"><span class="wb-mm-k">Market</span><span class="wb-mm-v"></span>${CHEV}</button>`
      + `<div class="wb-mm-pop" role="listbox" aria-label="Market" tabindex="-1"></div></div>`;
  }
  function paintMarketMenu() {
    const root = $('.wb-mm'); if (!root) return;
    const sel = chosen(), shown = getMarket();
    const name = (id) => id === 'all' ? 'All markets' : (MARKETS.find((m) => m.id === id) || {}).short || id;
    $('.wb-mm-v', root).textContent = SINGLE && sel === 'all' ? name(shown) : name(sel);
    const row = (id, label, sub) => `<button type="button" role="option" data-mkt="${esc(id)}" aria-selected="${id === sel}">${`<span class="ck">${id === sel ? CHK : ''}</span>`}<span class="nm">${esc(label)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</button>`;
    $('.wb-mm-pop', root).innerHTML = row('all', 'All markets', SINGLE ? 'This tool shows one at a time' : '')
      + '<div class="sep" role="presentation"></div>'
      + MARKETS.map((m) => row(m.id, m.short, m.state || '')).join('');
  }
  function wireMarketMenu(nav) {
    const root = $('.wb-mm', nav); if (!root) return;
    const btn = $('.wb-mm-btn', root), pop = $('.wb-mm-pop', root);
    const open = (on) => { root.classList.toggle('open', on); btn.setAttribute('aria-expanded', on); if (on) { const cur = $('[aria-selected="true"]', pop) || $('button', pop); cur && cur.focus(); } };
    btn.onclick = (e) => { e.stopPropagation(); open(!root.classList.contains('open')); };
    pop.onclick = (e) => { const b = e.target.closest('[data-mkt]'); if (!b) return; e.stopPropagation(); open(false); btn.focus(); if (b.dataset.mkt !== chosen()) setMarket(b.dataset.mkt); };
    pop.onkeydown = (e) => {
      const items = [...pop.querySelectorAll('[data-mkt]')], i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]; n && n.focus(); }
      else if (e.key === 'Escape') { open(false); btn.focus(); }
    };
    document.addEventListener('click', (e) => { if (!root.contains(e.target)) open(false); });
    paintMarketMenu();
  }
  const ICON = {
    strip: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M2 10V6M5 10V2M8 10V5M11 10V7"/></svg>',
  };

  function renderNav(active, user, opts) {
    if ($('.wb-nav')) return;
    PAGE = active; SINGLE = opts.marketMode === 'single';
    const nav = document.createElement('header');
    nav.className = 'wb-nav';
    const local = (user.email || '?').split('@')[0], parts = local.split(/[._-]/).filter(Boolean);
    const initials = (parts.length > 1 ? parts[0][0] + parts[1][0] : local.slice(0, 2)).toUpperCase();
    nav.innerHTML = `
      <a class="brand" href="${ROOT}"><img src="${ROOT}shared/wb-mark.png" alt=""><span>${esc(opts.brand || 'Willow Bridge Canopy')}</span></a>
      <nav>${PAGES.map((p) => `<a href="${ROOT}${p.href}" class="${p.id === active ? 'on' : ''}">${p.label}</a>`).join('')}</nav>
      <div class="right">
        ${marketMenuHtml()}

        <div class="me"><button type="button" aria-haspopup="true" title="${esc(user.email)}">${esc(initials)}</button>
          <div class="menu"><div class="who">Signed in as<br>${esc(user.email)}</div><button type="button" data-signout>Sign out</button></div></div>
      </div>`;
    // ?present=1 (demo mode): no links to the other tabs, no account chip, brand not clickable
    if (opts.present || new URLSearchParams(location.search).get('present') === '1') nav.classList.add('present');
    document.body.prepend(nav);
    const me = $('.me', nav), menu = $('.menu', me);
    $('button', me).onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); };
    document.addEventListener('click', () => menu.classList.remove('open'));
    $('[data-signout]', nav).onclick = async () => { await sb.auth.signOut(); location.reload(); };
    wireMarketMenu(nav);

    // the market snapshot drop-down was removed from the ribbon (Will, Dec 10 2026)
    // dense tools (Market intel) give the app bar's space back once you scroll; it returns at the top of the page or when the pointer touches the top edge
    if (opts.navAutoHide) {
      nav.classList.add('autohide');
      let peek = false;
      const sync = () => nav.classList.toggle('hid', window.scrollY > 60 && !peek && !nav.matches(':hover') && !$('.menu.open', nav) && !$('.wb-mm.open', nav) && !$('.wb-strip.drop.open'));
      window.addEventListener('scroll', sync, { passive: true });
      document.addEventListener('mousemove', (e) => { const p = e.clientY < 8 || (peek && e.clientY < 56); if (p !== peek) { peek = p; sync(); } }, { passive: true });
      nav.addEventListener('mouseleave', () => setTimeout(sync, 300));
    }
  }

  let STRIP = null, stripP = null;
  function loadStrip() {
    stripP = stripP || (async () => { try { STRIP = (await sb.schema('market').from('strip_summary').select('*')).data || []; } catch (e) { STRIP = []; } paintStrip(); return STRIP; })();
    return stripP;
  }

  /** The Midnight page band under the nav. o = {eyebrow, title, lede, actions, figs, tabs, compact} (HTML strings). */
  function band(o = {}) {
    let el = $('.wb-band');
    if (!el) {
      el = document.createElement('section'); el.className = 'wb-band';
      const after = $('.wb-strip') || $('.wb-nav');
      if (after) after.after(el); else document.body.prepend(el);
    }
    el.classList.toggle('compact', !!o.compact);
    el.innerHTML = `<div class="in"><div class="top"><div>${o.eyebrow ? `<div class="eyebrow">${o.eyebrow}</div>` : ''}<h1>${o.title || ''}</h1>${o.lede ? `<p class="lede">${o.lede}</p>` : ''}</div>`
      + `<div class="acts">${o.actions || ''}</div></div>${(Array.isArray(o.figs) ? o.figs : o.figs ? [o.figs] : []).map((f) => `<div class="figs"${o.figsCols ? ` style="grid-template-columns:${o.figsCols}"` : ''}>${f}</div>`).join('')}${o.tabs ? `<div class="tabs" role="tablist">${o.tabs}</div>` : ''}</div>`;
    return el;
  }
  const fig = (v, l, sub) => `<div class="fig"><div class="v">${v}${sub ? `<span>${sub}</span>` : ''}</div><div class="l">${l}</div></div>`;
  function paintStrip() {
    const el = $('.wb-strip'); if (!el || !STRIP) return;
    const cur = getMarket();
    const rows = MARKETS.map((m) => STRIP.find((r) => r.market_id === m.id)).filter(Boolean);
    el.style.setProperty('--n', rows.length || 1);
    const usd = (v) => v == null ? '—' : '$' + Math.round(+v).toLocaleString('en-US');
    el.innerHTML = rows.map((r) => `
      <div class="m${cur !== 'all' && cur !== r.market_id ? ' dim' : ''}">
        <div class="nm">${esc(shortName(r.label, r.market_id))}</div>
        <div><div class="v">$${(+r.asking_rent_psf).toFixed(2)}<span>${usd(r.asking_rent_mo)}/mo</span></div><div class="l">Asking rent per SF</div></div>
        <div><div class="v">${(+r.occupancy_pct).toFixed(1)}%</div><div class="l">Occupancy</div></div>
        <div><div class="v">${(+r.concessions_weeks).toFixed(1)} wks</div><div class="l">Concessions</div></div>
        <div><div class="v">${Math.round(+r.uc_units).toLocaleString('en-US')}</div><div class="l">Units under construction</div></div>
        <div><div class="v">${r.price_per_unit_24m ? '$' + Math.round(r.price_per_unit_24m / 1000) + 'K' : '—'}<span>${r.median_cap_24m ? (+r.median_cap_24m).toFixed(2) + '% cap' : ''}</span></div><div class="l">Sales per unit, 24 mo</div></div>
      </div>`).join('');
  }

  function loginScreen(message, isErr) {
    return new Promise(() => {
      const el = document.createElement('div');
      el.className = 'wb-login';
      el.innerHTML = `
        <div class="card">
          <img src="${ROOT}shared/wb-mark.png" alt="">
          <h1>Willow Bridge Canopy</h1>
          <p>Sign in with your Willow Bridge email and password, or leave the password blank to get a code by email.</p>
          <form id="wb-f1">
            <input class="input" type="email" name="email" required placeholder="you@willowbridgepc.com" autocomplete="email">
            <input class="input" type="password" name="password" placeholder="Password (leave blank to get an emailed code)" autocomplete="current-password">
            <button class="btn primary" type="submit">Sign in</button>
          </form>
          <form id="wb-f2" hidden>
            <input class="input" name="code" required inputmode="numeric" autocomplete="one-time-code" placeholder="Code from the email" pattern="[0-9]{6,10}">
            <button class="btn primary" type="submit">Sign in</button>
            <button class="btn" type="button" id="wb-back">Use a different email</button>
          </form>
          <div class="msg ${isErr ? 'err' : ''}">${message ? esc(message) : ''}</div>
        </div>`;
      document.body.appendChild(el);
      // Codes, not links: Outlook's link scanners open sign-in links before you can, which uses them up.
      const f1 = $('#wb-f1', el), f2 = $('#wb-f2', el), msg = $('.msg', el);
      let email = '';
      const say = (t, err) => { msg.className = 'msg' + (err ? ' err' : ''); msg.textContent = t; };
      const hashErr = new URLSearchParams(location.hash.slice(1)).get('error_description');
      if (hashErr && !message) say(hashErr.replace(/\+/g, ' ') + '. Use the code option below instead.', true);
      f1.onsubmit = async (e) => {
        e.preventDefault();
        email = f1.email.value.trim();
        const btn = $('button', f1); btn.disabled = true;
        if (f1.password.value) {
          const { error: pErr } = await sb.auth.signInWithPassword({ email, password: f1.password.value });
          btn.disabled = false;
          if (pErr) return say(pErr.message, true);
          history.replaceState(null, '', location.pathname + location.search);
          return location.reload();
        }
        const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
        btn.disabled = false;
        if (error) return say(error.message, true);
        f1.hidden = true; f2.hidden = false; f2.code.focus();
        say(`We emailed a code to ${email}. Enter it here; ignore any link in the email.`);
      };
      f2.onsubmit = async (e) => {
        e.preventDefault();
        const btn = $('button', f2); btn.disabled = true;
        const { error } = await sb.auth.verifyOtp({ email, token: f2.code.value.trim(), type: 'email' });
        btn.disabled = false;
        if (error) return say(error.message, true);
        history.replaceState(null, '', location.pathname + location.search);
        location.reload();
      };
      $('#wb-back', el).onclick = () => { f2.hidden = true; f1.hidden = false; say(''); };
    });
  }

  /** Call once per page. Resolves with {sb, user} only for signed-in, approved users. */
  async function ready(active, opts = {}) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return loginScreen();
    // Approved list check: the markets table only answers members.
    const { data, error } = await sb.schema('core').from('markets').select('id,label,active:config->active,center:config->center,state:config->>state').order('id');
    if (error || !data || data.length === 0) {
      await sb.auth.signOut();
      return loginScreen(`${session.user.email} isn't on the access list. Ask Will to add you.`, true);
    }
    MARKETS = data.filter((m) => m.active !== false).map((m) => ({ id: m.id, label: m.label, short: shortName(m.label, m.id), state: m.state || String(m.label || '').split(',').slice(1).join(',').trim(), center: Array.isArray(m.center) ? m.center : null }))
      .sort((x, y) => x.short.localeCompare(y.short));
    renderNav(active, session.user, opts);
    return { sb, user: session.user };
  }

  /** Read every row of a table, 1,000 at a time. build(q) can add filters/order. */
  async function fetchAll(schema, table, select = '*', build = (q) => q) {
    const out = []; const size = 1000;
    for (let from = 0; ; from += size) {
      const { data, error } = await build(sb.schema(schema).from(table).select(select)).range(from, from + size - 1);
      if (error) throw error;
      out.push(...data);
      if (data.length < size) break;
    }
    return out;
  }

  // formatting
  const fmt = {
    usd(v) { if (v == null || v === '') return '—'; const n = +v; if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`; return n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`; },
    usdFull(v) { return v == null || v === '' ? '—' : '$' + Math.round(+v).toLocaleString('en-US'); },
    psf(v) { return v == null || v === '' ? '—' : `$${(+v).toFixed(2)}`; },
    int(v) { return v == null || v === '' ? '—' : Math.round(+v).toLocaleString('en-US'); },
    ac(v) { return v == null || v === '' ? '—' : (+v).toFixed(2); },
    pct(v, d = 1) { return v == null || v === '' ? '—' : `${(+v).toFixed(d)}%`; },
    date(v) { if (!v) return '—'; const [y, m, d] = String(v).slice(0, 10).split('-'); return `${+m}/${+d}/${y.slice(2)}`; },
  };
  const median = (xs) => { const a = xs.filter((x) => x != null && !isNaN(x)).map(Number).sort((p, q) => p - q); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

  // ---------- property history: one asset over time (built, each time marketed, offers, each sale, development) ----------
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monYr = (d) => { if (!d) return ''; const [y, m] = String(d).slice(0, 10).split('-'); return `${MON[+m - 1] || ''} ${y}`; };
  let histOpener = null;
  function closeHistory() {
    const el = $('.wb-hist'); if (!el || el.hidden) return;
    el.hidden = true; window.removeEventListener('keydown', histKey, true);
    if (histOpener && histOpener.focus) histOpener.focus();
  }
  function histKey(e) { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); closeHistory(); } }
  /** Open the right-hand history drawer for a core.properties id. */
  async function propertyHistory(pid) {
    if (!pid) { toast('This record is not linked to a property yet'); return; }
    histOpener = document.activeElement;
    let el = $('.wb-hist');
    if (!el) {
      el = document.createElement('div'); el.className = 'wb-hist'; el.hidden = true;
      el.innerHTML = '<div class="wb-hist-veil" data-hclose></div><aside class="wb-hist-panel" role="dialog" aria-modal="true" aria-labelledby="wb-hist-t">'
        + '<header><div><div class="wbh-eyebrow">Property history</div><h2 id="wb-hist-t"></h2><p class="wbh-sub"></p></div><button type="button" class="wbh-x" data-hclose aria-label="Close property history">×</button></header>'
        + '<div class="wb-hist-body" tabindex="-1"></div></aside>';
      document.body.appendChild(el);
      el.addEventListener('click', (e) => { if (e.target.closest('[data-hclose]')) closeHistory(); });
    }
    const body = $('.wb-hist-body', el);
    $('#wb-hist-t', el).textContent = 'Loading…'; $('.wbh-sub', el).textContent = ''; body.innerHTML = '';
    el.hidden = false; window.addEventListener('keydown', histKey, true);
    setTimeout(() => $('.wbh-x', el).focus(), 0);
    const [pr, ev, sales] = await Promise.all([
      sb.schema('core').from('properties').select('id,name,address,city,state,units,year_built,owner,market_id,kind,attrs').eq('id', pid).maybeSingle(),
      sb.schema('core').from('property_events').select('*').eq('property_id', pid).order('on_date', { ascending: false }),
      sb.schema('comps').from('sale_comps').select('id,sale_date,sale_price,price_per_unit,cap_rate,cap_rate_t12,buyer').eq('property_id', pid).order('sale_date', { ascending: false }),
    ]);
    if (pr.error || !pr.data) { $('#wb-hist-t', el).textContent = 'Property history'; body.innerHTML = `<p class="wbh-empty">${esc((pr.error && pr.error.message) || 'Property not found.')}</p>`; return; }
    const p = pr.data, events = ev.data || [], S = (sales.data || []).filter((s) => s.sale_date);
    $('#wb-hist-t', el).textContent = p.name || p.address || 'Untitled property';
    $('.wbh-sub', el).textContent = [p.address && p.address !== p.name ? p.address : null, p.city, ((MARKETS.find((m) => m.id === p.market_id) || {}).short || null)].filter((v, i, a) => v && a.indexOf(v) === i).filter(Boolean).join(', ');
    const facts = [[p.units ? fmt.int(p.units) : null, 'Units'], [p.year_built || null, 'Built'], [p.owner || null, 'Owner' + (p.attrs && p.attrs.owner_since ? ` since ${monYr(p.attrs.owner_since)}` : '')]]
      .filter(([v]) => v != null && v !== '');
    const marketed = events.filter((e) => e.kind === 'marketed').length, pursued = events.filter((e) => e.kind === 'pursued').length;
    const last = S[0];
    let lastTxt = null;
    if (last) {
      const bits = [last.price_per_unit ? `${fmt.usd(last.price_per_unit)}/unit` : null,
        last.cap_rate_t12 != null ? `${(+last.cap_rate_t12).toFixed(2)}% cap on marketed T-12` : last.cap_rate != null ? `${(+last.cap_rate).toFixed(2)}% reported cap` : null].filter(Boolean);
      lastTxt = `last sale ${fmt.usd(last.sale_price)}${bits.length ? ` (${bits.join(', ')})` : ''} in ${monYr(last.sale_date)}`;
    }
    const times = (n) => (n === 1 ? 'once' : `${n} times`);
    const summary = [marketed ? `marketed ${times(marketed)}` : null, pursued ? `pursued as a site ${times(pursued)}` : null,
      S.length ? `sold ${times(S.length)}` : 'no sales on record', lastTxt].filter(Boolean).join(' · ');
    const href = (e) => e.ref_table === 'deal' ? `${ROOT}pipeline/?deal=${e.ref_id}&edit=1`
      : e.ref_table === 'sale_comp' ? `${ROOT}comps/?comp=${e.ref_id}`
      : e.ref_table === 'dev_project' ? `${ROOT}development/?id=${e.ref_id}` : null;
    const open = { deal: 'Open deal', sale_comp: 'Open comp', dev_project: 'Open case' };
    body.innerHTML = (facts.length ? `<dl class="wbh-facts">${facts.map(([v, l]) => `<div><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '')
      + `<p class="wbh-sum">${esc(summary.charAt(0).toUpperCase() + summary.slice(1))}.</p>`
      + (events.length ? `<ol class="wbh-tl">${events.map((e) => {
        const h = href(e);
        return `<li class="k-${esc(e.kind)}"><span class="wbh-d">${esc(e.kind === 'built' ? String(e.on_date || '').slice(0, 4) : monYr(e.on_date))}</span>`
          + `<div><b>${esc(e.title)}</b>${e.detail ? `<p>${esc(e.detail)}</p>` : ''}${h ? `<a href="${h}">${open[e.ref_table]}</a>` : ''}</div></li>`;
      }).join('')}</ol>` : '<p class="wbh-empty">Nothing on record for this property yet.</p>');
  }


  /* ---------- Mapbox roads and names over satellite (Radar, Opportunities) ----------
     Mapbox's own satellite is over the trial's limit, so imagery stays Esri; Mapbox supplies crisp
     vector roads and place names on top, the same look as the Market Intel map. If the token is
     missing or Mapbox refuses, the Esri road layer ("ref") stays on and nothing breaks. */
  let mbTokP = null;
  const mapboxToken = () => mbTokP || (mbTokP = (async () => {
    try { const { data } = await sb.schema('core').from('public_settings').select('value').eq('key', 'mapbox_token').maybeSingle(); return (data && data.value) || null; }
    catch (e) { return null; }
  })());
  async function mapboxLabels(map, opts = {}) {
    const tok = await mapboxToken(); if (!tok || !map) return false;
    const add = () => {
      try {
        if (map.getSource('mbst')) return;
        map.setGlyphs('https://api.mapbox.com/fonts/v1/mapbox/{fontstack}/{range}.pbf?access_token=' + tok);
        map.addSource('mbst', { type: 'vector', maxzoom: 16, attribution: '© Mapbox © OpenStreetMap',
          tiles: ['https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/{z}/{x}/{y}.vector.pbf?access_token=' + tok] });
        const before = opts.before && map.getLayer(opts.before) ? opts.before : undefined;
        const LBL = { 'text-color': '#ffffff', 'text-halo-color': 'rgba(10,8,25,.82)', 'text-halo-width': 1.4, 'text-halo-blur': 0.4 };
        const F = ['Open Sans Semibold', 'Arial Unicode MS Bold'];
        [
          { id: 'mb-roads', type: 'line', source: 'mbst', 'source-layer': 'road', filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false],
            paint: { 'line-color': 'rgba(255,255,255,.42)', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 13, 1.4, 16, 3] } },
          { id: 'mb-road-names', type: 'symbol', source: 'mbst', 'source-layer': 'road', minzoom: 12,
            filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'street'], true, false],
            layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': F, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 13], 'text-letter-spacing': 0.02 }, paint: LBL },
          { id: 'mb-poi', type: 'symbol', source: 'mbst', 'source-layer': 'poi_label', minzoom: 15, filter: ['<=', ['get', 'filterrank'], 2],
            layout: { 'text-field': ['get', 'name'], 'text-font': F, 'text-size': 11.5, 'text-max-width': 8 }, paint: { ...LBL, 'text-color': '#f3f0ff' } },
          { id: 'mb-places', type: 'symbol', source: 'mbst', 'source-layer': 'place_label', filter: ['match', ['get', 'class'], ['settlement', 'settlement_subdivision'], true, false],
            layout: { 'text-field': ['get', 'name'], 'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11, 13, 15],
              'text-transform': ['case', ['==', ['get', 'class'], 'settlement_subdivision'], 'uppercase', 'none'], 'text-letter-spacing': ['case', ['==', ['get', 'class'], 'settlement_subdivision'], 0.12, 0.01] }, paint: LBL },
        ].forEach((l) => map.addLayer(l, /symbol/.test(l.type) ? undefined : before));
        if (map.getLayer('ref')) map.setLayoutProperty('ref', 'visibility', 'none');
        let failed = false;
        map.on('error', (e) => {
          if (failed || !e || e.sourceId !== 'mbst') return; failed = true;
          ['mb-roads', 'mb-road-names', 'mb-poi', 'mb-places'].forEach((id) => { try { map.removeLayer(id); } catch (x) {} });
          if (map.getLayer('ref') && getBase() === 'hybrid') map.setLayoutProperty('ref', 'visibility', 'visible');
          console.warn('[mapbox] labels unavailable, back on Esri roads', e.error || e);
        });
      } catch (e) { console.warn('[mapbox] labels failed', e); }
    };
    /* isStyleLoaded() stays false while a page is updating its own GeoJSON, so a late token would wait for a
       'load' that already fired (Radar never got labels). Check the style itself instead. */
    if (map.style && map.style._loaded) add(); else map.once('load', add);
    return true;
  }

  /* ---------- One map control for Radar, Opportunities and Site Scout ----------
     Base map: Aerial (imagery), Hybrid (imagery + Mapbox roads and names), Streets (Mapbox Streets).
     Layer: Parcels (Denver and DFW from our tile files, Phoenix from Maricopa's tiles).
     The choice is shared by every map, so all three look the same. */
  const BASES = [['aerial', 'Aerial'], ['hybrid', 'Hybrid'], ['streets', 'Streets']];
  const R2 = 'https://pub-100561ec884a4d388d7f6e389d4c3a87.r2.dev/';
  const PARCEL_FILES = { den: R2 + 'frontrange.pmtiles?v=1', dfw: R2 + 'dfw.pmtiles?v=1' };
  const PHX_TILES = 'https://gis.mcassessor.maricopa.gov/arcgis/rest/services/ParcelOutline/MapServer/tile/{z}/{y}/{x}';
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const getBase = () => { const v = lsGet('wb:basemap', 'hybrid'); return BASES.some((b) => b[0] === v) ? v : 'hybrid'; };
  const setBase = (v) => { lsSet('wb:basemap', v); };
  let pmLib = null;
  const loadPm = () => pmLib || (pmLib = new Promise((res, rej) => {
    if (window.pmtiles) return res(window.pmtiles);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/pmtiles@3.0.6/dist/pmtiles.js';
    s.onload = () => res(window.pmtiles); s.onerror = rej; document.head.appendChild(s);
  }));
  function mapControls(map, opts = {}) {
    if (!map || map.__wbctl) return; map.__wbctl = true;
    const st = { base: getBase(), parcels: lsGet('wb:parcels', '0') === '1', mb: false, streetsReady: false };
    const vis = (id, on) => { try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); } catch (e) {} };
    const MB = ['mb-roads', 'mb-road-names', 'mb-poi', 'mb-places'];
    function apply() {
      const b = st.base, haveMb = MB.some((id) => map.getLayer(id));
      vis('img', b !== 'streets'); vis('streets', b === 'streets');
      MB.forEach((id) => vis(id, b === 'hybrid'));
      vis('ref', b === 'hybrid' && !haveMb);
      ['pc-fill', 'pc-case', 'pc-line', 'pc-phx'].forEach((id) => vis(id, st.parcels));
      box.querySelectorAll('[data-base]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.base === b)));
      const cb = box.querySelector('[data-parcels]'); if (cb) cb.checked = st.parcels;
      hint();
    }
    function hint() { const h = box.querySelector('.wbm-hint'); if (h) h.hidden = !(st.parcels && map.getZoom() < 13); }
    async function addStreets() {
      if (map.getSource('streets')) return;
      const tok = await mapboxToken();
      const tiles = tok ? ['https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/512/{z}/{x}/{y}@2x?access_token=' + tok]
        : ['https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png', 'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png'];
      try {
        map.addSource('streets', { type: 'raster', tiles, tileSize: tok ? 512 : 256, maxzoom: tok ? 22 : 20, attribution: tok ? '© Mapbox © OpenStreetMap' : '© OpenStreetMap © CARTO' });
        map.addLayer({ id: 'streets', type: 'raster', source: 'streets', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 200 } }, map.getLayer('ref') ? 'ref' : undefined);
      } catch (e) { console.warn('[map] streets', e); }
    }
    async function addParcels() {
      if (map.getSource('pc-phx')) return;
      const before = opts.before && map.getLayer(opts.before) ? opts.before : undefined;
      try {
        map.addSource('pc-phx', { type: 'raster', tiles: [PHX_TILES], tileSize: 256, minzoom: 13, maxzoom: 20, bounds: [-113.34, 32.5, -111.04, 34.05] });
        map.addLayer({ id: 'pc-phx', type: 'raster', source: 'pc-phx', minzoom: 13, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.9 } }, before);
      } catch (e) { console.warn('[map] phoenix parcels', e); }
      try {
        const pm = await loadPm();
        if (!window.__wbPmProto) { window.__wbPmProto = new pm.Protocol(); (window.maplibregl || {}).addProtocol && maplibregl.addProtocol('pmtiles', window.__wbPmProto.tile); }
        Object.entries(PARCEL_FILES).forEach(([k, u]) => map.addSource('pc-' + k, { type: 'vector', url: 'pmtiles://' + u }));
        const L = (id, type, paint, src) => ({ id: id + '-' + src, type, source: 'pc-' + src, 'source-layer': 'parcels', minzoom: 13, layout: { visibility: 'none' }, paint });
        Object.keys(PARCEL_FILES).forEach((k) => {
          map.addLayer(L('pc-fill', 'fill', { 'fill-color': '#FFD24A', 'fill-opacity': 0.05 }, k), before);
          map.addLayer(L('pc-case', 'line', { 'line-color': '#12101A', 'line-width': 2.6, 'line-opacity': 0.42 }, k), before);
          map.addLayer(L('pc-line', 'line', { 'line-color': '#FFD24A', 'line-width': 1.35 }, k), before);
        });
      } catch (e) { console.warn('[map] parcel tiles', e); }
    }
    const pcIds = () => (map.getStyle().layers || []).map((l) => l.id).filter((id) => /^pc-/.test(id));
    const _apply = apply;
    apply = function () { _apply(); pcIds().forEach((id) => vis(id, st.parcels)); };
    const box = document.createElement('div'); box.className = 'wbm' + (opts.mount ? ' wbm-in' : '');
    box.innerHTML = '<div class="wbm-h">Map</div><div class="wbm-seg" role="group" aria-label="Base map">'
      + BASES.map((b) => `<button type="button" data-base="${b[0]}" aria-pressed="false">${b[1]}</button>`).join('') + '</div>'
      + '<label class="wbm-l"><input type="checkbox" data-parcels> Parcels</label><div class="wbm-hint" hidden>Zoom in to see parcels</div>';
    const place = (n) => {
      const m = typeof opts.mount === 'string' ? document.querySelector(opts.mount) : opts.mount;
      if (m) { m.prepend(box); return; }
      if (opts.mount && n < 60) return requestAnimationFrame(() => place(n + 1));
      box.classList.remove('wbm-in'); map.getContainer().appendChild(box);
    };
    place(0);
    try { apply(); } catch (e) {}
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-base]'); if (!b) return;
      st.base = b.dataset.base; setBase(st.base);
      (st.base === 'streets' ? addStreets() : Promise.resolve()).then(apply);
    });
    box.addEventListener('change', (e) => {
      if (!e.target.matches('[data-parcels]')) return;
      st.parcels = e.target.checked; lsSet('wb:parcels', st.parcels ? '1' : '0');
      (st.parcels ? addParcels() : Promise.resolve()).then(apply);
    });
    map.on('zoomend', hint);
    const boot = async () => {
      if (st.base === 'streets') await addStreets();
      if (st.parcels) await addParcels();
      apply();
      /* Mapbox labels arrive late; re-apply so they follow the chosen base */
      let n = 0; const t = setInterval(() => { apply(); if (++n > 20 || MB.some((id) => map.getLayer(id))) { clearInterval(t); apply(); } }, 500);
    };
    if (map.style && map.style._loaded) boot(); else map.once('load', boot);
  }

  window.WB = { sb, ready, band, marketToggle, fig, strip: () => loadStrip(), propertyHistory, closeHistory, marketLabel: (id) => (MARKETS.find((m) => m.id === id) || {}).short || (id ? id[0].toUpperCase() + id.slice(1) : id),
    marketCenter: (id) => (MARKETS.find((m) => m.id === id) || {}).center || null, fetchAll, toast, esc, fmt, median, ROOT, SB_URL, getMarket, setMarket, activeMarket, showMarket, mapboxToken, mapboxLabels, mapControls, getBase, setBase, get markets() { return MARKETS; } };
})();
