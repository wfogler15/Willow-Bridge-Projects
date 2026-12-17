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
  function compute() {
    const R = window.WBTargets.score({ trends: (window.__WBD && window.__WBD.RP_FORECAST) || {}, extras: S.extras || {}, required, cfg: S.cfg || {}, delivery: S.cfg.delivery || nowYear() + 3, now: nowYear() });
    R.rows.forEach((r) => { r.note = (S.cfg.notes || {})[r.geo] || ''; });
    return R;
  }

  // ---------- pieces ----------
  const tierChip = (t) => `<span class="tg-tier tg-${t}">${TIER[t]}</span>`;
  const bar = (v) => (nn(v) ? `<span class="tg-pb"><i style="width:${Math.max(3, v).toFixed(0)}%"></i></span><b>${v.toFixed(0)}</b>` : '<b class="tg-mut">—</b>');
  function sparkRent(g, D1) {
    const T = (window.__WBD.RP_FORECAST || {})[g] || {}, now = nowYear();
    const ys = []; for (let y = now - 10; y <= D1; y++) if (T[y] && nn(T[y].eR)) ys.push([y, T[y].eR]);
    if (ys.length < 3) return '';
    const W = 300, H = 74, P = 4, xs = ys.map((v) => v[0]), vs = ys.map((v) => v[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), v0 = Math.min(...vs), v1 = Math.max(...vs);
    const X = (x) => P + (x - x0) / (x1 - x0 || 1) * (W - 2 * P), Y = (v) => H - P - (v - v0) / (v1 - v0 || 1) * (H - 2 * P);
    const act = ys.filter((v) => v[0] <= now), fc = ys.filter((v) => v[0] >= now);
    const line = (a) => a.map((v) => `${X(v[0]).toFixed(1)},${Y(v[1]).toFixed(1)}`).join(' ');
    return `<svg class="tg-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Effective rent ${x0}–${x1}"><polyline points="${line(act)}" fill="none" stroke="#1D1247" stroke-width="2"/><polyline points="${line(fc)}" fill="none" stroke="#432890" stroke-width="2" stroke-dasharray="4 3"/><circle cx="${X(now)}" cy="${Y((T[now] || {}).eR)}" r="3" fill="#432890"/></svg>
      <div class="tg-spark-ax"><span>${x0}</span><span>today $${int((T[now] || {}).eR)}/mo</span><span>${x1} $${int((T[x1] || {}).eR)}/mo</span></div>`;
  }
  function deliveriesBars(r, R) {
    const DL = (S.extras && S.extras.deliveries) || {}, q = r.d.nearQ || [];
    if (!q.length) return '<div class="tg-mut">No delivery schedule.</div>';
    const qs = DL.quarters || [], start = Math.max(0, qs.length - (DL.geos && DL.geos[r.geo] ? DL.geos[r.geo].q.length : 0));
    const nowQ = `${Math.floor(new Date().getMonth() / 3) + 1}Q${String(nowYear()).slice(2)}`; let i0 = qs.indexOf(nowQ); if (i0 < 0) i0 = Math.max(0, qs.length - 8);
    const mx = Math.max(1, ...q);
    return `<div class="tg-dl">${q.map((v, i) => `<div class="tg-dlc" title="${qs[i0 + i] || ''}: ${int(v)} units"><i style="height:${(v / mx * 100).toFixed(0)}%"></i><span>${(qs[i0 + i] || '').replace(/Q(\d\d)$/, "Q'$1")}</span></div>`).join('')}</div>`;
  }

  // ---------- render ----------
  async function render() {
    const view = document.getElementById('view-targets'); if (!view) return;
    if (!window.WBTargets) { view.innerHTML = '<div class="tg-empty">Loading…</div>'; return; }
    if (!S.extras || S.market !== mk()) { view.innerHTML = '<div class="tg-empty">Loading RealPage submarket data…</div>'; try { await load(); } catch (e) { view.innerHTML = `<div class="tg-empty">Couldn’t load: ${E(e.message || e)}</div>`; return; } }
    const R = compute(), rows = R.rows.filter((r) => S.show === 'all' || r.buybox);
    if (!R.rows.length) { view.innerHTML = '<div class="tg-empty">No RealPage submarket data for this market yet. Load the RealPage annual file (and the asset class, pipeline, deliveries and lease-up files) through Upload data.</div>'; return; }
    if (!S.sel || !R.rows.find((r) => r.geo === S.sel)) S.sel = R.rows[0].geo;
    const sel = R.rows.find((r) => r.geo === S.sel);
    const targets = R.rows.filter((r) => r.tier === 'target'), ed = canEdit(), now = nowYear();
    const kpi = (l, v, u, sub) => `<div class="kpi"><div class="kpi-label">${l}</div><div class="kpi-value">${v}${u ? `<span class="unit">${u}</span>` : ''}</div><div class="kpi-sub">${sub}</div></div>`;
    const W = R.weights, wsum = Object.values(W).reduce((a, b) => a + (+b || 0), 0) || 1;
    const dyOpts = [now + 2, now + 3, now + 4].map((y) => `<option value="${y}"${y === R.delivery ? ' selected' : ''}>Delivering ${y}</option>`).join('');
    const kpiInner = `
        ${kpi('Submarkets scored', R.rows.length, '', `${E((window.__WBD && window.__WBD.title) || '')} · RealPage`)}
        ${kpi('Targets', targets.length, '', E(targets.slice(0, 3).map((r) => r.geo.split('/')[0]).join(', ')) + (targets.length > 3 ? '…' : ''))}
        ${kpi('Delivery year', R.delivery, '', `scored on ${R.delivery} conditions, ${R.stabilized} rents`)}
        ${kpi('Metro rent growth', nn(R.metro.fwd) ? (R.metro.fwd * 100).toFixed(1) : '—', nn(R.metro.fwd) ? '%/yr' : '', `${now}–${R.stabilized} · RealPage forecast`)}
        ${kpi('Metro occupancy', nn(R.metro.ocD) ? (R.metro.ocD * 100).toFixed(1) : '—', nn(R.metro.ocD) ? '%' : '', `in ${R.delivery} · ${nn(R.metro.oc0) ? (R.metro.oc0 * 100).toFixed(1) + '% today' : ''}`)}`;
    // the shell moves the view's first KPI row into the dark band; once it's there, update it in place
    const held = document.getElementById('tg-kpis'), inBand = held && !view.contains(held);
    if (inBand) held.innerHTML = kpiInner;
    view.innerHTML = `
      ${inBand ? '' : `<div class="kpi-row" id="tg-kpis">${kpiInner}</div>`}

      <section class="tg-sec">
        <div class="tg-hd"><h2><i></i>Submarket ranking <span class="tg-ct">${rows.length}</span></h2>
          <div class="tg-ctl">
            <label class="lt-pill"><span>Show</span><select class="tg-show"><option value="all"${S.show === 'all' ? ' selected' : ''}>All submarkets</option><option value="buybox"${S.show === 'buybox' ? ' selected' : ''}>Our buy-box only</option></select></label>
            <label class="lt-pill"><span>Score</span><select class="tg-dy"${ed ? '' : ' disabled'}>${dyOpts}</select></label>
            <button type="button" class="tg-btn tg-wbtn">Weights ${S.weightsOpen ? '▴' : '▾'}</button>
          </div></div>
        ${S.weightsOpen ? `<div class="tg-weights">${window.WBTargets.PILLARS.map(([k, l]) => `<label><span>${l}</span><input type="number" min="0" max="60" step="5" data-w="${k}" value="${W[k]}"${ed ? '' : ' disabled'}><em>${Math.round(W[k] / wsum * 100)}%</em></label>`).join('')}
          ${ed ? '<button type="button" class="tg-btn tg-wsave">Save weights</button><button type="button" class="tg-btn tg-ghost tg-wreset">Reset</button>' : '<span class="tg-mut">View only</span>'}</div>` : ''}
        <div class="table-scroll"><table class="tg-table">
          <thead><tr><th class="num" style="width:44px">#</th><th style="width:24%">Submarket</th><th style="width:86px">Tier</th><th class="tg-ans" style="width:118px">Score</th>
            ${window.WBTargets.PILLARS.map(([k, l]) => `<th style="width:108px" title="${l}, weight ${Math.round(W[k] / wsum * 100)}%">${l}</th>`).join('')}
            <th class="num">Class A rent</th><th class="num">Rent needed</th><th class="num">Occ. ${R.delivery}</th><th class="num">Supply to ${R.delivery}</th></tr></thead>
          <tbody>${rows.map((r) => `<tr data-geo="${E(r.geo)}" class="${r.geo === S.sel ? 'on' : ''}">
            <td class="num tg-rk">${r.rank}</td>
            <td><b>${E(r.geo)}</b><span class="tg-sub">${r.buybox ? '<em class="tg-bb">Buy-box</em>' : ''}${E(r.product)}${r.overlay ? ` · team ${r.overlay > 0 ? '+' : '−'}${Math.abs(r.overlay)}` : ''}</span></td>
            <td>${tierChip(r.tier)}</td>
            <td class="tg-sc">${nn(r.score) ? `<span class="tg-sbar"><i class="tg-${r.tier}" style="width:${r.score.toFixed(0)}%"></i></span><b>${r.score.toFixed(0)}</b>` : '—'}</td>
            ${window.WBTargets.PILLARS.map(([k]) => `<td class="tg-p">${bar(r.p[k])}</td>`).join('')}
            <td class="num">${psf(r.d.aRent)}<span class="tg-u">/SF</span></td>
            <td class="num">${psf(r.d.need)}<span class="tg-u">/SF</span></td>
            <td class="num">${pct1(r.d.ocD)}</td>
            <td class="num">${pct1(r.m.spPct)}<span class="tg-u"> of inv.</span></td>
          </tr>`).join('')}</tbody></table></div>
        <div class="tg-foot"><span>${tierChip('target')} top ~30%</span><span>${tierChip('watch')} next ~40%</span><span>${tierChip('pass')} the rest</span><em>Pillars are 0–100 ranks among ${E((window.__WBD && window.__WBD.title) || 'the market')}’s submarkets. Click a row for the detail.${S.msg ? ' · ' + E(S.msg) : ''}</em></div>
      </section>

      <div class="tg-two">
        <section class="tg-sec tg-mapsec"><div class="tg-hd"><h2><i></i>Map</h2><span class="tg-mut">Bubble size = existing units</span></div><div id="tg-map"></div></section>
        <section class="tg-sec tg-det">${detail(sel, R, ed)}</section>
      </div>

      <section class="tg-sec tg-meth"><div class="tg-hd"><h2><i></i>Method</h2><span class="tg-mut">RealPage annual ${E((S.extras.asset_class && S.extras.asset_class.asOf) || '')} · pipeline ${E((S.extras.pipeline && S.extras.pipeline.asOf) || '')}</span></div>
        <div class="tg-mgrid">
          <div><b>Rent growth · ${Math.round(W.rent / wsum * 100)}%</b><p>RealPage’s forecast effective rent growth from ${now} to ${R.stabilized} (the stabilization year), plus Class A’s trailing year.</p></div>
          <div><b>Occupancy · ${Math.round(W.occ / wsum * 100)}%</b><p>Forecast occupancy in the delivery year, and the change from today.</p></div>
          <div><b>Supply risk · ${Math.round(W.supply / wsum * 100)}%</b><p>Forecast supply to delivery, deliveries in the next 8 quarters, and the planned and pre-planned pipeline (discounted), each as a share of inventory. Less is better.</p></div>
          <div><b>Demand depth · ${Math.round(W.demand / wsum * 100)}%</b><p>Forecast absorption to delivery as a share of inventory, absorption net of supply, and how fast lease-ups fill (units per property per month, last 12 months).</p></div>
          <div><b>Feasibility · ${Math.round(W.feas / wsum * 100)}%</b><p>Class A effective rent per SF today against the rent the YOC matrix needs for the product the pipeline is building there (same costs and target yield as the matrix).</p></div>
          <div><b>Team view</b><p>Each submarket can carry a ±10 point adjustment with a note, shown separately from the data. Tiers come from rank: top ~30% Target, next ~40% Watch.</p></div>
        </div></section>`;
    wire(view, R);
    drawMap(R);
    if (!inBand) { const a = document.querySelector('.wbi-rail .tab.active'); if (a) { a.classList.add('tg-poke'); requestAnimationFrame(() => a.classList.remove('tg-poke')); } }
  }

  function detail(r, R, ed) {
    if (!r) return '';
    const d = r.d, m = r.m, PIL = window.WBTargets.PILLARS;
    const why = {
      rent: `${sgn(m.fwd)}/yr to ${R.stabilized} · Class A ${sgn(m.aTrail)} last year`,
      occ: `${pct1(d.ocD)} in ${R.delivery} (${nn(m.ocChg) ? (m.ocChg >= 0 ? '+' : '−') + Math.abs(m.ocChg * 10000).toFixed(0) + ' bps' : '—'})`,
      supply: `${pct1(m.spPct)} of inventory to ${R.delivery} · ${int(d.near)} units in 8 qtrs · ${int(d.uc)} under construction`,
      demand: `${pct1(m.dmPct)} absorbed to ${R.delivery} · lease-ups ${nn(d.pp12) ? d.pp12.toFixed(1) + '/property/mo' : 'n/a'}`,
      feas: `${psf(d.aRent)} Class A vs ${psf(d.need)} needed (${r.product}) · ${sgn(m.gap, 0)}`,
    };
    const projs = ((S.extras.pipeline && S.extras.pipeline.projects) || []).filter((p) => p.sm === r.geo && !/pre-planned/i.test(p.st || '')).sort((a, b) => (b.u || 0) - (a.u || 0)).slice(0, 6);
    const ov = r.overlay || 0;
    return `<div class="tg-hd"><h2><i></i>${E(r.geo)}</h2><span>${tierChip(r.tier)} <b class="tg-big">${nn(r.score) ? r.score.toFixed(0) : '—'}</b><span class="tg-mut"> · #${r.rank}</span></span></div>
      <div class="tg-dbody">
        <div class="tg-why">${PIL.map(([k, l]) => `<div class="tg-wr"><span class="tg-wl">${l}</span><span class="tg-wb">${bar(r.p[k])}</span><span class="tg-wt">${why[k]}</span></div>`).join('')}</div>
        <div class="tg-dgrid">
          <div><div class="tg-dl-h">Effective rent, history and RealPage forecast</div>${sparkRent(r.geo, R.stabilized)}</div>
          <div><div class="tg-dl-h">Units delivering, next 8 quarters</div>${deliveriesBars(r, R)}</div>
        </div>
        <div class="tg-dl-h">Under construction and planned (${projs.length ? 'largest' : 'none'})</div>
        ${projs.length ? `<table class="tg-pt"><tbody>${projs.map((p) => `<tr><td><b>${E(p.nm || p.ad)}</b><span class="tg-sub">${E(p.ci || '')}${p.dv ? ' · ' + E(p.dv) : ''}</span></td><td class="num">${int(p.u)}</td><td>${E(p.st)}</td><td>${p.cf ? 'done ' + E(p.cf) : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="tg-mut">Nothing under construction or planned in RealPage’s pipeline.</div>'}
        <div class="tg-team">
          <div class="tg-dl-h">Team view</div>
          ${ed ? `<div class="tg-teamrow"><label class="lt-pill"><span>Adjust</span><select class="tg-ov">${[-10, -5, 0, 5, 10].map((v) => `<option value="${v}"${v === ov ? ' selected' : ''}>${v > 0 ? '+' : ''}${v} pts</option>`).join('')}</select></label>
            <label class="tg-bbl"><input type="checkbox" class="tg-bbx"${r.buybox ? ' checked' : ''}> In our buy-box</label></div>
            <textarea class="tg-note" rows="2" placeholder="Why (location quality, what we've seen on the ground, a broker's read)">${E(r.note)}</textarea>
            <button type="button" class="tg-btn tg-tsave">Save</button>`
          : `<div>${ov ? `Adjusted ${ov > 0 ? '+' : ''}${ov} pts. ` : ''}${E(r.note) || '<span class="tg-mut">No team note.</span>'}</div>`}
        </div>
      </div>`;
  }

  function wire(view, R) {
    view.querySelectorAll('.tg-table tbody tr').forEach((tr) => { tr.onclick = () => { S.sel = tr.dataset.geo; S.msg = ''; render(); }; });
    const sh = view.querySelector('.tg-show'); if (sh) sh.onchange = () => { S.show = sh.value; render(); };
    const dy = view.querySelector('.tg-dy'); if (dy) dy.onchange = async () => { S.cfg.delivery = +dy.value; try { await saveCfg({ delivery: +dy.value }, 'delivery year'); } catch (e) { S.msg = 'Couldn’t save: ' + (e.message || e); } render(); };
    const wb = view.querySelector('.tg-wbtn'); if (wb) wb.onclick = () => { S.weightsOpen = !S.weightsOpen; render(); };
    view.querySelectorAll('[data-w]').forEach((inp) => { inp.oninput = () => { S.cfg.weights = Object.assign({}, R.weights, { [inp.dataset.w]: Math.max(0, +inp.value || 0) }); clearTimeout(S.t); S.t = setTimeout(render, 350); }; });
    const ws = view.querySelector('.tg-wsave'); if (ws) ws.onclick = async () => { try { await saveCfg({ weights: S.cfg.weights || R.weights }, 'weights'); } catch (e) { S.msg = 'Couldn’t save: ' + (e.message || e); } render(); };
    const wr = view.querySelector('.tg-wreset'); if (wr) wr.onclick = () => { S.cfg.weights = Object.assign({}, window.WBTargets.DEFAULT_WEIGHTS); render(); };
    const ts = view.querySelector('.tg-tsave'); if (ts) ts.onclick = async () => {
      const g = S.sel, ov = +view.querySelector('.tg-ov').value, note = view.querySelector('.tg-note').value.trim(), inBB = view.querySelector('.tg-bbx').checked;
      const overlay = Object.assign({}, S.cfg.overlay || {}); if (ov) overlay[g] = ov; else delete overlay[g];
      const notes = Object.assign({}, S.cfg.notes || {}); if (note) notes[g] = note; else delete notes[g];
      const bb = new Set(S.cfg.buybox || []); if (inBB) bb.add(g); else bb.delete(g);
      try { await saveCfg({ overlay, notes, buybox: [...bb] }, g); } catch (e) { S.msg = 'Couldn’t save: ' + (e.message || e); }
      render();
    };
  }

  function drawMap(R) {
    const el = document.getElementById('tg-map'); if (!el || typeof L === 'undefined') return;
    if (S.map) { try { S.map.remove(); } catch (e) { /* gone */ } S.map = null; }
    // submarket centers from RealPage's own properties
    const acc = {};
    Object.values((window.__WBD && window.__WBD.RP_PROPERTIES) || {}).forEach((p) => { if (!p || !p.sm || !nn(p.la) || !nn(p.ln)) return; const a = (acc[p.sm] = acc[p.sm] || { la: 0, ln: 0, n: 0 }); a.la += p.la; a.ln += p.ln; a.n++; });
    const pts = R.rows.filter((r) => acc[r.geo]).map((r) => ({ r, la: acc[r.geo].la / acc[r.geo].n, ln: acc[r.geo].ln / acc[r.geo].n }));
    if (!pts.length) { el.innerHTML = '<div class="tg-mut" style="padding:20px">No locations.</div>'; return; }
    const map = L.map(el, { zoomControl: true, scrollWheelZoom: false }); S.map = map;
    (typeof wbStreetLayer === 'function' ? wbStreetLayer() : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png')).addTo(map);
    const maxU = Math.max(...pts.map((p) => p.r.d.eu || 0), 1);
    const COL = { target: '#432890', watch: '#9b85d6', pass: '#b8b4c8', na: '#d8d5e2' };
    pts.forEach(({ r, la, ln }) => {
      const rad = 10 + Math.sqrt((r.d.eu || 0) / maxU) * 22;
      const mkr = L.circleMarker([la, ln], { radius: rad, color: r.geo === S.sel ? '#1D1247' : '#fff', weight: r.geo === S.sel ? 3 : 2, fillColor: COL[r.tier], fillOpacity: r.buybox ? 0.9 : 0.55 }).addTo(map);
      mkr.bindTooltip(`<b>#${r.rank} ${E(r.geo)}</b><br>${TIER[r.tier]} · ${nn(r.score) ? r.score.toFixed(0) : '—'}`, { direction: 'top' });
      mkr.on('click', () => { S.sel = r.geo; render(); });
      L.marker([la, ln], { icon: L.divIcon({ className: 'tg-mlab', html: `<span>${r.rank}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false }).addTo(map);
    });
    map.fitBounds(L.latLngBounds(pts.map((p) => [p.la, p.ln])).pad(0.15));
    setTimeout(() => map.invalidateSize(), 80); setTimeout(() => { try { map.invalidateSize(); map.fitBounds(L.latLngBounds(pts.map((p) => [p.la, p.ln])).pad(0.15)); } catch (e) { /* gone */ } }, 600);
  }

  window.wbTargetsRender = render;
})();
