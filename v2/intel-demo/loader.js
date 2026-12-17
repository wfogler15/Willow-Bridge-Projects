/* Market Intel loader: sign in, pull the chosen market from Supabase, then start the dashboard (app.js). */
(function () {
  // 1) Private storage. The old dashboards share this web address and their browser caches;
  //    the dashboard re-pushes cached records on start, so v2 keeps its own namespaced copy.
  // Demo: read-only for the old sync layer, and one browser-storage namespace PER MARKET (the old cache is not market-aware, so Phoenix used to show Denver's comps)
  window.__WB_DEMO_READONLY = true;
  const PFX = () => 'wbv2:intel-demo:' + (new URLSearchParams(location.search).get('market') || 'denver') + ':';
  const proto = Storage.prototype, get = proto.getItem, set = proto.setItem, del = proto.removeItem;
  proto.getItem = function (k) { return get.call(this, k === 'wb_dashboard_theme' ? k : PFX() + k); };
  proto.setItem = function (k, v) { return set.call(this, k === 'wb_dashboard_theme' ? k : PFX() + k, v); };
  proto.removeItem = function (k) { return del.call(this, k === 'wb_dashboard_theme' ? k : PFX() + k); };

  // 2) The dashboard hooks window 'load' in a couple of places; it starts after load has fired, so replay those.
  const addEv = window.addEventListener.bind(window);
  window.addEventListener = function (type, fn, opts) {
    if (type === 'load' && document.readyState === 'complete') { setTimeout(fn, 0); return; }
    return addEv(type, fn, opts);
  };

  let MARKETS = {}, MARKET_STATE = {}, MARKET_REGION = {};
  const STATE_NAMES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
  const stateName = (id) => { const s = (MARKET_STATE[id] || '').trim(); return STATE_NAMES[s.toUpperCase()] || s; };
  // Switch markets from Settings: remember the choice, reload with that market's data
  window.wbSwitchMarket = function (id) {
    if (!id || id === (window.__WBD && window.__WBD.market)) return;
    localStorage.setItem('market', id);
    if (window.WB && WB.getMarket() !== id) WB.setMarket(id);   // keep this tab's market toggle in step
    // show the loading mark straight away so the old market doesn't sit on screen while the next one loads
    try { overlay.innerHTML = `<div class="wbl" role="status" aria-live="polite"><div class="wbl-mark"><img src="shared/wb-mark.png" alt=""><i></i></div><div class="wbl-t">Loading ${(MARKETS && MARKETS[id]) || id}</div></div>`; document.body.appendChild(overlay); } catch (e) {}
    const u = new URL(location.href); u.searchParams.set('market', id); location.href = u.toString();
  };
  const overlay = document.createElement('div');
  overlay.id = 'wb-intel-loading';
  overlay.style.cssText = 'position:fixed;inset:48px 0 0 0;z-index:9000;display:grid;place-items:center;background:var(--cloud,#FBFBF9);font:15px/1.4 Aptos,Inter,Arial,sans-serif;color:#1D1247';

  async function boot() {
    const { sb, user } = await WB.ready('intel', { marketMode: 'single', navAutoHide: false, present: true, brand: 'Willow Bridge Market Intel · Demo' });
    window.__WB_SALE_SCOPE = true;   // Sale Comps view uses the same scope as the Canopy Sale Comps page
    // active markets drive the Settings picker; adding a market = a row in core.markets with config.active = true + its data
    const { data: mlist, error: mErr } = await sb.schema('core').from('markets').select('id,label,title,active:config->active,state:config->>state,region:config->>region').order('id');
    if (mErr) throw mErr;
    const markets = (mlist || []).filter((m) => m.active === true);
    // a market they edit hasn't been uploaded yet (e.g. a new region's analyst): start at the upload page (once per visit)
    const acc = WB.access || [];
    const isAdm = acc.some((a) => a.market_id === '*' && a.role === 'admin');
    const pendingMine = acc.filter((a) => a.market_id !== '*' && a.role !== 'view' && !markets.some((m) => m.id === a.market_id));
    // everyone gets the same start: the Markets home page (uploading a market is in its Settings → Data)
    if (!markets.length || !new URLSearchParams(location.search).get('market')) { location.replace('home.html'); return; }
    const myEdit = acc.find((a) => a.market_id !== '*' && a.role !== 'view' && markets.some((m) => m.id === a.market_id));
    MARKETS = Object.fromEntries(markets.map((m) => [m.id, (m.label || m.id).split(',')[0]]));
    MARKET_REGION = Object.fromEntries(markets.map((m) => [m.id, m.region || '']));
    MARKET_STATE = Object.fromEntries(markets.map((m) => [m.id, m.state || ((m.label || '').split(',')[1] || '').trim()]));
    const q = new URLSearchParams(location.search);
    const shared = WB.getMarket();
    // people who cover more than one market start on the All markets page; a link with ?market= (or a single-market person) goes straight in
    const mine = markets.filter((m) => acc.some((a) => a.market_id === '*' || a.market_id === m.id));
    window.__WB_MULTI = mine.length > 1;
    try { if (window.__WB_MULTI) localStorage.setItem('wb_home_multi', '1'); else localStorage.removeItem('wb_home_multi'); } catch (e) {}
    let market = q.get('market') || (myEdit && myEdit.market_id) || 'denver';   // regional people open on the market they edit   // Demo: the URL decides (keeps the per-market storage namespace in step)
    if (!MARKETS[market]) market = markets.length ? markets.find((m) => m.id === 'denver')?.id || markets[0].id : 'denver';
    localStorage.setItem('market', market);
    WB.showMarket(market);
    overlay.innerHTML = `<div class="wbl" role="status" aria-live="polite"><div class="wbl-mark"><img src="shared/wb-mark.png" alt=""><i></i></div><div class="wbl-t">Loading ${MARKETS[market]}</div></div>`;
    document.body.appendChild(overlay);

    const t0 = performance.now();
    const [mrow, props, rp, trends, lifeSales] = await Promise.all([
      sb.schema('core').from('markets').select('*').eq('id', market).single(),
      WB.fetchAll('core', 'properties', '*', (x) => x.eq('market_id', market).neq('kind', 'land').order('costar_id')),
      WB.fetchAll('market', 'rp_property_data', 'realpage_id,data', (x) => x.eq('market_id', market).order('realpage_id')),
      WB.fetchAll('market', 'rp_trends', 'geography,data', (x) => x.eq('market_id', market)),
      // the same building over time: each recorded sale (Sale Comps). Canopy deals never load here.
      WB.fetchAll('comps', 'sale_comps', 'property_id,sale_date,sale_price,price_per_unit,cap_rate,cap_rate_t12,buyer', (x) => x.eq('market_id', market).eq('comp_type', 'investment').not('property_id', 'is', null)).catch(() => []),
    ]);
    if (mrow.error) throw mrow.error;
    const cfg = mrow.data.config || {};

    // CoStar records back into the shape the dashboard was built on
    const propByCostar = {}, costarByProp = {}, customProps = new Set();
    const RAW_DATA = [];
    for (const p of props) {
      if (p.source !== 'costar') {   // custom properties arrive through the dashboard's own custom-property sync
        customProps.add(p.id);
        const lid = (p.attrs && p.attrs.legacy_id) || p.id;
        propByCostar[lid] = p.id; costarByProp[p.id] = lid;
        continue;
      }
      propByCostar[p.costar_id] = p.id; costarByProp[p.id] = p.costar_id;
      RAW_DATA.push({
        ...p.attrs,
        id: p.costar_id, address: p.address, name: p.name, units: p.units, starRating: p.star_rating, class: p.class,
        status: p.status, submarket: p.costar_submarket, city: p.city, state: p.state, zip: p.zip, avgUnitSF: p.avg_unit_sf,
        monthBuilt: p.month_built, yearBuilt: p.year_built, stories: p.stories, developer: p.developer, lat: p.lat, lng: p.lng,
        owner: p.owner, propertyManager: p.manager, style: p.style, acreage: p.acres, landAreaSF: p.land_sf,
        market: (p.attrs && p.attrs.market) || mrow.data.label,
      });
      // The dashboard's convention (from the original Phoenix data): pipeline rows carry status 'Under Construction' and
      // pipelineStage 'UC' or 'Planned'. Uploaded markets (Denver, Fort Lauderdale…) keep CoStar's own status, so
      // Proposed / Final Planning rows need the same tag, or they count as under construction and show on the map.
      const last = RAW_DATA[RAW_DATA.length - 1];
      if (!last.pipelineStage && /propos|plann/i.test(p.status || '')) { last.status = 'Under Construction'; last.pipelineStage = 'Planned'; last.costarStatus = p.status; }
      else if (!last.pipelineStage && /under/i.test(p.status || '')) last.pipelineStage = 'UC';
    }
    // per-property lifecycle, keyed by core.properties id: last recorded sale
    const history = {};
    const H = (id) => (history[id] = history[id] || { sales: 0, lastSale: null });
    for (const c of lifeSales) { if (!c.sale_date) continue; const h = H(c.property_id); h.sales++; if (!h.lastSale || c.sale_date > h.lastSale.sale_date) h.lastSale = c; }
    window.__WBD = {
      market, label: mrow.data.label, title: cfg.title || mrow.data.title, msa_label: cfg.msa_label || cfg.title,
      center: cfg.center || [39.74, -104.99], asOf: cfg.as_of || null, WB_SUBMARKETS: cfg.wb_submarkets || [], WB_RP_MAPPING: cfg.rp_mapping || {},
      RAW_DATA, RP_PROPERTIES: Object.fromEntries(rp.map((r) => [r.realpage_id, r.data])),
      RP_FORECAST: Object.fromEntries(trends.map((r) => [r.geography, r.data])),
      propByCostar, costarByProp, customProps, user, markets, history,
    };
    // the top-bar market dropdown drives this page too
    window.addEventListener('wb:market', (e) => { if (e.detail && e.detail !== 'all') window.wbSwitchMarket(e.detail); });
    console.info(`[intel] ${market}: ${RAW_DATA.length} properties, ${rp.length} RealPage, ${trends.length} trend series in ${Math.round(performance.now() - t0)} ms`);

    // tag edits with the signed-in user instead of asking for a name
    if (!localStorage.getItem('wb_dashboard_editor_name')) localStorage.setItem('wb_dashboard_editor_name', user.email);

    const titleEl = document.getElementById('wb-mkt-title'); if (titleEl) titleEl.textContent = window.__WBD.title;
    const eyeEl = document.getElementById('wb-mkt-eyebrow'); if (eyeEl && cfg.eyebrow) eyeEl.textContent = market === 'denver' ? 'Greater Denver · Colorado' : cfg.eyebrow;
    document.title = `Market Intel Demo · ${MARKETS[market]} · Willow Bridge`;
    for (const id of ['trends-chart-caption-title', 'sc-panel-sub', 'trends-sm-blend-info']) {
      const el = document.getElementById(id);
      if (el) el.innerHTML = el.innerHTML.replace(/Denver MSA/g, window.__WBD.title).replace('Denver-Aurora-Centennial MSA', window.__WBD.msa_label);
    }

    const s = document.createElement('script');
    s.src = 'app.js?v=' + (window.WB_BUILD || '1');
    s.onload = () => {
      const c = document.createElement('script'); c.src = 'compsets.js?v=' + (window.WB_BUILD || '1');
      c.onload = c.onerror = () => { const w = document.createElement('script'); w.src = 'webtrack.js?v=' + (window.WB_BUILD || '1'); w.onload = w.onerror = () => { const nt = document.createElement('script'); nt.src = 'notes.js?v=' + (window.WB_BUILD || '1'); document.body.appendChild(nt); const te = document.createElement('script'); te.src = 'targets-engine.js?v=' + (window.WB_BUILD || '1'); te.onload = () => { const tv = document.createElement('script'); tv.src = 'targets.js?v=' + (window.WB_BUILD || '1'); document.body.appendChild(tv); }; document.body.appendChild(te); const mp = document.createElement('script'); mp.src = 'mapplus.js?v=' + (window.WB_BUILD || '1'); document.body.appendChild(mp); const mg = document.createElement('script'); mg.src = 'mapgl.js?v=' + (window.WB_BUILD || '1'); document.body.appendChild(mg); const k = document.createElement('script'); k.src = 'costarpaste.js?v=' + (window.WB_BUILD || '1'); k.onload = k.onerror = () => { const pp = document.createElement('script'); pp.src = 'propage.js?v=' + (window.WB_BUILD || '1'); pp.onload = pp.onerror = () => { const sh = document.createElement('script'); sh.src = 'shell.js?v=' + (window.WB_BUILD || '1'); sh.onload = sh.onerror = start; document.body.appendChild(sh); }; document.body.appendChild(pp); }; document.body.appendChild(k); }; document.body.appendChild(w); };
      document.body.appendChild(c);
    };
    const start = () => { try { buildShell(); sentenceCase(); } finally { document.documentElement.classList.add('wbi-ready'); requestAnimationFrame(() => overlay.remove()); } document.addEventListener('click', scLater, true); };
    s.onerror = () => { overlay.textContent = 'The dashboard code failed to load. Reload the page.'; };
    document.body.appendChild(s);
  }

  // ---------- Page shell (Oct 2026 redesign) ----------
  // Hierarchy: the shared app nav on top; the views as a left rail; the page header carries the view title,
  // two actions, and the filters as one row of compact menus. The legacy controls are moved, not rebuilt,
  // so every handler in app.js keeps working. Styling lives in the wb-minimal block at the end of index.html.
  function buildShell() {
    const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const app = $('.app'), main = $('.app > .main'), inner = $('.app > .sidebar .sidebar-inner');
    const top = $('.main > .topbar'), tabs = $('.main > .tabs'), content = $('.main > .content');
    if (!app || !main || !inner || !tabs || !content || $('.wbi-rail')) return;
    app.classList.remove('sidebar-collapsed');

    // 1) views → left rail, grouped
    const groups = $$(':scope > .filter-group', inner);
    const rail = document.createElement('nav'); rail.className = 'wbi-rail'; rail.setAttribute('aria-label', 'Market Intel views');
    const mkt = document.createElement('div'); mkt.className = 'wbi-rail-mkt';
    const ttl = document.createElement('div'); ttl.className = 'wbi-rail-title'; ttl.textContent = (window.__WBD && window.__WBD.title) || 'Market Intel';
    mkt.append(ttl, WB.marketToggle()); rail.appendChild(mkt);
    const tabBy = Object.fromEntries($$('.tab', tabs).map((t) => [t.dataset.view, t]));
    [['Market', ['overview', 'trends', 'submarkets', 'properties']], ['Supply', ['absorption', 'pipeline']], ['Underwriting', ['targets', 'compsets', 'yoc', 'salecomps']]]
      .forEach(([label, ids]) => {
        const h = document.createElement('div'); h.className = 'wbi-rail-h'; h.textContent = label; rail.appendChild(h);
        ids.forEach((id) => { if (tabBy[id]) { rail.appendChild(tabBy[id]); delete tabBy[id]; } });
      });
    Object.values(tabBy).forEach((t) => rail.appendChild(t));
    // Demo: a line icon per view
    const IC = {
      overview: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>',
      trends: '<path d="M2.5 12.5l3.5-4 3 2.5 4.5-6"/><path d="M10.5 5h3v3"/>',
      targets: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2.75"/><circle cx="8" cy="8" r=".5"/>',
      submarkets: '<path d="M2.5 4l3.5-1.5 4 1.5 3.5-1.5v9.5l-3.5 1.5-4-1.5-3.5 1.5z"/><path d="M6 2.5v9.5M10 4v9.5"/>',
      properties: '<path d="M3 4h10M3 8h10M3 12h10"/><circle cx="3" cy="4" r=".4"/>',
      absorption: '<path d="M2.5 13.5h11"/><path d="M4 11V8M7 11V5.5M10 11V7M13 11V3.5"/>',
      pipeline: '<path d="M3 13.5V6.5l5-3.5 5 3.5v7"/><path d="M6.5 13.5v-4h3v4"/>',
      compsets: '<rect x="2.5" y="3" width="4.5" height="4.5" rx="1"/><rect x="9" y="3" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9.5" width="4.5" height="4.5" rx="1"/><path d="M11.25 9.5v4.5M9 11.75h4.5"/>',
      yoc: '<rect x="3" y="2.5" width="10" height="11" rx="1.5"/><path d="M5.5 5.5h5M5.5 8.5h1M8 8.5h1M10.5 8.5h0M5.5 11h1M8 11h1"/>',
      salecomps: '<path d="M8.5 2.5h4.5v4.5l-6 6-4.5-4.5z"/><circle cx="10.6" cy="5" r=".9"/>'
    };
    $$('.tab', rail).forEach((t) => { const p = IC[t.dataset.view]; if (p && !t.querySelector('.wbi-ic')) t.insertAdjacentHTML('afterbegin', `<svg class="wbi-ic" viewBox="0 0 16 16" aria-hidden="true">${p}</svg>`); });
    inner.appendChild(rail);

    // 2) hero: one Midnight band per view — eyebrow (market · section), view title, filter summary, actions,
    //    then that view's headline KPIs, moved in from the view and handed back when you switch views.
    const hero = document.createElement('section'); hero.className = 'wbi-hero';
    hero.innerHTML = '<div class="wbi-hero-deco" aria-hidden="true"></div><header class="wbi-head"><div class="wbi-head-row"><div class="wbi-ttl"><div class="wbi-eyebrow"></div><h1 class="wbi-h1"></h1><div class="wbi-sum"></div></div><div class="wbi-acts"></div></div></header><div class="wbi-hero-kpis"></div>';
    const head = $('.wbi-head', hero), acts = $('.wbi-acts', hero), slot = $('.wbi-hero-kpis', hero);
    ['overview-report-btn', 'settings-btn'].forEach((id) => {
      const b = document.getElementById(id); if (!b) return;
      b.childNodes.forEach((n) => { if (n.nodeType === 3 && n.textContent.trim()) { const t = n.textContent.trim(); n.textContent = ' ' + t.charAt(0) + t.slice(1).toLowerCase(); } });
      acts.appendChild(b);
    });
    if (top) top.style.display = 'none';
    tabs.style.display = 'none';
    main.insertBefore(hero, content);
    const h1 = $('.wbi-h1', hero), eyebrow = $('.wbi-eyebrow', hero);
    const mktName = (window.__WBD && window.__WBD.title) || 'Market Intel';
    const sectionOf = (t) => { let e = t.previousElementSibling; while (e && !e.classList.contains('wbi-rail-h')) e = e.previousElementSibling; return e ? e.textContent : ''; };
    // the view's lead KPI row: its first child, or right after a small sub-tab row (Sale comps), or the Trends KPI row
    const leadKpis = (v) => {
      if (!v) return null;
      const first = v.firstElementChild, r = v.querySelector(':scope > .kpi-row');
      if (r && (r === first || (first && first.nextElementSibling === r && !first.classList.contains('panel')))) return r;
      return v.querySelector('.trends2-kpirow');
    };
    let held = null;
    const syncHero = () => {
      const v = $('.content > .view.active') || $('.view.active');
      if (held && held.view === v) return;
      // put the row back where it came from; if the view re-rendered and the marker is gone, the row belongs to nobody: drop it
      if (held) { if (held.marker.isConnected) held.marker.replaceWith(held.row); else held.row.remove(); held = null; }
      const r = leadKpis(v);
      if (r) { const m = document.createComment('hero kpis'); r.replaceWith(m); slot.appendChild(r); held = { row: r, marker: m, view: v }; }
      hero.classList.toggle('has-kpis', !!held);
      // the grid below changed height and width: let the charts re-measure
      requestAnimationFrame(() => { try { if (typeof charts !== 'undefined') Object.values(charts).forEach((c) => c && c.resize && c.resize()); } catch (e) {} });
    };
    const syncTitle = () => {
      const a = $('.tab.active', rail);
      h1.textContent = a ? a.textContent.trim() : '';
      eyebrow.textContent = mktName + (a && sectionOf(a) ? ' · ' + sectionOf(a) : '');
      setTimeout(syncHero, 0);
    };
    new MutationObserver(syncTitle).observe(rail, { subtree: true, attributes: true, attributeFilter: ['class'] }); syncTitle();

    // 3) filters → one Filters button (with a count) that opens a panel holding every original control group;
    //    a quiet summary line under the title says what's applied.
    const NAMES = { 'data taxonomy': 'Taxonomy', 'building class': 'Class', 'building status': 'Status', 'avg unit size': 'Unit size', 'comp set': 'Comp set', 'product type': 'Product', 'city': 'City', 'submarket': 'Submarket' };
    const labelOf = (g) => {
      const L = $('.filter-label', g); if (!L) return '';
      const s = $('span', L); const raw = (s ? s.childNodes[0].textContent : L.textContent).trim();
      return NAMES[raw.toLowerCase()] || raw;
    };
    const valueOf = (g) => {
      if (g.id === 'cs-side-group') {
        const b = $('#cs-side-build-state'); if (b && b.style.display !== 'none') return 'Building, ' + ($('#cs-selection-count') ? $('#cs-selection-count').textContent.trim().toLowerCase() : '');
        const p = $('#cs-picker'); return p && p.value ? p.options[p.selectedIndex].textContent.trim() : 'None';
      }
      const tx = $('.taxonomy-btn.active', g); if (tx) return tx.textContent.trim();
      const sum = $('.acc-summary', g); if (sum) return sum.textContent.trim() || 'All';
      const on = $$('.chip.active', g).map((c) => c.textContent.trim());
      return !on.length || on.includes('All') ? 'All' : on.join(', ');
    };
    const fbtn = document.createElement('button'); fbtn.type = 'button'; fbtn.className = 'wbi-fbtn';
    fbtn.setAttribute('aria-haspopup', 'dialog'); fbtn.setAttribute('aria-expanded', 'false');
    fbtn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M4.5 8h7M7 12h2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span>Filters</span><b class="n"></b>';
    acts.prepend(fbtn);
    const panel = document.createElement('div'); panel.className = 'wbi-fpanel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Filters');
    panel.innerHTML = '<div class="wbi-fgrid"></div><div class="wbi-ffoot"><span></span><button type="button" class="wbi-fdone">Done</button></div>';
    hero.appendChild(panel);
    const fgrid = $('.wbi-fgrid', panel), items = [];
    groups.forEach((g) => {
      const name = labelOf(g); if (!name) return;
      const sec = document.createElement('section'); sec.className = 'wbi-fsec' + (/^(City|Submarket)$/.test(name) ? ' list' : '');
      const h = document.createElement('div'); h.className = 'wbi-fsec-h'; h.textContent = name;
      g.classList.remove('collapsed'); sec.append(h, g); fgrid.appendChild(sec); items.push([name, g]);
    });
    const reset = document.getElementById('clear-filters');
    if (reset) { reset.textContent = 'Reset filters'; $('.wbi-ffoot > span', panel).appendChild(reset); }
    const sumEl = $('.wbi-sum', head);
    let rq = 0;
    const refresh = () => {
      cancelAnimationFrame(rq);
      rq = requestAnimationFrame(() => {
        const on = items.map(([n, g]) => [n, valueOf(g)]).filter(([n, v]) => n === 'Taxonomy' ? v !== 'Willow Bridge' : !['All', 'None'].includes(v));
        const shown = on.filter(([n]) => n !== 'Comp set');   // the active set has its own pill in the header
        $('.n', fbtn).textContent = on.length ? String(on.length) : '';
        const base = shown.length ? shown.map(([n, v]) => n === 'Taxonomy' ? v + ' taxonomy' : n === 'Unit size' ? 'Units ' + v : n + ' ' + v).join(' · ') : (on.length ? '' : 'All properties');
        const act = $('.tab.active', rail);
        // YOC matrix: say which comps feed it (Class A built in the last 10 years, or all), plus the 600 SF floor
        sumEl.textContent = act && act.dataset.view === 'yoc' && typeof yocCompLabel === 'function'
          ? 'Comps: ' + yocCompLabel() + ' · min ' + yocState.minAvgUnitSf + ' SF avg unit' + (shown.length ? ' · ' + base : '')
          : base;
      });
    };
    new MutationObserver(refresh).observe(fgrid, { subtree: true, attributes: true, childList: true, characterData: true });
    new MutationObserver(refresh).observe(rail, { subtree: true, attributes: true, attributeFilter: ['class'] });   // view changed
    document.addEventListener('change', (e) => { if (e.target && e.target.id === 'yoc-compset') refresh(); });
    fgrid.addEventListener('change', refresh); refresh();
    const setOpen = (open) => { panel.hidden = !open; fbtn.setAttribute('aria-expanded', String(open)); };
    fbtn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(panel.hidden); });
    $('.wbi-fdone', panel).addEventListener('click', () => setOpen(false));
    document.addEventListener('click', (e) => { if (!panel.hidden && !e.target.closest('.wbi-fpanel, .wbi-fbtn')) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { setOpen(false); fbtn.focus(); } });

    // Demo: market dropdown + Filters at the top of the left rail; report + settings in the top ribbon
    const navEl = document.querySelector('.wb-nav'), right = navEl && navEl.querySelector('.right');
    if (navEl && right) {
      navEl.classList.remove('autohide');
      const brand = navEl.querySelector('.brand'); if (brand) { brand.href = 'home.html'; brand.title = 'Home'; navEl.classList.add('wbi-homelink'); }
      const bar = document.createElement('div'); bar.className = 'wbi-navacts'; bar.appendChild(acts); right.prepend(bar);
    }
    const cur = window.__WBD && window.__WBD.market;
    const top2 = document.createElement('div'); top2.className = 'wbi-railtop';
    const mlab = (id) => `${MARKETS[id]} MSA`;
    // markets grouped by region (same order as the Markets home page: A–Z, markets with no region last)
    const escH = (t) => String(t).replace(/[&<>"]/g, '');
    const regs = [...new Set(Object.keys(MARKETS).map((id) => MARKET_REGION[id] || ''))].sort((a, b) => (!a) - (!b) || a.localeCompare(b));
    const opt = (id) => `<button type="button" role="option" data-m="${id}" aria-selected="${id === cur}" class="${id === cur ? 'on' : ''}">
            <span class="nm">${mlab(id)}</span><span class="st">${escH(stateName(id))}</span>
            <svg class="ck" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
    const mktGroups = regs.map((r) => {
      const ids = Object.keys(MARKETS).filter((id) => (MARKET_REGION[id] || '') === r).sort((a, b) => MARKETS[a].localeCompare(MARKETS[b]));
      return (regs.length > 1 ? `<div class="wbi-mktdd-grp" role="presentation">${escH(r || 'Other markets')}</div>` : '') + ids.map(opt).join('');
    }).join('');
    top2.innerHTML = `<div class="wbi-mktdd">
        <button type="button" class="wbi-mktdd-btn" aria-haspopup="listbox" aria-expanded="false">
          <span class="k">Market</span><span class="v">${mlab(cur)}</span>
          <svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="wbi-mktdd-menu" role="listbox" aria-label="Market" hidden>
          <a class="wbi-mktdd-home" href="home.html">Home</a>
          ${mktGroups}
        </div>
      </div>`;
    top2.appendChild(fbtn);
    rail.prepend(top2);
    mkt.style.display = 'none';
    const ddBtn = top2.querySelector('.wbi-mktdd-btn'), ddMenu = top2.querySelector('.wbi-mktdd-menu');
    const ddOpen = (o) => { ddMenu.hidden = !o; ddBtn.setAttribute('aria-expanded', String(o)); };
    ddBtn.addEventListener('click', (e) => { e.stopPropagation(); ddOpen(ddMenu.hidden); });
    ddMenu.addEventListener('click', (e) => { const b = e.target.closest('button[data-m]'); if (!b) return; ddOpen(false); if (b.dataset.m !== cur) { top2.querySelector('.wbi-mktdd-btn .v').textContent = mlab(b.dataset.m); window.wbSwitchMarket(b.dataset.m); } });
    document.addEventListener('click', (e) => { if (!ddMenu.hidden && !e.target.closest('.wbi-mktdd')) ddOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ddMenu.hidden) { ddOpen(false); ddBtn.focus(); } });
    // the filter panel opens beside the rail, lined up with the Filters button
    document.body.appendChild(panel); panel.classList.add('wbi-fpanel-fixed', 'wbi-fpanel-rail');
    const place = () => { const r = fbtn.getBoundingClientRect(); panel.style.left = Math.round(r.right + 14) + 'px'; panel.style.top = Math.max(64, Math.round(r.top)) + 'px'; panel.style.right = 'auto'; };
    fbtn.addEventListener('click', place);
    window.addEventListener('resize', () => { if (!panel.hidden) place(); });
    window.addEventListener('scroll', () => { if (!panel.hidden) place(); }, { passive: true });

    const st = document.createElement('style'); st.textContent = 'html,body{overflow-x:clip !important;overflow-y:visible !important}'; document.head.appendChild(st);

    // 4) charts and maps re-measure for the new column widths
    setTimeout(() => {
      try { if (typeof charts !== 'undefined') Object.values(charts).forEach((c) => c && c.resize && c.resize()); } catch (e) {}
      try { [window._propertyMap, window._oppMap].forEach((m) => m && m.invalidateSize && m.invalidateSize()); } catch (e) {}
      window.dispatchEvent(new Event('resize'));
    }, 60);
  }
  // Legacy buttons carry ALL-CAPS labels in their markup ("+ ADD COMP", "EXPORT PDF"). Sentence-case them, keeping acronyms.
  const KEEP_CAPS = new Set(['PDF', 'YOC', 'ROC', 'UC', 'CSV', 'MSA', 'SF', 'TPC', 'HC', 'NRSF', 'RP', 'KPI', 'LOI', 'DD', 'YTD']);
  function sentenceCase(root) {
    (root || document).querySelectorAll('.app button, .modal-backdrop button').forEach((b) => b.childNodes.forEach((n) => {
      if (n.nodeType !== 3) return; const t = n.textContent;
      if (!/[A-Z]{3,}/.test(t) || /[a-z]/.test(t)) return;
      let first = true;
      n.textContent = t.replace(/[A-Z][A-Z0-9&'.-]*/g, (w) => {
        if (KEEP_CAPS.has(w)) { first = false; return w; }
        const out = first ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase(); first = false; return out;
      });
    }));
  }
  let scT = 0;
  const scLater = () => { clearTimeout(scT); scT = setTimeout(() => sentenceCase(), 60); };

  boot().catch((e) => {
    console.error('[intel] load failed', e);
    overlay.textContent = 'Could not load market data: ' + (e.message || e);
    document.body.appendChild(overlay);
  });
})();
