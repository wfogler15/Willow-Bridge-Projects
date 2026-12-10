/* Market Intel Demo's own copy of v2/shared/wb.js (copied Nov 20 2026) so Canopy changes never reach the Demo. Edit this one for the Demo. */
/* Willow Bridge Canopy: shared client.
   - One Supabase client for every page (publishable key: safe in public code; the database
     only serves rows to signed-in users on the approved list).
   - Email-link login gate, top navigation, paged reads, small helpers. */
(function () {
  const SB_URL = 'https://wmydniiakotcliraajaa.supabase.co';
  const SB_KEY = 'sb_publishable_FWrjAmI9VJZpXWJ5Q7AmFg_2zluUmIL';
  const PAGES = [];   // Demo copy: no links to Canopy's tools (Opportunities, Radar, Site Scout…)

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
    add(ROOT + 'shared/wb-chrome.css?v=202612100001');
    // one favicon everywhere (the Canopy mark), unless a page brings its own
    if (!document.querySelector('link[rel~="icon"]')) { const i = document.createElement('link'); i.rel = 'icon'; i.href = ROOT + 'shared/wb-mark.png'; document.head.appendChild(i); }
  })();

  // ---------- market context shared across tabs ----------
  let MARKETS = []; let ACCESS = [];   // [{id, label, short}]
  const shortName = (label, id) => String(label || id || '').split(',')[0];
  // Each tab keeps its own market (no app-wide switch). The toggle is a small segmented control a page places where it wants.
  let PAGE = 'home', SINGLE = false;
  const valid = (m) => m === 'all' ? !SINGLE : MARKETS.some((x) => x.id === m);
  function getMarket() { const m = store.get('market:' + PAGE); return m && valid(m) ? m : (SINGLE ? (MARKETS[0] || {}).id : 'all'); }
  function activeMarket() { return getMarket(); }
  function paintToggles(id) { document.querySelectorAll('select.wb-mkt').forEach((s) => { if ([...s.options].some((o) => o.value === id)) s.value = id; }); }
  function showMarket(id) { paintToggles(id); }
  function setMarket(id) {
    if (!valid(id)) return;
    store.set('market:' + PAGE, id); paintToggles(id); paintStrip();
    window.dispatchEvent(new CustomEvent('wb:market', { detail: id }));
  }
  /** The market picker: a drop-down fed by core.markets (All + every active market; no All on single-market tabs).
      New markets appear here as soon as they're added to core.markets. Returns the element; the page puts it where it fits. */
  function marketToggle() {
    const el = document.createElement('select'); el.className = 'wb-mkt'; el.setAttribute('aria-label', 'Market'); el.title = 'Market';
    const cur = getMarket();
    const opts = (SINGLE ? [] : [{ id: 'all', short: 'All markets' }]).concat(MARKETS.length ? MARKETS : [{ id: 'denver', short: 'Denver' }, { id: 'phoenix', short: 'Phoenix' }]);
    el.innerHTML = opts.map((m) => `<option value="${esc(m.id)}"${m.id === cur ? ' selected' : ''}>${esc(m.short)}</option>`).join('');
    el.addEventListener('change', () => { if (el.value !== getMarket()) setMarket(el.value); });
    return el;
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

    // market strip: inline on Overview, a drop-down sheet on the tools
    const strip = document.createElement('section');
    strip.className = 'wb-strip drop';
    strip.setAttribute('aria-label', 'Market snapshot');
    nav.after(strip);
    const btn = $('.strip-btn', nav);
    if (btn) {
      btn.onclick = (e) => { e.stopPropagation(); const open = !strip.classList.contains('open'); strip.classList.toggle('open', open); btn.setAttribute('aria-pressed', open); };
      document.addEventListener('click', (e) => { if (!strip.contains(e.target)) { strip.classList.remove('open'); btn.setAttribute('aria-pressed', 'false'); } });
    }
    // (the Market snapshot button and its strip were removed from the demo)
    // dense tools (Market intel) give the app bar's space back once you scroll; it returns at the top of the page or when the pointer touches the top edge
    if (opts.navAutoHide) {
      nav.classList.add('autohide');
      let peek = false;
      const sync = () => nav.classList.toggle('hid', window.scrollY > 60 && !peek && !nav.matches(':hover') && !$('.menu.open', nav) && !$('.wb-strip.drop.open'));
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
    if (o.market !== false) el.querySelector('.acts').prepend(marketToggle());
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
          <h1>Willow Bridge Market Intel</h1>
          <p id="wb-step">Enter your Willow Bridge email and we'll send you a sign-in code.</p>
          <form id="wb-f1">
            <input class="input" type="email" name="email" required placeholder="you@willowbridgepc.com" autocomplete="email">
            <button class="btn primary" type="submit">Email me a code</button>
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
        const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
        btn.disabled = false;
        // the database refuses logins for emails not on the access list (Settings → People and access)
        if (error) return say(/saving new user|NOT_ON_ACCESS_LIST/i.test(error.message) ? 'This email doesn’t have access yet. Ask Will Fogler to add you.' : error.message, true);
        f1.hidden = true; f2.hidden = false; f2.code.focus();
        $('#wb-step', el).textContent = `We sent a code to ${email}. Enter it below to sign in.`;
        say('Check your junk folder if it isn’t there in a minute.');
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
      $('#wb-back', el).onclick = () => { f2.hidden = true; f1.hidden = false; $('#wb-step', el).textContent = 'Enter your Willow Bridge email and we\'ll send you a sign-in code.'; say(''); };
    });
  }

  /** Call once per page. Resolves with {sb, user} only for signed-in, approved users. */
  async function ready(active, opts = {}) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return loginScreen();
    // Approved list check (Demo): on the access list = at least one row in core.market_access (RLS returns only your own).
    // A person can be on the list before their market exists (granted a market that hasn't been uploaded yet).
    const { data: acc, error: aErr } = await sb.schema('core').from('market_access').select('market_id,role');
    if (aErr || !acc || acc.length === 0) {
      await sb.auth.signOut();
      return loginScreen(`${session.user.email} isn't on the access list. Ask Will to add you.`, true);
    }
    const { data } = await sb.schema('core').from('markets').select('id,label,active:config->active,center:config->center').order('id');
    ACCESS = acc;
    MARKETS = (data || []).filter((m) => m.active !== false).map((m) => ({ id: m.id, label: m.label, short: shortName(m.label, m.id), center: Array.isArray(m.center) ? m.center : null }));
    renderNav(active, session.user, opts);
    return { sb, user: session.user };
  }

  /** Read every row of a table, 1,000 at a time. build(q) can add filters/order. */
  async function fetchAll(schema, table, select = '*', build = (q) => q) {
    // first page also returns the row count, then the remaining pages load side by side instead of one after another
    const size = 1000;
    const first = await build(sb.schema(schema).from(table).select(select, { count: 'exact' })).range(0, size - 1);
    if (first.error) throw first.error;
    const out = [...first.data];
    if (first.data.length < size) return out;
    if (typeof first.count === 'number') {
      const pages = [];
      for (let from = size; from < first.count; from += size) pages.push(build(sb.schema(schema).from(table).select(select)).range(from, from + size - 1));
      for (const r of await Promise.all(pages)) { if (r.error) throw r.error; out.push(...r.data); }
      return out;
    }
    for (let from = size; ; from += size) {   // no count available: page one after another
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
    const [pr, ev, sales, notes] = await Promise.all([
      sb.schema('core').from('properties').select('id,name,address,city,state,units,year_built,owner,market_id,kind,attrs,avg_unit_sf').eq('id', pid).maybeSingle(),
      // Demo: only the building and its sales; Canopy deals (Opportunities) and Radar cases stay out
      sb.schema('core').from('property_events').select('*').eq('property_id', pid).in('ref_table', ['property', 'sale_comp']).order('on_date', { ascending: false }),
      sb.schema('comps').from('sale_comps').select('id,sale_date,sale_price,price_per_unit,cap_rate,cap_rate_t12,buyer').eq('property_id', pid).order('sale_date', { ascending: false }),
      sb.schema('core').from('property_notes').select('on_date,kind,detail,source_url,amount,party').eq('property_id', pid),
    ]);
    if (pr.error || !pr.data) { $('#wb-hist-t', el).textContent = 'Property history'; body.innerHTML = `<p class="wbh-empty">${esc((pr.error && pr.error.message) || 'Property not found.')}</p>`; return; }
    const NL = { refinance: 'Refinance', sale: 'Sale', recap: 'Recapitalization', ownership: 'Ownership change', management: 'Management change', construction: 'Construction', other: 'Event' };
    const PL = { refinance: 'Lender', sale: 'Buyer', recap: 'Equity partner', ownership: 'New owner', management: 'New manager', construction: 'Lender', other: '' };
    const big = (v) => (v >= 1e6 ? '$' + (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : '$' + Math.round(v).toLocaleString('en-US'));
    const sfTot = pr.data && pr.data.units && pr.data.avg_unit_sf ? pr.data.units * pr.data.avg_unit_sf : null;
    const hand = ((notes && notes.data) || []).map((n) => {
      const a = n.amount ? +n.amount : null, u = pr.data && pr.data.units;
      const bits = [a ? big(a) : null, a && u ? big(a / u) + '/unit' : null, a && sfTot ? '$' + Math.round(a / sfTot) + '/SF' : null, n.party ? (PL[n.kind] ? PL[n.kind] + ': ' : '') + n.party : null, n.detail || null];
      return { on_date: n.on_date, kind: 'note', title: NL[n.kind] || 'Event', detail: bits.filter(Boolean).join(' · '), url: n.source_url };
    });
    const p = pr.data, events = (ev.data || []).concat(hand).sort((a, b) => String(b.on_date || '').localeCompare(String(a.on_date || ''))), S = (sales.data || []).filter((s) => s.sale_date);
    $('#wb-hist-t', el).textContent = p.name || p.address || 'Untitled property';
    $('.wbh-sub', el).textContent = [p.address && p.address !== p.name ? p.address : null, p.city, ((MARKETS.find((m) => m.id === p.market_id) || {}).short || null)].filter((v, i, a) => v && a.indexOf(v) === i).filter(Boolean).join(', ');
    const facts = [[p.units ? fmt.int(p.units) : null, 'Units'], [p.year_built || null, 'Built'], [p.owner || null, 'Owner' + (p.attrs && p.attrs.owner_since ? ` since ${monYr(p.attrs.owner_since)}` : '')]]
      .filter(([v]) => v != null && v !== '');
    const last = S[0];
    let lastTxt = null;
    if (last) {
      const bits = [last.price_per_unit ? `${fmt.usd(last.price_per_unit)}/unit` : null,
        last.cap_rate_t12 != null ? `${(+last.cap_rate_t12).toFixed(2)}% cap on marketed T-12` : last.cap_rate != null ? `${(+last.cap_rate).toFixed(2)}% reported cap` : null].filter(Boolean);
      lastTxt = `last sale ${fmt.usd(last.sale_price)}${bits.length ? ` (${bits.join(', ')})` : ''} in ${monYr(last.sale_date)}`;
    }
    const times = (n) => (n === 1 ? 'once' : `${n} times`);
    const summary = [S.length ? `sold ${times(S.length)}` : 'no sales on record', lastTxt].filter(Boolean).join(' · ');
    body.innerHTML = (facts.length ? `<dl class="wbh-facts">${facts.map(([v, l]) => `<div><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '')
      + `<p class="wbh-sum">${esc(summary.charAt(0).toUpperCase() + summary.slice(1))}.</p>`
      + (events.length ? `<ol class="wbh-tl">${events.map((e) => {
        return `<li class="k-${esc(e.kind)}"><span class="wbh-d">${esc(e.kind === 'built' ? String(e.on_date || '').slice(0, 4) : monYr(e.on_date))}</span>`
          + `<div><b>${esc(e.title)}</b>${e.detail ? `<p>${esc(e.detail)}</p>` : ''}${e.url ? `<p><a href="${esc(e.url)}" target="_blank" rel="noopener">Source</a></p>` : ''}</div></li>`;
      }).join('')}</ol>` : '<p class="wbh-empty">Nothing on record for this property yet.</p>');
  }

  window.WB = { sb, ready, band, marketToggle, fig, strip: () => loadStrip(), propertyHistory, closeHistory, marketLabel: (id) => (MARKETS.find((m) => m.id === id) || {}).short || (id ? id[0].toUpperCase() + id.slice(1) : id),
    get access() { return ACCESS; }, marketCenter: (id) => (MARKETS.find((m) => m.id === id) || {}).center || null, fetchAll, toast, esc, fmt, median, ROOT, SB_URL, getMarket, setMarket, activeMarket, showMarket, get markets() { return MARKETS; } };
})();
