/* Submarket Targets view: ranks the market's RealPage submarkets for new Class A development (engine: targets-engine.js).
   Data: market.rp_trends (annual history + forecast), market.rp_extras (asset class, lease-up, deliveries, pipeline, zips),
   the YOC matrix (rent needed), and core.markets.config.targets { weights, overlay, notes, buybox, delivery }. */
(function () {
  'use strict';
  const E = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const nn = (v) => v != null && isFinite(v);
  const pct1 = (v) => (nn(v) ? (v * 100).toFixed(1) + '%' : '—');
  const sgn = (v, d = 1) => (nn(v) ? (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(d) + '%' : '—');
  const psf = (v) => (nn(v) ? '$' + v.toFixed(2) : '—');
  const int = (v) => (nn(v) ? Math.round(v).toLocaleString() : '—');
  const TIER = { target: 'Target', watch: 'Watch', pass: 'Pass', na: '—' };
  // Willow Bridge's stated Denver buy-box, as RealPage submarkets (editable per submarket by editors)
  const DEFAULT_BUYBOX = {
    denver: ['Littleton', 'Highlands Ranch', 'Tech Center', 'Parker/Castle Rock', 'Arvada/Golden', 'North Lakewood/Wheat Ridge', 'South Lakewood', 'Broomfield', 'Westminster', 'Thornton/Northglenn'],
    phoenix: ['North Scottsdale', 'South Scottsdale', 'Chandler', 'Gilbert', 'East Mesa', 'Northwest Mesa', 'Southwest Mesa', 'North Central Phoenix', 'East Phoenix'],
  };
  const S = { extras: null, cfg: null, loading: null, sel: null, show: 'all', weightsOpen: false, map: null, market: null, msg: '' };
  const mk = () => (window.__WBD && window.__WBD.market) || 'denver';
  const sb = () => (typeof WB !== 'undefined' && WB.sb) || window.supabaseClient;
  const canEdit = () => (typeof window.wbCsCanEdit === 'function' ? window.wbCsCanEdit() : true);

  async function load() {
    if (S.market === mk() && S.extras) return;
    if (S.loading) return S.loading;
    S.loading = (async () => {
      const m = mk();
      const [x, c] = await Promise.all([
        sb().schema('market').from('rp_extras').select('kind,data,as_of').eq('market_id', m),
        sb().schema('core').from('markets').select('config').eq('id', m).single(),
      ]);
      S.extras = {}; ((x && x.data) || []).forEach((r) => { S.extras[r.kind] = r.data; });
      S.cfg = Object.assign({}, (c && c.data && c.data.config && c.data.config.targets) || {});
      if (!S.cfg.buybox && DEFAULT_BUYBOX[m]) S.cfg.buybox = DEFAULT_BUYBOX[m].slice();
      S.market = m; S.loading = null;
    })();
    return S.loading;
  }
  async function saveCfg(patch, label) {
    const m = mk();
    const cur = await sb().schema('core').from('markets').select('config').eq('id', m).single();
    if (cur.error) throw cur.error;
    const config = Object.assign({}, cur.data.config || {});
    config.targets = Object.assign({}, config.targets || {}, patch);
    const r = await sb().schema('core').from('markets').update({ config }).eq('id', m);
    if (r.error) throw r.error;
    S.cfg = Object.assign({}, S.cfg, patch);
    S.msg = 'Saved ' + label;
  }

  function required(product) {
    try { if (typeof requiredPsfRent === 'function' && typeof sfFor === 'function') return requiredPsfRent(product, sfFor(product)); } catch (e) { /* matrix not ready */ }
    return null;
  }
  const nowYear = () => new Date().getFullYear();
  // Today's rent for feasibility. RealPage decides WHICH properties are in the submarket (its own property list,
  // linked to the dashboard by CoStar ID); the dashboard supplies their rents (CoStar plus any hand edits).
  // Comps: institutional (YOC rule), every product type, unit-weighted ASKING rent per SF (Will, Dec 17: asking, not effective).
  // The Product toggle does NOT filter comps (Will, Dec 17): it only picks which rent-needed figure comes from the YOC matrix.
  // Fewer than 3 comps → RealPage Class A as the last resort.
  function srcTag(d) {
    const s = d.rentSrc || {};
    return s.src === 'all' ? `${s.n} institutional comps` : 'RealPage Class A';
  }
  function compsFor(g, product) {
    const minYr = nowYear() - 10;
    const pt = (p) => { try { return typeof computeWbProductType === 'function' ? computeWbProductType(p) : (p.wbProductType || p.style); } catch (e) { return p.style; } };
    const byId = S.byId || (S.byId = new Map((typeof RAW_DATA !== 'undefined' ? RAW_DATA : []).map((p) => [String(p.id), p])));
    const rp = Object.values(window.__WBD.RP_PROPERTIES || {}).filter((x) => x.sm === g);
    const linked = rp.map((x) => x.cId && byId.get(String(x.cId))).filter(Boolean).map((p) => (typeof applyUserEdits === 'function' ? applyUserEdits(p) : p));
    // institutional product, same rule as the YOC matrix: Class A or B (CoStar tags plenty of new Class A product as B), built in the
    // last 10 years, average unit 600 SF+ (unknown stays in), and 100+ units
    const sfOf = (p) => p.avgUnitSF || ((p.avgAskingUnit && p.avgAskingSF) ? p.avgAskingUnit / p.avgAskingSF : null);
    const pool = linked.filter((p) => p.status === 'Existing' && (p.class === 'A' || p.class === 'B') && (p.yearBuilt || 0) >= minYr
      && (p.units || 0) >= 100 && !(sfOf(p) != null && sfOf(p) < 600) && p.avgAskingSF > 0);
    const use = pool.length >= 3 ? pool : null;
    if (!use) return null;
    const u = use.reduce((a, p) => a + p.units, 0);
    return { psf: use.reduce((a, p) => a + p.avgAskingSF * p.units, 0) / u, n: use.length, units: u, src: 'all', props: use };
  }
  function compute() {
    const R = window.WBTargets.score({ trends: (window.__WBD && window.__WBD.RP_FORECAST) || {}, extras: S.extras || {}, required, cfg: S.cfg || {}, delivery: S.cfg.delivery || nowYear() + 3, now: nowYear(), product: S.product || S.cfg.product || 'Garden', rentToday: compsFor });
    R.rows.forEach((r) => { r.note = (S.cfg.notes || {})[r.geo] || ''; });
    return R;
  }

  // ---------- pieces ----------
  const tierChip = (t) => `<span class="tg-tier tg-${t}">${TIER[t]}</span>`;
  const dot = (v) => (nn(v) ? `<i class="tg-dot" style="--v:${Math.max(4, v).toFixed(0)}%" title="Score ${v.toFixed(0)} of 100">${v.toFixed(0)}</i>` : '');
  const kfmt = (v) => (nn(v) ? (Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v).toLocaleString()) : '—');
  const yrs2 = (a, b) => `’${String(a).slice(2)}–’${String(b).slice(2)}`;
  // one table cell per metric: labelled lines, the RealPage forecast first and the past 10 years under it
  const ln = (lab, v, sub, cls) => `<div class="tg-ln"><i>${lab}</i><b class="${cls || ''}">${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const net = (v) => (nn(v) ? (v >= 0 ? '+' : '−') + kfmt(Math.abs(v)) : '—');
  // One headline number per metric + one quiet line. Period labels live in the column header, not in every cell.
  const cv = (v, unit, cls) => `<div class="tg-v${cls ? ' ' + cls : ''}">${v}${unit ? `<small>${unit}</small>` : ''}</div>`;
  const cs = (t) => `<div class="tg-s">${t}</div>`;
  function cells(r) {
    const d = r.d, m = r.m, mr = S.R && S.R.metroRent;
    const nF = d.dmF - d.spF, nH = d.dmH - d.spH, hy = `’${String(d.h0).slice(2)}–’${String(d.h1).slice(2)}`;
    const pctv = (v) => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(0) + '%';
    const thin = d.luN && d.luN < 3 ? ' · <b class="tg-thin">thin</b>' : '';
    return [
      cv(sgn(m.fwd), '/yr') + cs(`${hy} history: ${sgn(m.hist)}/yr`),
      nn(m.lvl) ? cv(psf(m.lvl), '/SF') + cs(nn(mr) ? `<span class="${m.lvl >= mr ? 'tg-pos' : 'tg-neg'}">${pctv(m.lvl / mr - 1)}</span> vs metro` : '') : cv('—') + cs('no comps'),
      cv(pct1(d.ocD)) + cs(`${hy} history: ${pct1(d.ocAvg)} avg`),
      cv(kfmt(d.dmF), ' absorbed') + `<span class="tg-vn ${nF >= 0 ? 'tg-pos' : 'tg-neg'}">${net(nF)} net</span>` + cs(`${hy} history: ${kfmt(d.dmH)} absorbed`),
      nn(d.pp12) ? cv(d.pp12.toFixed(1), '/mo') + cs(`${d.luN ? `${d.luN} lease-up${d.luN === 1 ? '' : 's'}` : 'metro avg'}${thin}`) : cv('—'),
      nn(d.aRent) && nn(d.need) ? cv(psf(d.aRent), '/SF', d.clears ? 'tg-pos' : 'tg-neg') + cs(`<span class="${d.clears ? 'tg-pos' : 'tg-neg'}">${d.clears ? '✓ Clears' : Math.abs(m.gap) < 0.01 ? '<1% short' : `${Math.abs(m.gap * 100).toFixed(0)}% short`}</span> · needs ${psf(d.need)}`) : cv('—') + cs('no comps'),
    ];
  }
  // tiny charts for the modal
  function lineChart(series, opts) {
    opts = opts || {}; const W = 320, H = 96, P = 6;
    const all = series.flatMap((s) => s.pts).filter((p) => nn(p[1])); if (all.length < 2) return '<div class="tg-mut">Not enough data.</div>';
    const xs = all.map((p) => p[0]), vs = all.map((p) => p[1]).concat(opts.ref != null ? [opts.ref] : []);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), v0 = Math.min(...vs), v1 = Math.max(...vs), pad = (v1 - v0) * 0.08 || 0.01;
    const X = (x) => P + (x - x0) / (x1 - x0 || 1) * (W - 2 * P), Y = (v) => H - P - (v - v0 + pad) / (v1 - v0 + 2 * pad) * (H - 2 * P);
    const pl = (pts) => pts.filter((p) => nn(p[1])).map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
    return `<svg class="tg-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${opts.ref != null ? `<line x1="${P}" x2="${W - P}" y1="${Y(opts.ref)}" y2="${Y(opts.ref)}" stroke="#C99A2E" stroke-dasharray="3 3" stroke-width="1.2"/>` : ''}${opts.split != null ? `<rect x="${X(opts.split)}" y="0" width="${W - X(opts.split)}" height="${H}" fill="#f5f2fc"/>` : ''}${series.map((s) => `<polyline points="${pl(s.pts)}" fill="none" stroke="${s.c}" stroke-width="2"${s.dash ? ' stroke-dasharray="4 3"' : ''}/>`).join('')}</svg>
      <div class="tg-chart-ax"><span>${opts.l0 || x0}</span><span>${opts.l1 || x1}</span></div>`;
  }
  function barsSD(g, R) {
    const T = (window.__WBD.RP_FORECAST || {})[g] || {}, ys = [];
    for (let y = R.now - 10; y <= R.delivery; y++) if (T[y]) ys.push([y, T[y].sp || 0, T[y].dm || 0]);
    if (!ys.length) return '';
    const mx = Math.max(1, ...ys.flatMap((v) => [v[1], v[2]]));
    return `<div class="tg-sd">${ys.map(([y, sp, dm]) => `<div class="tg-sdc${y > R.now ? ' f' : ''}" title="${y}: ${int(sp)} delivered, ${int(dm)} absorbed"><div class="tg-sdb"><i class="s" style="height:${(sp / mx * 100).toFixed(0)}%"></i><i class="d" style="height:${(dm / mx * 100).toFixed(0)}%"></i></div><span>’${String(y).slice(2)}</span></div>`).join('')}</div>`;
  }
  function propsIn(g) {
    const z = S.extras.zips && S.extras.zips.geos && S.extras.zips.geos[g], zips = new Set((z && z.z) || []);
    const all = (typeof RAW_DATA !== 'undefined' ? RAW_DATA : []).map((p) => (typeof applyUserEdits === 'function' ? applyUserEdits(p) : p));
    const byZip = zips.size ? all.filter((p) => zips.has(String(p.zip || '').slice(0, 5))) : [];
    if (byZip.length) return byZip;
    const rpIds = new Set(Object.values(window.__WBD.RP_PROPERTIES || {}).filter((x) => x.sm === g && x.cId).map((x) => String(x.cId)));
    return all.filter((p) => rpIds.has(String(p.id)));
  }
  // Modal property list. Default: the feasibility comps (exactly the buildings whose asking rents set the submarket's rent).
  // "All properties" opens every property RealPage's zips place here, filterable by status.
  const STATS = ['Existing', 'Lease-up', 'Under construction', 'Proposed'];
  function propSection(r, props) {
    const src = r.d.rentSrc || {}, comps = (src.props || []).slice().sort((a, b) => (b.yearBuilt || 0) - (a.yearBuilt || 0) || (b.units || 0) - (a.units || 0));
    const view = S.pview || 'comps', st = S.pstat || 'all';
    const counts = {}; props.forEach((p) => { const k = phaseLbl(p); counts[k] = (counts[k] || 0) + 1; });
    let list = view === 'comps' ? comps : props;
    if (view === 'all' && st !== 'all') list = list.filter((p) => phaseLbl(p) === st);
    const seg = (v, label, n) => `<button type="button" class="tg-seg${view === v ? ' on' : ''}" data-pv="${v}">${label} <span>${n}</span></button>`;
    const chip = (v, label, n) => `<button type="button" class="tg-chip${st === v ? ' on' : ''}" data-ps="${v}"${n ? '' : ' disabled'}>${label} <span>${n}</span></button>`;
    const compNote = view === 'comps' ? `<div class="tg-mut tg-pnote">${src.src === 'realpage' || !comps.length ? 'No institutional comps here, so feasibility uses RealPage’s Class A rent.' : `The ${comps.length} buildings that set today’s rent (${psf(src.psf)}/SF asking, unit-weighted): Class A or B, built ${nowYear() - 10}+, 100+ units, 600 SF+ units, every product type. The Product setting only changes the rent needed, not the comps.`}</div>` : '';
    return `<div class="tg-phead"><h3>Properties in ${E(r.geo)}</h3>
        <div class="tg-segs">${seg('comps', 'Feasibility comps', comps.length)}${seg('all', 'All properties', props.length)}</div></div>
      ${view === 'all' ? `<div class="tg-chips">${chip('all', 'All', props.length)}${STATS.map((k) => chip(k, k, counts[k] || 0)).join('')}</div>` : compNote}
      ${list.length ? `<div class="tg-ptw"><table class="tg-ptab"><thead><tr><th>Property</th><th>Status</th><th class="num">Units</th><th class="num">Built</th><th>Class</th><th class="num">Asking /SF</th><th class="num">Asking /mo</th><th class="num">Effective /SF</th><th class="num">Occupancy</th></tr></thead><tbody>
        ${list.map((p) => `<tr data-pid="${E(p.id)}"><td><b>${E(p.name || p.address)}</b><span class="tg-sub">${E(p.address || '')}${p.city ? ' · ' + E(p.city) : ''}</span></td><td>${E(phaseLbl(p))}</td><td class="num">${int(p.units)}</td><td class="num">${p.yearBuilt || '—'}</td><td>${E(p.class || '—')}</td><td class="num"><b>${psf(p.avgAskingSF)}</b></td><td class="num">${nn(p.avgAskingUnit) ? '$' + int(p.avgAskingUnit) : '—'}</td><td class="num">${psf(p.avgEffectiveSF)}</td><td class="num">${p.vacancy != null ? (100 - p.vacancy).toFixed(1) + '%' : '—'}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="tg-mut">None.</div>'}`;
  }
  function wireRows(m) {
    m.querySelectorAll('.tg-ptab tr[data-pid]').forEach((tr) => { tr.onclick = () => { closeModal(); (window.openPropertyPage || window.openDetail)(tr.dataset.pid); }; });
  }
  function wireProps(m, r, props) {
    const sec = m.querySelector('#tg-psec'); if (!sec) return;
    const redraw = () => { sec.innerHTML = propSection(r, props); wireRows(sec); wireProps(m, r, props); };
    sec.querySelectorAll('[data-pv]').forEach((b) => { b.onclick = () => { S.pview = b.dataset.pv; if (S.pview === 'comps') S.pstat = 'all'; redraw(); }; });
    sec.querySelectorAll('[data-ps]').forEach((b) => { b.onclick = () => { S.pstat = b.dataset.ps; redraw(); }; });
  }
  // Ctrl (or ⌘) + scroll zooms the map under the cursor; a plain scroll still scrolls the page.
  function ctrlZoom(map) {
    const c = map.getContainer(); let acc = 0, t = null;
    c.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault(); e.stopPropagation();          // stop the browser's page zoom
      acc += e.deltaY;
      if (t) return;
      t = setTimeout(() => {
        const step = Math.max(-2, Math.min(2, -acc / 100)); acc = 0; t = null;
        const z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom() || 19, map.getZoom() + Math.sign(step) * Math.max(1, Math.round(Math.abs(step)))));   // whole levels (zoomSnap 1)
        map.setZoomAround(map.mouseEventToContainerPoint(e), z);
      }, 40);
    }, { passive: false });
  }
  function phaseLbl(p) {
    if (p.status !== 'Existing') return /plan|propos/i.test(p.pipelineStage || p.costarStatus || '') ? 'Proposed' : 'Under construction';
    try { if (typeof wbIsLeaseUp === 'function' && wbIsLeaseUp(p)) return 'Lease-up'; } catch (e) { /* */ }
    return 'Existing';
  }
  // ---------- page ----------
  async function render() {
    const view = document.getElementById('view-targets'); if (!view) return;
    if (!window.WBTargets) { view.innerHTML = '<div class="tg-empty">Loading…</div>'; return; }
    if (!S.extras || S.market !== mk()) { view.innerHTML = '<div class="tg-empty">Loading RealPage submarket data…</div>'; try { await load(); } catch (e) { view.innerHTML = `<div class="tg-empty">Couldn’t load: ${E(e.message || e)}</div>`; return; } }
    const R = compute(); S.R = R;
    if (!R.rows.length) { view.innerHTML = '<div class="tg-empty">No RealPage submarket data for this market yet. Load the RealPage annual file (and the asset class, pipeline, deliveries and lease-up files) through Upload data.</div>'; return; }
    const rows = R.rows.filter((r) => S.show === 'all' || r.buybox);
    const targets = R.rows.filter((r) => r.tier === 'target'), ed = canEdit(), now = nowYear();
    const W = R.weights;
    const kpi = (l, v, u, sub) => `<div class="kpi"><div class="kpi-label">${l}</div><div class="kpi-value">${v}${u ? `<span class="unit">${u}</span>` : ''}</div><div class="kpi-sub">${sub}</div></div>`;
    // hero: the whole market on the same five weighted metrics, forecast and 10-year history
    const MR = R.marketRow, md = (MR && MR.d) || {}, mm = (MR && MR.m) || {};
    const sgn = (v, dp) => (nn(v) ? (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(dp) : '—');
    const wl = (k) => ` · ${W[k] || 0}%`;
    const compAll = R.rows.map((r) => r.d.rentSrc).filter((x) => x && nn(x.psf) && x.units);
    const cU = compAll.reduce((a, x) => a + x.units, 0), cRent = cU ? compAll.reduce((a, x) => a + x.psf * x.units, 0) / cU : null;
    const need = R.rows[0] && R.rows[0].d.need, nClear = R.rows.filter((r) => r.d.clears).length;
    const kpiInner = kpi('Rent growth' + wl('rent'), sgn(mm.fwd, 1), nn(mm.fwd) ? '%/yr' : '', `forecast ${now}–${R.stabilized} · 10-yr ${sgn(mm.hist, 1)}%/yr`)
      + kpi('Rent level' + wl('lvl'), psf(R.metroRent), '/SF', 'metro asking, institutional comps')
      + kpi('Occupancy' + wl('occ'), nn(mm.ocD) ? (mm.ocD * 100).toFixed(1) : '—', nn(mm.ocD) ? '%' : '', `in ${R.delivery} · 10-yr avg ${pct1(mm.ocAvg)}`)
      + kpi('Demand' + wl('sd'), nn(md.dmF) ? kfmt(md.dmF) : '—', ' absorbed', `forecast ${String(now + 1).slice(2)}–${String(R.delivery).slice(2)} · net ${nn(md.dmF) ? net(md.dmF - md.spF) : '—'} · 10-yr ${kfmt(md.dmH)}`)
      + kpi('Lease-up pace' + wl('lu'), nn(R.rows[0] && R.rows[0].d.metroPace) ? R.rows[0].d.metroPace.toFixed(1) : '—', ' /mo', `metro avg, 150+ unit buildings, last 3 yrs`)
      + kpi('Feasibility' + wl('feas'), nClear, ` of ${R.rows.length} clear`, `comps ${psf(cRent)} vs ${psf(need)} needed`);
    const held = document.getElementById('tg-kpis'), inBand = held && !view.contains(held);
    if (inBand) held.innerHTML = kpiInner;
    const dyOpts = [now + 2, now + 3, now + 4].map((y) => `<option value="${y}"${y === R.delivery ? ' selected' : ''}>${y}</option>`).join('');
    const yy = (y) => `’${String(y).slice(2)}`;
    const H = [['rent', 'Rent growth', `forecast ${yy(R.now)}–${yy(R.stabilized)}`], ['lvl', 'Rent level', 'institutional asking'], ['occ', 'Occupancy', `forecast ${R.delivery}`],
      ['sd', 'Demand', `absorbed ${yy(R.now + 1)}–${yy(R.delivery)}`], ['lu', 'Lease-up pace', 'to 85% occupied'], ['feas', 'Feasibility', `vs ${E(S.product || S.cfg.product || 'Garden')} rent`]];
    view.innerHTML = `
      ${inBand ? '' : `<div class="kpi-row" id="tg-kpis">${kpiInner}</div>`}
      <section class="tg-sec">
        <div class="tg-hd"><h2><i></i>Submarkets <span class="tg-ct">${rows.length}</span></h2>
          <div class="tg-ctl">
            <label class="lt-pill"><span>Show</span><select class="tg-show"><option value="all"${S.show === 'all' ? ' selected' : ''}>All submarkets</option><option value="buybox"${S.show === 'buybox' ? ' selected' : ''}>Our buy-box only</option></select></label>
            <label class="lt-pill"><span>Product</span><select class="tg-prod">${['Garden', 'Mid-Rise', 'High-Rise'].map((x) => `<option${x === (S.product || S.cfg.product || 'Garden') ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
            <label class="lt-pill"><span>Delivering</span><select class="tg-dy"${ed ? '' : ' disabled'}>${dyOpts}</select></label>
            <button type="button" class="tg-btn tg-wbtn">How it’s scored ${S.weightsOpen ? '▴' : '▾'}</button>
          </div></div>
        ${S.weightsOpen ? weightsPanel(R, ed) : ''}
        <div class="table-scroll"><table class="tg-table">
          <colgroup><col style="width:44px"><col style="width:21%">${H.map(() => '<col>').join('')}<col style="width:118px"></colgroup>
          <thead><tr><th class="num">#</th><th>Submarket</th>${H.map(([k, l, sub]) => `<th title="Weight ${W[k]}%">${l} <em>${W[k]}%</em><small>${sub}</small></th>`).join('')}<th class="tg-ans">Score</th></tr></thead>
          <tbody>${rows.map((r) => `<tr data-geo="${E(r.geo)}">
            <td class="num tg-rk">${r.rank}</td>
            <td><b class="tg-nm">${E(r.geo)}</b><span class="tg-sub">${r.buybox ? '<em class="tg-bb">Buy-box</em>' : ''}${int(r.d.eu)} units${r.overlay ? ` · team ${r.overlay > 0 ? '+' : '−'}${Math.abs(r.overlay)}` : ''}</span></td>
            ${cells(r).map((c) => `<td class="tg-m">${c}</td>`).join('')}
            <td class="tg-sc">${tierChip(r.tier)}<b>${nn(r.score) ? r.score.toFixed(0) : '—'}</b></td>
          </tr>`).join('')}</tbody></table></div>
        <div class="tg-foot"><span>Big number = forecast or today · second line = 10-year history or context</span><span>${tierChip('target')} ${window.WBTargets.TIERS.target}+</span><span>${tierChip('watch')} ${window.WBTargets.TIERS.watch}–${window.WBTargets.TIERS.target - 1}</span><span>${tierChip('pass')} below ${window.WBTargets.TIERS.watch}</span><em>Click a submarket for its full profile and property list.${S.msg ? ' · ' + E(S.msg) : ''}</em></div>
      </section>
      <section class="tg-sec"><div class="tg-hd"><h2><i></i>Map</h2><span class="tg-mut">RealPage submarket boundaries · color = tier, darker = in our buy-box · number = rank · click to open</span></div><div id="tg-map"></div></section>`;
    wire(view, R);
    drawMap(R);
    if (!inBand) { const a = document.querySelector('.wbi-rail .tab.active'); if (a) { a.classList.add('tg-poke'); requestAnimationFrame(() => a.classList.remove('tg-poke')); } }
    if (S.open) openModal(S.open);
  }

  function weightsPanel(R, ed) {
    const W = R.weights, SC = window.WBTargets.SCALES, tot = window.WBTargets.PILLARS.reduce((a, [k]) => a + (+W[k] || 0), 0);
    const sc = (k, u) => { const x = SC[k], b = R.base && R.base[k];
      if (!x.rel) { const f = (v) => (x.fmt === 'pct' ? (v * 100).toFixed(0) + '%' : v); return `${f(x.lo)} = 0 · ${f(x.hi)} = 100`; }
      if (x.rel === 'ratio') return `Market ${nn(b) ? (x.fmt === 'psf' ? psf(b) : (b * 100).toFixed(1) + '%') : '—'} = 50 · ±${(x.band * 100).toFixed(0)}% of it = 100 / 0`;
      const f = (v) => (x.fmt === 'num' ? (+v).toFixed(1) : (v * 100).toFixed(x.band < 0.01 ? 2 : 1).replace(/\.?0+$/, '')), uu = u || (x.fmt === 'num' ? '' : ' pts');
      return `Market ${nn(b) ? (x.fmt === 'num' ? f(b) : (b * 100).toFixed(1) + '%') : '—'} = 50 · ±${f(x.band)}${uu} = 100 / 0`; };
    const rows = [
      ['rent', 'Rent growth', `RealPage’s forecast effective rent growth to ${R.stabilized} counts 70%; the last 10 years count 30%. Each is scored against the whole market’s growth.`, `Forecast: ${sc('fwd')}/yr<br>10-yr: ${sc('hist')}/yr`],
      ['occ', 'Occupancy', `Forecast occupancy in ${R.delivery} counts 65%; the 10-year average counts 35%. Each is scored against the whole market.`, `Forecast: ${sc('ocD')}<br>10-yr: ${sc('ocAvg')}`],
      ['lvl', 'Rent level', 'Institutional asking rent per SF today (the same comps as feasibility) against the metro’s, unit-weighted across every submarket’s comps. Says whether the location already supports top-of-market rents.', sc('lvl')],
      ['sd', 'Demand', `Four parts, 25% each, forecast to ${R.delivery} and the last 10 years: units absorbed as a share of inventory (how deep renter demand is) and absorbed minus delivered (how tight it is). Each is scored against the whole market, so a submarket gets credit for renters moving in, not just for nothing being built.`, `Absorbed: ${sc('demF')} fcst · ${sc('demH')} 10-yr<br>Net: ${sc('netF')} fcst · ${sc('netH')} 10-yr`],
      ['lu', 'Lease-up pace', 'Occupied units ÷ months since first move-in (RealPage’s date), for each building of 150+ units with a first move-in in the last 3 years, read at 85% occupied or today. The submarket average is blended with 5 buildings’ worth of the metro average, so one or two buildings can’t carry the score. Scored against the metro average.', sc('pp12', ' units/mo')],
      ['feas', 'Feasibility', `RealPage’s property list sets the comps in each submarket; their rents come from the dashboard (CoStar plus your edits). Today’s rent is the unit-weighted asking rent per SF of institutional product: Class A or B, built in the last 10 years, 100+ units, 600 SF+ average unit (the YOC matrix’s rule), every product type. It’s measured against the rent the YOC matrix needs for ${E(S.product || S.cfg.product || 'Garden')}, the product picked at the top (the only thing that setting changes) (same costs and target yield). Rent growth stays on RealPage. The one absolute score: a deal clears or it doesn’t, whatever the market average.`, '30% short = 0 · clears = 100'],
    ];
    return `<div class="tg-how">
      <p class="tg-howp">Each metric is scored 0–100 against the whole market: matching the market is 50 (feasibility is the exception: clears or not). The six metric scores are weighted, then put on a curve: <b>a submarket that matches the market on everything scores 65</b>, and every point above or below the market moves the score about 0.86 points (so a submarket well ahead of the market lands in the 90s). The curve is fixed, the same in every market, so a weak market doesn’t get 90s by default. Team judgment adds or subtracts up to 10 points after the curve. <b>${window.WBTargets.TIERS.target} or more is a Target, ${window.WBTargets.TIERS.watch}–${window.WBTargets.TIERS.target - 1} Watch, below ${window.WBTargets.TIERS.watch} Pass.</b></p>
      <table class="tg-howt"><thead><tr><th>Metric</th><th>What it measures</th><th>Scoring scale</th><th class="num">Weight</th></tr></thead><tbody>
      ${rows.map(([k, l, what, scale]) => `<tr><td><b>${l}</b></td><td>${what}</td><td>${scale}</td><td class="num"><span class="tg-win"><input type="number" min="0" max="100" step="1" data-w="${k}" value="${W[k]}"${ed ? '' : ' disabled'}>%</span></td></tr>`).join('')}
      <tr class="tg-tot"><td colspan="3">Total</td><td class="num ${tot === 100 ? 'ok' : 'bad'}">${tot}%${tot === 100 ? ' ✓' : ` · needs ${tot < 100 ? 100 - tot + ' more' : tot - 100 + ' less'}`}</td></tr>
      </tbody></table>
      ${ed ? `<div class="tg-howa"><button type="button" class="tg-btn tg-wsave"${tot === 100 ? '' : ' disabled'}>Save weights for the team</button><button type="button" class="tg-btn tg-ghost tg-wreset">Back to defaults</button>${tot === 100 ? '' : '<span class="tg-warn">Weights must total 100% to save.</span>'}</div>` : ''}
    </div>`;
  }

  // ---------- submarket profile (modal) ----------
  function openModal(g) {
    const R = S.R; const r = R && R.rows.find((x) => x.geo === g); if (!r) return;
    S.open = g;
    let m = document.getElementById('tg-modal');
    if (!m) { m = document.createElement('div'); m.id = 'tg-modal'; m.className = 'tg-modal'; document.body.appendChild(m); m.addEventListener('click', (e) => { if (e.target === m) closeModal(); }); }
    const d = r.d, T = (window.__WBD.RP_FORECAST || {})[g] || {}, ed = canEdit(), now = R.now;
    const ser = (k, a, b) => { const o = []; for (let y = a; y <= b; y++) o.push([y, T[y] ? T[y][k] : null]); return o; };
    const props = propsIn(g).sort((a, b) => (b.yearBuilt || 0) - (a.yearBuilt || 0) || (b.units || 0) - (a.units || 0));
    const projs = ((S.extras.pipeline && S.extras.pipeline.projects) || []).filter((p) => p.sm === g && !/pre-planned/i.test(p.st || '')).sort((a, b) => (b.u || 0) - (a.u || 0));
    const card = (k, title, big, sub, chart) => `<div class="tg-mc"><div class="tg-mch"><span>${title}</span><span class="tg-msc" title="This metric’s score out of 100, weighted ${R.weights[k]}%">${nn(r.p[k]) ? r.p[k].toFixed(0) : '—'}<small>/100</small></span></div><div class="tg-mcv">${big}</div><div class="tg-mcs">${sub}</div>${chart || ''}</div>`;
    const ov = r.overlay || 0;
    m.innerHTML = `<div class="tg-mbox" role="dialog" aria-modal="true" aria-label="${E(g)}">
      <div class="tg-mhd"><div><div class="tg-meb">Submarket profile · RealPage</div><h2>${E(g)}</h2>
        <div class="tg-mmeta">${tierChip(r.tier)} <b>${nn(r.score) ? r.score.toFixed(0) : '—'}</b> <span>#${r.rank} of ${R.rows.length}</span>${r.buybox ? '<em class="tg-bb">Buy-box</em>' : ''}<span>${int(d.eu)} existing units · ${int(d.uc)} under construction · ${E(r.product)} is what’s being built</span></div></div>
        <button type="button" class="tg-x" aria-label="Close">×</button></div>
      <div class="tg-mbody">
        <div class="tg-mcs5">
          ${card('rent', 'Rent growth', `${sgn(r.m.fwd)}<small>/yr</small>`, `forecast ${now}–${R.stabilized}<br>last 10 yrs: ${sgn(r.m.hist)}/yr`, lineChart([{ pts: ser('eR', now - 10, now), c: '#1D1247' }, { pts: ser('eR', now, R.stabilized), c: '#432890', dash: 1 }], { split: now, l0: now - 10, l1: R.stabilized }))}
          ${card('occ', 'Occupancy', pct1(d.ocD), `forecast for ${R.delivery}<br>last 10 yrs avg: ${pct1(d.ocAvg)} (gold line)`, lineChart([{ pts: ser('oc', now - 10, now), c: '#1D1247' }, { pts: ser('oc', now, R.delivery), c: '#432890', dash: 1 }], { split: now, ref: d.ocAvg, l0: now - 10, l1: R.delivery }))}
          ${card('lvl', 'Rent level', nn(r.m.lvl) ? `${psf(r.m.lvl)}<small> /SF</small>` : '—', nn(r.m.lvl) && nn(R.metroRent) ? `institutional asking rent vs the metro’s ${psf(R.metroRent)} · ${r.m.lvl >= R.metroRent ? '+' : '−'}${Math.abs((r.m.lvl / R.metroRent - 1) * 100).toFixed(0)}%<br>same comps as feasibility (${srcTag(d)})` : 'no institutional comps', nn(r.m.lvl) && nn(R.metroRent) ? `<div class="tg-fb"><div><span>${E(g.split('/')[0])}</span><i style="width:${Math.min(100, r.m.lvl / Math.max(r.m.lvl, R.metroRent) * 100).toFixed(0)}%"></i></div><div><span>Metro</span><i class="n" style="width:${Math.min(100, R.metroRent / Math.max(r.m.lvl, R.metroRent) * 100).toFixed(0)}%"></i></div></div>` : '')}
          ${card('sd', 'Demand', `${kfmt(d.dmF)}<small> absorbed</small>`, `forecast ${yrs2(now + 1, R.delivery)}: ${kfmt(d.dmF)} absorbed (${pct1(d.eu ? d.dmF / d.eu : null)} of inventory) − ${kfmt(d.spF)} delivered = ${net(d.dmF - d.spF)} net<br>last 10 yrs: ${kfmt(d.dmH)} absorbed − ${kfmt(d.spH)} = ${net(d.dmH - d.spH)} net`, barsSD(g, R) + '<div class="tg-key"><span><i class="s"></i>Delivered</span><span><i class="d"></i>Absorbed</span><span>shaded = forecast</span></div>')}
          ${card('lu', 'Lease-up pace', nn(d.pp12) ? `${d.pp12.toFixed(1)}<small> units/mo</small>` : '—', `occupied units ÷ months since first move-in, ${d.luN || 'no'} lease-up${d.luN === 1 ? '' : 's'} in the last 3 years${nn(d.luRaw) ? `: own average ${d.luRaw.toFixed(1)}, blended with the metro’s ${d.metroPace.toFixed(1)}` : `, so the metro’s ${nn(d.metroPace) ? d.metroPace.toFixed(1) : ''}`}${d.luN && d.luN < 3 ? '. Thin sample: read with care' : ''}`, (d.luB || []).length ? `<div class="tg-lub">${d.luB.slice().sort((a, b) => b.s.localeCompare(a.s)).slice(0, 6).map((b) => `<div><span title="${E(b.nm)}">${E(b.nm)}</span><b>${b.pace.toFixed(1)}</b><em>from ${b.s} · ${b.mo} mo${b.done ? '' : ', leasing'}</em></div>`).join('')}</div>` : '')}
          ${card('feas', 'Feasibility', nn(d.aRent) ? `${psf(d.aRent)}<small> /SF</small>` : '—', `CoStar asking rent today (${srcTag(d)}) vs ${psf(d.need)} needed for ${E(r.product)} · ${d.clears ? '✓ clears' : nn(r.m.gap) ? `✗ ${Math.abs(r.m.gap * 100).toFixed(0)}% short` : ''}`, nn(d.aRent) && nn(d.need) ? `<div class="tg-fb"><div><span>Comps today</span><i style="width:${Math.min(100, d.aRent / Math.max(d.aRent, d.need) * 100).toFixed(0)}%"></i></div><div><span>Needed</span><i class="n" style="width:${Math.min(100, d.need / Math.max(d.aRent, d.need) * 100).toFixed(0)}%"></i></div></div>` : '')}
        </div>
        <div class="tg-msec"><h3>Where it is <span class="tg-mut">RealPage submarket boundary · properties by status</span></h3>
          <div id="tg-mmap"></div>
          <div class="tg-key tg-mkey"><span><i style="background:#1D1247"></i>Existing</span><span><i style="background:#432890"></i>Lease-up</span><span><i style="background:#C99A2E"></i>Under construction</span><span><i style="background:#e9cf8f"></i>Proposed</span><span><i class="ln"></i>Other submarkets</span></div>
        </div>
        <div class="tg-msec" id="tg-psec">${propSection(r, props)}</div>
        <div class="tg-msec"><h3>Pipeline (RealPage) <span class="tg-ct">${projs.length}</span></h3>
          ${projs.length ? `<table class="tg-ptab"><thead><tr><th>Project</th><th>Status</th><th class="num">Units</th><th>Developer</th><th>Finish</th></tr></thead><tbody>${projs.map((p) => `<tr><td><b>${E(p.nm || p.ad)}</b><span class="tg-sub">${E(p.ad || '')}${p.ci ? ' · ' + E(p.ci) : ''}</span></td><td>${E(p.st)}</td><td class="num">${int(p.u)}</td><td>${E(p.dv || '—')}</td><td>${E(p.cf || '—')}</td></tr>`).join('')}</tbody></table>` : '<div class="tg-mut">Nothing under construction or planned.</div>'}
        </div>
        <div class="tg-msec tg-team"><h3>Team view</h3>
          ${ed ? `<div class="tg-teamrow"><label class="lt-pill"><span>Adjust</span><select class="tg-ov">${[-10, -5, 0, 5, 10].map((v) => `<option value="${v}"${v === ov ? ' selected' : ''}>${v > 0 ? '+' : ''}${v} pts</option>`).join('')}</select></label>
            <label class="tg-bbl"><input type="checkbox" class="tg-bbx"${r.buybox ? ' checked' : ''}> In our buy-box</label></div>
            <textarea class="tg-note" rows="2" placeholder="Why (location quality, what we've seen on the ground, a broker's read)">${E(r.note)}</textarea>
            <div><button type="button" class="tg-btn tg-tsave">Save</button></div>`
          : `<div>${ov ? `Adjusted ${ov > 0 ? '+' : ''}${ov} pts. ` : ''}${E(r.note) || '<span class="tg-mut">No team note.</span>'}</div>`}
        </div>
      </div></div>`;
    document.documentElement.classList.add('wb-lock');
    m.classList.add('on');
    drawModalMap(g, props);
    m.querySelector('.tg-x').onclick = closeModal;
    wireRows(m); wireProps(m, r, props);
    const ts = m.querySelector('.tg-tsave'); if (ts) ts.onclick = async () => {
      const ovv = +m.querySelector('.tg-ov').value, note = m.querySelector('.tg-note').value.trim(), inBB = m.querySelector('.tg-bbx').checked;
      const overlay = Object.assign({}, S.cfg.overlay || {}); if (ovv) overlay[g] = ovv; else delete overlay[g];
      const notes = Object.assign({}, S.cfg.notes || {}); if (note) notes[g] = note; else delete notes[g];
      const bb = new Set(S.cfg.buybox || []); if (inBB) bb.add(g); else bb.delete(g);
      try { await saveCfg({ overlay, notes, buybox: [...bb] }, g); } catch (e) { S.msg = 'Couldn’t save: ' + (e.message || e); }
      render();
    };
  }
  function geoLayer() { const B = S.extras && S.extras.boundaries && S.extras.boundaries.geo; return B && B.features && B.features.length ? B : null; }
  function drawModalMap(g, props) {
    const el = document.getElementById('tg-mmap'); if (!el || typeof L === 'undefined') return;
    if (S.mmap) { try { S.mmap.remove(); } catch (e) { /* gone */ } S.mmap = null; }
    const map = L.map(el, { scrollWheelZoom: false }); S.mmap = map; ctrlZoom(map);
    map.setView([39.74, -104.99], 10);   // a view must exist before vector layers are added
    (typeof wbStreetLayer === 'function' ? wbStreetLayer() : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png')).addTo(map);
    const B = geoLayer(); let fit = null;
    if (B) {
      L.geoJSON(B, { filter: (f) => f.properties.sm !== g, style: { color: '#8b86a0', weight: 1, fillOpacity: 0, dashArray: '3 3' }, interactive: false }).addTo(map);
      const me = L.geoJSON(B, { filter: (f) => f.properties.sm === g, style: { color: '#432890', weight: 3, fillColor: '#432890', fillOpacity: 0.08 }, interactive: false }).addTo(map);
      if (me.getLayers().length) fit = me.getBounds();
    }
    const COL = { Existing: '#1D1247', 'Lease-up': '#432890', 'Under construction': '#C99A2E', Proposed: '#e9cf8f' };
    const pts = [];
    props.forEach((p) => {
      if (!nn(+p.lat) || !nn(+p.lng)) return;
      const ph = phaseLbl(p); pts.push([+p.lat, +p.lng]);
      L.circleMarker([+p.lat, +p.lng], { radius: Math.max(4, Math.min(11, Math.sqrt(p.units || 100) / 2.2)), color: '#fff', weight: 1.5, fillColor: COL[ph] || '#1D1247', fillOpacity: 0.92 })
        .bindTooltip(`<b>${E(p.name || p.address)}</b><br>${E(ph)} · ${int(p.units)} units${p.yearBuilt ? ' · ' + p.yearBuilt : ''}${nn(p.avgAskingSF) ? ' · ' + psf(p.avgAskingSF) + '/SF' : ''}`, { direction: 'top' })
        .on('click', () => { closeModal(); (window.openPropertyPage || window.openDetail)(p.id); })
        .addTo(map);
    });
    if (pts.length >= 3) fit = L.latLngBounds(pts).pad(0.15); else if (!fit && pts.length) fit = L.latLngBounds(pts);
    if (fit) map.fitBounds(fit.pad(0.05)); else map.setView([39.74, -104.99], 10);
    setTimeout(() => { try { map.invalidateSize(); if (fit) map.fitBounds(fit.pad(0.05)); } catch (e) { /* closed */ } }, 120);
  }
  function closeModal() { if (S.mmap) { try { S.mmap.remove(); } catch (e) { /* gone */ } S.mmap = null; } S.open = null; const m = document.getElementById('tg-modal'); if (m) m.classList.remove('on'); document.documentElement.classList.remove('wb-lock'); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.open) closeModal(); });

  function wire(view, R) {
    view.querySelectorAll('.tg-table tbody tr').forEach((tr) => { tr.onclick = () => { S.msg = ''; openModal(tr.dataset.geo); }; });
    const sh = view.querySelector('.tg-show'); if (sh) sh.onchange = () => { S.show = sh.value; render(); };
    const pr = view.querySelector('.tg-prod'); if (pr) pr.onchange = () => { S.product = pr.value; render(); };
    const dy = view.querySelector('.tg-dy'); if (dy) dy.onchange = async () => { S.cfg.delivery = +dy.value; try { await saveCfg({ delivery: +dy.value }, 'delivery year'); } catch (e) { S.msg = 'Couldn’t save: ' + (e.message || e); } render(); };
    const wb = view.querySelector('.tg-wbtn'); if (wb) wb.onclick = () => { S.weightsOpen = !S.weightsOpen; render(); };
    view.querySelectorAll('[data-w]').forEach((inp) => { inp.onchange = () => { S.cfg.weights = Object.assign({}, R.weights, { [inp.dataset.w]: Math.max(0, Math.round(+inp.value || 0)) }); render(); }; });
    const ws = view.querySelector('.tg-wsave'); if (ws) ws.onclick = async () => { try { await saveCfg({ weights: S.cfg.weights || R.weights }, 'weights'); } catch (e) { S.msg = 'Couldn’t save: ' + (e.message || e); } render(); };
    const wr = view.querySelector('.tg-wreset'); if (wr) wr.onclick = () => { S.cfg.weights = Object.assign({}, window.WBTargets.DEFAULT_WEIGHTS); render(); };
  }

  function drawMap(R) {
    const el = document.getElementById('tg-map'); if (!el || typeof L === 'undefined') return;
    if (S.map) { try { S.map.remove(); } catch (e) { /* gone */ } S.map = null; }
    // submarket centers from RealPage's own properties
    const acc = {};
    Object.values((window.__WBD && window.__WBD.RP_PROPERTIES) || {}).forEach((p) => { if (!p || !p.sm || !nn(p.la) || !nn(p.ln)) return; const a = (acc[p.sm] = acc[p.sm] || { la: 0, ln: 0, n: 0 }); a.la += p.la; a.ln += p.ln; a.n++; });
    const pts = R.rows.filter((r) => acc[r.geo]).map((r) => ({ r, la: acc[r.geo].la / acc[r.geo].n, ln: acc[r.geo].ln / acc[r.geo].n }));
    if (!pts.length) { el.innerHTML = '<div class="tg-mut" style="padding:20px">No locations.</div>'; return; }
    const map = L.map(el, { zoomControl: true, scrollWheelZoom: false }); S.map = map; ctrlZoom(map);
    map.setView([39.74, -104.99], 9);
    (typeof wbStreetLayer === 'function' ? wbStreetLayer() : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png')).addTo(map);
    const maxU = Math.max(...pts.map((p) => p.r.d.eu || 0), 1);
    const COL = { target: '#432890', watch: '#9b85d6', pass: '#b8b4c8', na: '#d8d5e2' };
    const B = geoLayer();
    if (B) {
      const byGeo = Object.fromEntries(R.rows.map((r) => [r.geo, r]));
      const lay = L.geoJSON(B, {
        style: (f) => { const r = byGeo[f.properties.sm]; return { color: '#fff', weight: 1.5, fillColor: COL[r ? r.tier : 'na'], fillOpacity: r && r.buybox ? 0.62 : 0.38 }; },
        onEachFeature: (f, l) => { const r = byGeo[f.properties.sm]; if (!r) return; l.bindTooltip(`<b>#${r.rank} ${E(r.geo)}</b><br>${TIER[r.tier]} · ${nn(r.score) ? r.score.toFixed(0) : '—'}${r.buybox ? ' · buy-box' : ''}`, { sticky: true }); l.on('click', () => openModal(r.geo)); l.on('mouseover', () => l.setStyle({ weight: 3, color: '#1D1247' })); l.on('mouseout', () => lay.resetStyle(l)); },
      }).addTo(map);
      lay.eachLayer((l) => { const r = byGeo[l.feature.properties.sm]; if (!r) return; const c = (acc[r.geo] ? L.latLng(acc[r.geo].la / acc[r.geo].n, acc[r.geo].ln / acc[r.geo].n) : l.getBounds().getCenter());
        L.marker(c, { icon: L.divIcon({ className: 'tg-mlab tg-mlab2', html: `<span>${r.rank}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false }).addTo(map); });
      const core = L.latLngBounds(pts.map((p) => [p.la, p.ln])).pad(0.12);
      map.fitBounds(core);
      setTimeout(() => { try { map.invalidateSize(); map.fitBounds(core); } catch (e) { /* gone */ } }, 600);
      return;
    }
    pts.forEach(({ r, la, ln }) => {
      const rad = 10 + Math.sqrt((r.d.eu || 0) / maxU) * 22;
      const mkr = L.circleMarker([la, ln], { radius: rad, color: '#fff', weight: 2, fillColor: COL[r.tier], fillOpacity: r.buybox ? 0.9 : 0.55 }).addTo(map);
      mkr.bindTooltip(`<b>#${r.rank} ${E(r.geo)}</b><br>${TIER[r.tier]} · ${nn(r.score) ? r.score.toFixed(0) : '—'}`, { direction: 'top' });
      mkr.on('click', () => openModal(r.geo));
      L.marker([la, ln], { icon: L.divIcon({ className: 'tg-mlab', html: `<span>${r.rank}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false }).addTo(map);
    });
    map.fitBounds(L.latLngBounds(pts.map((p) => [p.la, p.ln])).pad(0.15));
    setTimeout(() => map.invalidateSize(), 80); setTimeout(() => { try { map.invalidateSize(); map.fitBounds(L.latLngBounds(pts.map((p) => [p.la, p.ln])).pad(0.15)); } catch (e) { /* gone */ } }, 600);
  }

  window.wbTargetsRender = render;
})();
