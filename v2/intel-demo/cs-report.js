/* Comp set report (Dec 2026): a deck-ready 16:9 PDF of the open comp set, printed from this page.
   One section per page, long tables continue on their own pages, nothing runs off a page.
   Cover with map and headline figures · Rent comps · Asking rent by unit type · Lease-up outlook · Pipeline · Sale comps (investment, land).
   Rent per SF leads, monthly rent second; concessions in weeks free. Data comes from compsets.js (window.wbCsReport). */
(function () {
  'use strict';
  const E = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ok = (v) => v != null && !isNaN(v) && v !== '';
  const n0 = (v) => (ok(v) ? Math.round(v).toLocaleString('en-US') : '–');
  const usd = (v) => (ok(v) ? '$' + Math.round(v).toLocaleString('en-US') : '–');
  const psf = (v) => (ok(v) ? '$' + (+v).toFixed(2) : '–');
  const pct = (v, d = 1) => (ok(v) ? (+v).toFixed(d) + '%' : '–');
  const wk = (v) => (ok(v) ? (+v).toFixed(1) : '–');
  const mUSD = (v) => (!ok(v) ? '–' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : usd(v));
  const kUSD = (v) => (ok(v) ? '$' + Math.round(v / 1000).toLocaleString('en-US') + 'K' : '–');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const my = (d) => (d ? MON[d.getMonth()] + ' ' + d.getFullYear() : '–');
  const sMon = (s) => { if (!s) return '–'; const [y, m] = String(s).split('-'); return MON[+m - 1] + ' ' + y; };
  const chunk = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out.length ? out : [[]]; };
  const wavg = (rows, f, w) => { let s = 0, t = 0; rows.forEach((r) => { const v = f(r), x = w(r); if (ok(v) && x) { s += v * x; t += x; } }); return t ? s / t : null; };
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const letter = (i) => (i < LETTERS.length ? LETTERS[i] : LETTERS[Math.floor(i / LETTERS.length) - 1] + LETTERS[i % LETTERS.length]);

  window.wbCsPrint = async function (cs, opts) {
    const phone = !!(opts && opts.size === 'phone');
    if (!cs || typeof window.wbCsReport !== 'function') return;
    const btn = document.querySelector('.csx-pdfbtn'); const btnTxt = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Building PDF…'; }
    let R;
    try { R = await window.wbCsReport(cs); } finally { if (btn) { btn.disabled = false; btn.textContent = btnTxt; } }
    const W = window.__WBD || {};
    const today = new Date(), todayS = today.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const rent = R.ex.slice().sort((a, b) => (b.p.avgAskingSF || 0) - (a.p.avgAskingSF || 0));
    rent.forEach((r, i) => { r.n = i + 1; });
    const uc = R.pipe.uc.slice().sort((a, b) => (a.dl || Infinity) - (b.dl || Infinity));
    uc.forEach((r, i) => { r.L = letter(i); });
    const S = R.stats || {};
    const subs = [...new Set(rent.map((r) => r.p.submarket).filter(Boolean))];
    const yrs = rent.map((r) => r.p.yearBuilt).filter(Boolean);
    const subline = [subs.length === 1 ? subs[0] : subs.length ? subs.length + ' submarkets' : W.title, rent.length + ' rent comps', n0(S.units) + ' units', yrs.length ? (Math.min(...yrs) === Math.max(...yrs) ? Math.min(...yrs) : Math.min(...yrs) + '–' + Math.max(...yrs)) : null].filter(Boolean).join('   ·   ');
    const asOf = (() => { const d = rent.map((r) => r.p.costarAsOf).filter(Boolean).sort().pop(); return d ? new Date(d + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null; })();

    let page = 0;
    const pages = [];
    const head = (section, cont) => `<header><div><p class="k">${E(section)}${cont ? `<span class="ct">${E(cont)}</span>` : ''}</p><h2>${E(cs.name)}</h2></div><img src="shared/wb-mark.png" alt=""></header>`;
    const foot = (note) => `<footer><span>${E(note)}</span><span>Willow Bridge Property Company · Confidential · ${E(todayS)} · <b>${++page}</b></span></footer>`;
    const SRC = 'Source: CoStar' + (asOf ? ' (' + asOf + ')' : '') + ' and Willow Bridge research. Averages weighted by units; rent per SF by square feet. Concessions as weeks free on a 12-month lease.';
    const strip = (items) => `<div class="strip">${items.map(([l, v, s]) => `<div><p class="l">${l}</p><p class="v">${v}</p>${s ? `<p class="s">${s}</p>` : ''}</div>`).join('')}</div>`;
    const cont = (k, n) => (n > 1 ? `${k + 1} of ${n}` : '');

    // ---------- 1. cover ----------
    const kpi = (l, v, s) => `<div class="ck"><p class="l">${l}</p><p class="v">${v}</p>${s ? `<p class="s">${s}</p>` : ''}</div>`;
    const occN = rent.filter((r) => ok(r.occ)).length;
    pages.push(`<section class="pg cover">
      <div class="cv-l">
        <img class="cv-mark" src="shared/wb-mark.png" alt="">
        <p class="cv-k">Rent comp set</p>
        <h1>${E(cs.name)}</h1>
        <p class="cv-sub">${E(subline)}</p>
        ${R.site ? `<p class="cv-site"><span>★</span>${E(R.site.name || 'Site')}</p>` : ''}
        <div class="cks">
          ${kpi('Asking rent', psf(S.ask) + '<small>/SF</small>', ok(S.askU) ? usd(S.askU) + ' per month' : '')}
          ${kpi('Effective rent', psf(S.eff) + '<small>/SF</small>', ok(S.ask) && ok(S.eff) ? (((S.ask - S.eff) / S.ask) * 100).toFixed(1) + '% below asking' : 'Net of concessions')}
          ${kpi('Concessions', wk(S.wks) + '<small> wks free</small>', rent.filter((r) => r.wks > 0.25).length + ' of ' + rent.length + ' offering')}
          ${kpi('Occupancy', pct(S.occ) , occN ? 'Stabilized and leasing up' : '')}
          ${kpi('Average unit', n0(S.sf) + '<small> SF</small>', ok(S.units) ? n0(S.units) + ' units' : '')}
          ${kpi('Under construction', n0(R.pipe.ucU) + '<small> units</small>', R.pipe.base ? ((R.pipe.ucU / R.pipe.base) * 100).toFixed(1) + '% of ' + E(R.pipe.bl) : uc.length + ' projects')}
        </div>
        <p class="cv-foot">Willow Bridge Property Company<span>${E(todayS)}</span></p>
      </div>
      <div class="cv-r"><div id="csr-map"></div>
        <div class="cv-key"><span><i class="ex"></i>Rent comp</span>${uc.length ? '<span><i class="uc"></i>Under construction</span>' : ''}${R.site ? '<span><i class="st">★</i>Site</span>' : ''}</div></div>
    </section>`);

    // ---------- 2. rent comps ----------
    if (rent.length) {
      const PER = 9, parts = chunk(rent, PER);
      const th = `<tr><th class="no">#</th><th class="nm">Property</th><th>Built</th><th>Units</th><th>Avg SF</th><th>Occ.</th><th class="g">Asking $/SF</th><th>$/mo</th><th class="g">Eff. $/SF</th><th>$/mo</th><th>Wks free</th></tr>`;
      const tag = (r) => (r.pre ? `<em class="tg pre">Pre-leasing${r.dl ? ' · delivers ' + my(r.dl) : ''}</em>` : r.lease ? '<em class="tg lu">Lease-up</em>' : '');
      const tr = (r) => `<tr><td class="no"><i class="pin">${r.n}</i></td><td class="nm"><b>${E(r.p.name || '')}</b>${tag(r)}<span>${E([r.p.address, r.p.owner].filter(Boolean).join(' · '))}</span></td>
        <td>${r.p.yearBuilt || '–'}</td><td>${n0(r.p.units)}</td><td>${n0(r.p.avgUnitSF)}</td><td>${r.pre ? (ok(r.p.preLeasing) ? pct(r.p.preLeasing, 0) + ' pre' : '–') : pct(r.occ)}</td>
        <td class="g"><b>${psf(r.p.avgAskingSF)}</b></td><td>${usd(r.p.avgAskingUnit)}</td><td class="g"><b>${psf(r.p.avgEffectiveSF)}</b></td><td>${usd(r.p.avgEffectiveUnit)}</td><td>${wk(r.wks)}</td></tr>`;
      const avg = `<tr class="avg"><td></td><td class="nm"><b>Set average</b><span>${rent.length} properties · weighted by units</span></td><td>${yrs.length ? Math.round(wavg(rent, (r) => r.p.yearBuilt, (r) => r.p.units)) : '–'}</td><td>${n0(S.units)}</td><td>${n0(S.sf)}</td><td>${pct(S.occ)}</td>
        <td class="g"><b>${psf(S.ask)}</b></td><td>${usd(S.askU)}</td><td class="g"><b>${psf(S.eff)}</b></td><td>${usd(wavg(rent, (r) => r.p.avgEffectiveUnit, (r) => r.p.units))}</td><td>${wk(S.wks)}</td></tr>`;
      parts.forEach((part, k) => pages.push(`<section class="pg">${head('Rent comps', cont(k, parts.length))}
        ${k === 0 ? strip([['Asking', psf(S.ask) + '<small>/SF</small>', usd(S.askU) + '/mo'], ['Effective', psf(S.eff) + '<small>/SF</small>', usd(wavg(rent, (r) => r.p.avgEffectiveUnit, (r) => r.p.units)) + '/mo'], ['Occupancy', pct(S.occ), ''], ['Concessions', wk(S.wks) + '<small> wks</small>', ''], ['Avg unit', n0(S.sf) + '<small> SF</small>', '']]) : ''}
        <table class="t"><colgroup><col style="width:4%"><col style="width:30%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:7%"><col style="width:9%"><col style="width:8%"><col style="width:9%"><col style="width:8%"><col style="width:7%"></colgroup>
        <thead>${th}</thead><tbody>${part.map(tr).join('')}${k === parts.length - 1 ? avg : ''}</tbody></table>${foot(SRC)}</section>`));
    }

    // ---------- 3. asking rent by unit type ----------
    const types = [['Studio', 'studioRent', 'studioSF', 'unitsStudio'], ['1 bed', 'oneRent', 'oneSF', 'units1Bed'], ['2 bed', 'twoRent', 'twoSF', 'units2Bed'], ['3 bed', 'threeRent', 'threeSF', 'units3Bed']]
      .filter((t) => rent.some((r) => ok(r.p[t[1]])));
    if (types.length && rent.length) {
      const cell = (p, t) => { const r = p[t[1]], sf = p[t[2]]; if (!ok(r)) return '<td class="mx">–</td>'; return `<td class="mx"><b>${psf(sf ? r / sf : null)}</b><span>${usd(r)} · ${n0(sf)} SF</span></td>`; };
      const tAvg = (t) => { const xs = rent.filter((r) => ok(r.p[t[1]]) && r.p[t[2]]); const w = (r) => r.p[t[3]] || r.p.units || 1; const den = xs.reduce((a, r) => a + w(r), 0); if (!den) return '<td class="mx">–</td>';
        const rr = xs.reduce((a, r) => a + r.p[t[1]] * w(r), 0) / den, sf = xs.reduce((a, r) => a + r.p[t[2]] * w(r), 0) / den; return `<td class="mx"><b>${psf(rr / sf)}</b><span>${usd(rr)} · ${n0(sf)} SF</span></td>`; };
      const parts = chunk(rent, 11);
      parts.forEach((part, k) => pages.push(`<section class="pg">${head('Asking rent by unit type', cont(k, parts.length))}
        <table class="t mix"><colgroup><col style="width:4%"><col style="width:${36 - types.length}%">${types.map(() => `<col style="width:${(60 + types.length) / types.length}%">`).join('')}</colgroup>
        <thead><tr><th class="no">#</th><th class="nm">Property</th>${types.map((t) => `<th class="mx">${t[0]}</th>`).join('')}</tr></thead>
        <tbody>${part.map((r) => `<tr><td class="no"><i class="pin">${r.n}</i></td><td class="nm"><b>${E(r.p.name || '')}</b><span>${[r.p.yearBuilt, r.p.units ? n0(r.p.units) + ' units' : ''].filter(Boolean).join(' · ')}</span></td>${types.map((t) => cell(r.p, t)).join('')}</tr>`).join('')}
        ${k === parts.length - 1 ? `<tr class="avg"><td></td><td class="nm"><b>Set average</b><span>Weighted by units of each type</span></td>${types.map(tAvg).join('')}</tr>` : ''}</tbody></table>${foot('Asking rent per SF, with monthly rent and average unit size under it. ' + SRC)}</section>`));
    }

    // ---------- 4. lease-up outlook ----------
    const O = R.O;
    if (O && (O.cur.length || O.fut.length)) {
      const rows = O.cur.map((x) => ({ x, kind: 'now' })).concat(O.fut.map((x) => ({ x, kind: 'next' })));
      const starts = rows.map((r) => +(r.x.start || today)), ends = rows.flatMap((r) => [r.x.atV, r.x.l && !r.x.l.done ? r.x.l.stab : null].filter(Boolean).map(Number));
      const t0 = new Date(Math.max(Math.min(...starts, +today), +today - 3 * 365 * 86400000)); t0.setDate(1);
      const t1 = new Date(Math.max(...ends, +today + 180 * 86400000));
      const span = (t1 - t0) / 0.84 || 1, X = (d) => Math.max(0, Math.min(100, ((+d - t0) / span) * 100));
      const ticks = []; for (let y = t0.getFullYear() + 1; y <= t1.getFullYear() + 1; y++) { const d = new Date(y, 0, 1); if (X(d) > 2 && X(d) < 98 && Math.abs(X(d) - X(today)) > 5) ticks.push(d); }
      const grid = `<div class="tl-ax">${ticks.map((d) => `<span style="left:${X(d)}%">${d.getFullYear()}</span>`).join('')}<span class="today" style="left:${X(today)}%">Today</span></div>`;
      const endLbl = (d, txt, cls) => (X(d) > 90 ? `<b class="end ${cls || ''}" style="right:${(100 - X(d)).toFixed(2)}%;margin-right:6px;margin-left:0">${txt}</b>` : `<b class="end ${cls || ''}" style="left:${X(d)}%">${txt}</b>`);
      const bar = (r) => {
        const x = r.x, s0 = x.start || today, l = x.l || {}, end = x.atV;
        let h = '';
        if (r.kind === 'now') {
          h += `<i class="seg done" style="left:${X(s0)}%;width:${Math.max(0.6, X(today) - X(s0))}%"></i>`;
          if (end && !l.done) h += `<i class="seg ahead" style="left:${X(today)}%;width:${Math.max(0.6, X(end) - X(today))}%"></i>${endLbl(end, my(end))}`;
          if (l.done) h += `<b class="end ok" style="left:${X(today)}%">Stabilized</b>`;
        } else {
          if (x.begun && x.begun < s0) h += `<i class="seg build" style="left:${X(x.begun)}%;width:${Math.max(0.6, X(s0) - X(x.begun))}%"></i>`;
          if (end) h += `<i class="seg next" style="left:${X(s0)}%;width:${Math.max(0.6, X(end) - X(s0))}%"></i>${endLbl(end, my(end))}`;
        }
        return `<div class="tl-bar"><i class="tl-today" style="left:${X(today)}%"></i>${h}</div>`;
      };
      const label = (r) => { const p = r.x.p; const L = r.kind === 'next' ? (uc.find((u) => u.p === p) || {}).L : null; const n = r.kind === 'now' ? (rent.find((q) => q.p === p) || {}).n : null;
        return `<td class="nm">${n ? `<i class="pin">${n}</i>` : L ? `<i class="pin uc">${L}</i>` : ''}<b>${E(p.name || '')}</b><span>${n0(p.units)} units · ${r.kind === 'now' ? 'leasing since ' + my(r.x.start) : 'delivers ' + my(r.x.dv || r.x.start)}</span></td>`; };
      const stat = (r) => { const l = r.x.l || {}; return r.kind === 'now' ? `<td>${pct(l.o, 0)}</td><td>${ok(l.v) ? l.v.toFixed(1) : '–'}</td>` : `<td>–</td><td>–</td>`; };
      const parts = chunk(rows, 8);
      parts.forEach((part, k) => pages.push(`<section class="pg">${head('Lease-up outlook', cont(k, parts.length))}
        ${k === 0 ? strip([['Leasing now', n0(O.uNow) + '<small> units</small>', O.cur.length + (O.cur.length === 1 ? ' property' : ' properties') + (O.uNow ? ' · ' + ((O.leased / O.uNow) * 100).toFixed(0) + '% occupied' : '')], ['Pace now', ok(O.vNow) && O.vNow ? O.vNow.toFixed(0) + '<small> leases/mo</small>' : '–', 'Combined, since leasing began'], ['Coming', n0(O.uNext) + '<small> units</small>', O.fut.length + ' under construction'], [`All at 95% · ${O.V}/mo`, O.lastV ? my(O.lastV) : '–', 'Every property at the assumed pace']]) : ''}
        <table class="t tl"><colgroup><col style="width:27%"><col style="width:7%"><col style="width:7%"><col style="width:59%"></colgroup>
        <thead><tr><th class="nm">Property</th><th>Occ.</th><th>Leases/mo</th><th class="tlh">${grid}</th></tr></thead>
        <tbody>${part.map((r) => `<tr>${label(r)}${stat(r)}<td class="tlc">${bar(r)}</td></tr>`).join('')}</tbody></table>
        <div class="tl-key"><span><i class="done"></i>Leased to date</span><span><i class="ahead"></i>To 95% at ${O.V} leases/mo</span><span><i class="build"></i>Under construction</span><span><i class="next"></i>Lease-up after delivery at ${O.V}/mo</span></div>
        ${foot('Stabilization is 95% occupied. Leasing now: pace is units leased since leasing began. Under construction: leasing starts at delivery at the assumed pace. ' + SRC)}</section>`));
    }

    // ---------- 5. pipeline ----------
    if (uc.length || R.pipe.pr.length) {
      const P = R.pipe, rel = (n) => (P.base ? ((n / P.base) * 100).toFixed(1) + '% of ' + P.bl + ' inventory' : '');
      const next = uc.find((r) => r.dl && r.dl >= new Date(Date.now() - 31 * 86400000));
      const parts = chunk(uc, 9);
      parts.forEach((part, k) => pages.push(`<section class="pg">${head('Pipeline', cont(k, parts.length))}
        ${k === 0 ? strip([['Under construction', n0(P.ucU) + '<small> units</small>', rel(P.ucU) || uc.length + ' projects'], ['Delivering in 12 months', n0(P.in12) + '<small> units</small>', rel(P.in12)], ['Next delivery', next ? my(next.dl) : '–', next ? next.p.name : ''], ['Proposed', n0(P.prU) + '<small> units</small>', P.pr.length + ' projects · not counted as supply']]) : ''}
        ${part.length ? `<table class="t"><colgroup><col style="width:4%"><col style="width:30%"><col style="width:20%"><col style="width:12%"><col style="width:8%"><col style="width:6%"><col style="width:10%"><col style="width:10%"></colgroup>
        <thead><tr><th class="no"></th><th class="nm">Under construction</th><th class="lt">Developer</th><th class="lt">Type</th><th>Units</th><th>Stories</th><th>Start</th><th>Completion</th></tr></thead>
        <tbody>${part.map((r) => `<tr><td class="no"><i class="pin uc">${r.L}</i></td><td class="nm"><b>${E(r.p.name || '')}</b><span>${E([r.p.address, r.p.submarket].filter(Boolean).join(' · '))}</span></td><td class="lt">${E(r.p.developer || '–')}</td><td class="lt">${E(r.p.style || '–')}</td><td>${n0(r.p.units)}</td><td>${r.p.stories || '–'}</td><td>${my(r.begun)}</td><td><b>${my(r.dl)}</b></td></tr>`).join('')}
        ${k === parts.length - 1 ? `<tr class="avg"><td></td><td class="nm"><b>Total under construction</b><span>${uc.length} projects</span></td><td></td><td></td><td>${n0(P.ucU)}</td><td></td><td></td><td></td></tr>` : ''}</tbody></table>` : '<p class="none">Nothing under construction in this set’s pipeline area.</p>'}
        ${foot('Under construction only; proposed projects are listed on the cover figure and not counted as supply. ' + SRC)}</section>`));
    }

    // ---------- 6. sale comps ----------
    const inv = R.sales.filter((s) => s.x.comp_type === 'investment').sort((a, b) => String(b.x.sale_date).localeCompare(String(a.x.sale_date)));
    const land = R.sales.filter((s) => s.x.comp_type === 'land').sort((a, b) => String(b.x.sale_date).localeCompare(String(a.x.sale_date)));
    const dist = (s) => (ok(s.d) ? s.d.toFixed(1) + ' mi' : '–');
    const fromTxt = R.site ? 'from ' + (R.site.name || 'the site') : 'from the center of the set';
    if (inv.length) {
      const avgPPU = wavg(inv, (s) => s.ppu, (s) => +s.x.units || 1), caps = inv.map((s) => s.cap).filter(ok);
      const parts = chunk(inv, 9);
      parts.forEach((part, k) => pages.push(`<section class="pg">${head('Sale comps · Investment', cont(k, parts.length))}
        ${k === 0 ? strip([['Sales', String(inv.length), 'Closed, most recent first'], ['Average price per unit', kUSD(avgPPU), 'Weighted by units'], ['Average cap rate', caps.length ? (caps.reduce((a, b) => a + b, 0) / caps.length).toFixed(2) + '%' : '–', caps.length + ' with a reported cap'], ['Total volume', mUSD(inv.reduce((a, s) => a + (+s.x.sale_price || 0), 0)), '']]) : ''}
        <table class="t"><colgroup><col style="width:9%"><col style="width:27%"><col style="width:7%"><col style="width:7%"><col style="width:10%"><col style="width:9%"><col style="width:7%"><col style="width:16%"><col style="width:8%"></colgroup>
        <thead><tr><th class="lt">Sold</th><th class="nm">Property</th><th>Units</th><th>Built</th><th>Price</th><th class="g">$/unit</th><th>Cap</th><th class="lt">Buyer</th><th>Distance</th></tr></thead>
        <tbody>${part.map((s) => `<tr><td class="lt">${sMon(s.x.sale_date)}</td><td class="nm"><b>${E(s.x.name || s.x.address || '')}</b><span>${E([s.x.address, s.x.submarket || s.x.city].filter(Boolean).join(' · '))}</span></td><td>${n0(s.x.units)}</td><td>${s.x.year_built || '–'}</td><td>${mUSD(+s.x.sale_price)}</td><td class="g"><b>${kUSD(s.ppu)}</b></td><td>${ok(s.cap) ? (+s.cap).toFixed(2) + '%' : '–'}</td><td class="lt sm">${E(s.x.buyer || '–')}</td><td>${dist(s)}</td></tr>`).join('')}</tbody></table>
        ${foot('Closed sales only. Distance ' + fromTxt + '. Source: CoStar, brokers and Willow Bridge research.')}</section>`));
    }
    if (land.length) {
      const parts = chunk(land, 9);
      parts.forEach((part, k) => pages.push(`<section class="pg">${head('Sale comps · Land', cont(k, parts.length))}
        ${k === 0 ? strip([['Sales', String(land.length), 'Closed, most recent first'], ['Average price per unit', kUSD(wavg(land, (s) => s.ppu, (s) => +(s.x.proposed_units || s.x.units) || 1)), 'Per planned unit'], ['Average $/land SF', psf(wavg(land, (s) => +s.x.price_per_land_sf || null, () => 1)), ''], ['Total volume', mUSD(land.reduce((a, s) => a + (+s.x.sale_price || 0), 0)), '']]) : ''}
        <table class="t"><colgroup><col style="width:9%"><col style="width:27%"><col style="width:7%"><col style="width:8%"><col style="width:10%"><col style="width:9%"><col style="width:8%"><col style="width:14%"><col style="width:8%"></colgroup>
        <thead><tr><th class="lt">Sold</th><th class="nm">Site</th><th>Acres</th><th>Units</th><th>Price</th><th class="g">$/unit</th><th>$/land SF</th><th class="lt">Buyer</th><th>Distance</th></tr></thead>
        <tbody>${part.map((s) => { const un = +(s.x.proposed_units || s.x.units) || null; return `<tr><td class="lt">${sMon(s.x.sale_date)}</td><td class="nm"><b>${E(s.x.name || s.x.address || '')}</b><span>${E([s.x.address, s.x.submarket || s.x.city].filter(Boolean).join(' · '))}</span></td><td>${ok(+s.x.acres) && +s.x.acres ? (+s.x.acres).toFixed(2) : '–'}</td><td>${n0(un)}</td><td>${mUSD(+s.x.sale_price)}</td><td class="g"><b>${kUSD(s.ppu)}</b></td><td>${+s.x.price_per_land_sf ? psf(+s.x.price_per_land_sf) : '–'}</td><td class="lt sm">${E(s.x.buyer || '–')}</td><td>${dist(s)}</td></tr>`; }).join('')}</tbody></table>
        ${foot('Closed sales only. Units are planned units where known. Distance ' + fromTxt + '. Source: CoStar, brokers and Willow Bridge research.')}</section>`));
    }

    // ---------- print ----------
    document.getElementById('cs-report') && document.getElementById('cs-report').remove();
    document.getElementById('cs-report-css') && document.getElementById('cs-report-css').remove();
    const st = document.createElement('style'); st.id = 'cs-report-css'; st.textContent = phone ? CSS.replace('@page { size: 13.333in 7.5in; margin: 0; }', '') + PHONE_CSS : CSS; document.head.appendChild(st);
    const el = document.createElement('div'); el.id = 'cs-report'; if (phone) el.className = 'phone'; el.innerHTML = pages.join(''); document.body.appendChild(el);
    el.style.cssText = 'display:block;position:fixed;left:-20000px;top:0;';
    // the cover map: a Mapbox static image (prints sharp every time); the free tile map is the fallback
    const host = document.getElementById('csr-map');
    let map = null, tiles = null, waitImg = null;
    const pinsStatic = () => {
      const o = [];
      rent.forEach((r) => { if (r.p.lat != null && r.n <= 99) o.push(`pin-m-${r.n}+1d1247(${(+r.p.lng).toFixed(5)},${(+r.p.lat).toFixed(5)})`); });
      uc.forEach((r) => { if (r.p.lat != null && /^[A-Z]$/.test(r.L)) o.push(`pin-m-${r.L.toLowerCase()}+d08a12(${(+r.p.lng).toFixed(5)},${(+r.p.lat).toFixed(5)})`); });
      if (R.site) o.push(`pin-l-star+432890(${(+R.site.lng).toFixed(5)},${(+R.site.lat).toFixed(5)})`);
      return o;
    };
    try {
      const tok = typeof window.wbMapboxToken === 'function' ? await window.wbMapboxToken() : null;
      const o = pinsStatic();
      if (tok && o.length) {
        const url = `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/${encodeURIComponent(o.join(',')).replace(/%2C/g, ',').replace(/%2B/g, '+').replace(/%28/g, '(').replace(/%29/g, ')')}/auto/1100x1000@2x?padding=90,90,120,90&logo=false&access_token=${tok}`;
        host.innerHTML = `<img class="csr-static" alt="" src="${url}"><span class="csr-attr">© Mapbox © OpenStreetMap</span>`;
        const img = host.querySelector('img');
        waitImg = new Promise((res) => { img.onload = () => res(true); img.onerror = () => res(false); });
      }
    } catch (e) { waitImg = null; }
    const leafletMap = () => {
      try {
        host.innerHTML = '';
        map = L.map(host, { zoomControl: false, attributionControl: false, fadeAnimation: false, zoomAnimation: false, zoomSnap: 0.25 });
        tiles = (typeof wbEsriLightGray === 'function' ? wbEsriLightGray() : L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}')).addTo(map);   // raster tiles: they print, vector maps don't
        const pts = [];
        rent.forEach((r) => { if (r.p.lat == null) return; pts.push([r.p.lat, r.p.lng]); L.marker([r.p.lat, r.p.lng], { icon: L.divIcon({ className: 'csr-pin', html: `<span>${r.n}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] }), zIndexOffset: 500 }).addTo(map); });
        uc.forEach((r) => { if (r.p.lat == null) return; pts.push([r.p.lat, r.p.lng]); L.marker([r.p.lat, r.p.lng], { icon: L.divIcon({ className: 'csr-pin uc', html: `<span>${r.L}</span>`, iconSize: [20, 20], iconAnchor: [10, 10] }), zIndexOffset: 400 }).addTo(map); });
        if (R.site) { pts.push([R.site.lat, R.site.lng]); L.marker([R.site.lat, R.site.lng], { icon: L.divIcon({ className: 'csr-site', html: '<span>★</span>', iconSize: [28, 28], iconAnchor: [14, 14] }), zIndexOffset: 1000 }).addTo(map); }
        map.invalidateSize();
        if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 15, animate: false });
        else if (pts.length) map.setView(pts[0], 14, { animate: false });
        else map.setView(W.center || [39.74, -104.99], 11, { animate: false });
      } catch (e) { console.warn('[report] map', e); }
    };
    let done = false;
    const go = () => {
      if (done) return; done = true;
      el.style.cssText = '';
      const cleanup = () => { try { map && map.remove(); } catch (e) {} el.remove(); st.remove(); window.removeEventListener('afterprint', cleanup); };
      window.addEventListener('afterprint', cleanup);
      const t = document.title; document.title = 'Willow Bridge - ' + cs.name + ' comp set' + (phone ? ' (phone)' : '');
      setTimeout(() => { window.print(); document.title = t; }, 250);
    };
    if (waitImg && await Promise.race([waitImg, new Promise((r) => setTimeout(() => r(false), 8000))])) { go(); return; }
    leafletMap();
    let pending = 0;
    if (tiles && typeof tiles.eachLayer === 'function') tiles.eachLayer((l) => { pending++; l.once('load', () => { if (--pending <= 0) setTimeout(go, 400); }); });
    else if (tiles && tiles.once) tiles.once('load', () => setTimeout(go, 400));
    setTimeout(go, 7000);
  };

  // Phone size (Dec 10): a tall narrow page that reads on a phone without zooming. Same sections, stacked;
  // tables keep the columns that matter on a tour (rent $/SF first) and run onto the next page when long.
  const PHONE_CSS = `
  @page { size: 4.6in 10in; margin: 0; }
  #cs-report.phone .pg { width:4.6in; height:auto; min-height:10in; padding:0.32in 0.28in 0.3in; overflow:visible; }
  #cs-report.phone header { flex-direction:column; align-items:flex-start; gap:6px; }
  #cs-report.phone header h2 { font-size:17pt; }
  #cs-report.phone header img { display:none; }
  #cs-report.phone footer { flex-direction:column; gap:4px; font-size:6.5pt; margin-top:0.2in; }
  #cs-report.phone .strip { display:grid; grid-template-columns:1fr 1fr; gap:0.14in 0.16in; }
  #cs-report.phone .strip > div { padding:0; border-left:0; border-top:1px solid #e3e1ea; padding-top:6px; }
  #cs-report.phone .strip .v { font-size:15pt; }
  #cs-report.phone table.t { table-layout:auto; font-size:8.5pt; }
  #cs-report.phone table.t col { width:auto !important; }
  #cs-report.phone table.t td, #cs-report.phone table.t th { padding:5px 4px; }
  #cs-report.phone table.t td.nm { white-space:normal; }
  #cs-report.phone table.t tr { break-inside:avoid; page-break-inside:avoid; }
  #cs-report.phone table.t:not(.mix):not(.tl) thead th:nth-child(n+3):nth-child(-n+5), #cs-report.phone table.t:not(.mix):not(.tl) tbody td:nth-child(n+3):nth-child(-n+5) { display:none; }
  #cs-report.phone table.t:not(.mix):not(.tl) thead th:nth-child(n+9), #cs-report.phone table.t:not(.mix):not(.tl) tbody td:nth-child(n+9) { display:none; }
  #cs-report.phone .cover { flex-direction:column; min-height:10in; }
  #cs-report.phone .cv-l { width:auto; padding:0.4in 0.32in 0.3in; }
  #cs-report.phone .cover h1 { font-size:24pt; }
  #cs-report.phone .cks { gap:0.14in 0.2in; }
  #cs-report.phone .ck .v { font-size:15pt; }
  #cs-report.phone .cv-r { flex:none; height:4in; }
  #cs-report.phone .cv-key { left:0.15in; bottom:0.15in; font-size:7pt; gap:8px; }
  #cs-report.phone table.tl th.tlh, #cs-report.phone table.tl td.tlc { display:none; }
  `;
  const CSS = `
  @page { size: 13.333in 7.5in; margin: 0; }
  #cs-report { display:none; }
  @media print {
    html, body { margin:0 !important; padding:0 !important; background:#fff !important; }
    body > *:not(#cs-report) { display:none !important; }
    #cs-report { display:block !important; position:static !important; }
  }
  #cs-report { font-family: Aptos, 'Aptos Display', Inter, 'Segoe UI', Arial, sans-serif; color:#1D1247; line-height:1.25; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  #cs-report * { box-sizing:border-box; }
  #cs-report .pg { width:13.333in; height:7.5in; padding:0.5in 0.6in 0.42in; display:flex; flex-direction:column; overflow:hidden; background:#fff; page-break-after:always; break-after:page; position:relative; }
  #cs-report .pg:last-child { page-break-after:auto; break-after:auto; }
  #cs-report header { display:flex; justify-content:space-between; align-items:flex-end; padding-bottom:0.12in; border-bottom:1.5px solid #1D1247; margin-bottom:0.22in; flex:none; }
  #cs-report header .k { margin:0 0 3px; font-size:10pt; font-weight:600; letter-spacing:.08em; text-transform:uppercase; color:#432890; }
  #cs-report header .k .ct { margin-left:10px; color:#8a86a0; letter-spacing:.04em; font-weight:500; }
  #cs-report header h2 { margin:0; font-size:22pt; font-weight:600; letter-spacing:-.01em; }
  #cs-report header img { height:0.42in; }
  #cs-report footer { margin-top:auto; padding-top:0.1in; border-top:1px solid #e3e1ea; display:flex; justify-content:space-between; gap:0.4in; font-size:7.5pt; color:#7d7994; flex:none; }
  #cs-report footer span:first-child { max-width:8in; }
  #cs-report footer b { color:#1D1247; font-weight:600; }
  #cs-report .strip { display:flex; gap:0; margin:0 0 0.2in; flex:none; }
  #cs-report .strip > div { flex:1; padding:0 0.2in; border-left:1px solid #e3e1ea; }
  #cs-report .strip > div:first-child { padding-left:0; border-left:0; }
  #cs-report .strip .l { margin:0; font-size:8pt; font-weight:600; letter-spacing:.06em; text-transform:uppercase; color:#7d7994; }
  #cs-report .strip .v { margin:3px 0 1px; font-size:19pt; font-weight:600; letter-spacing:-.01em; }
  #cs-report .strip .v small, #cs-report .ck .v small { font-size:.5em; font-weight:500; color:#5a5672; margin-left:1px; }
  #cs-report .strip .s { margin:0; font-size:8pt; color:#7d7994; }
  #cs-report table.t { width:100%; border-collapse:collapse; table-layout:fixed; font-size:9pt; }
  #cs-report table.t th { font-size:7.5pt; font-weight:600; letter-spacing:.05em; text-transform:uppercase; color:#7d7994; text-align:right; padding:0 6px 6px; border-bottom:1px solid #1D1247; white-space:nowrap; }
  #cs-report table.t td { text-align:right; padding:6px 6px; border-bottom:1px solid #eceaf2; vertical-align:middle; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-variant-numeric:tabular-nums; }
  #cs-report table.t .nm, #cs-report table.t .lt { text-align:left; }
  #cs-report table.t td.nm b { display:inline; font-weight:600; font-size:9.5pt; }
  #cs-report table.t td.nm span { display:block; font-size:7.5pt; color:#7d7994; margin-top:1px; overflow:hidden; text-overflow:ellipsis; }
  #cs-report table.t td.sm { font-size:8pt; }
  #cs-report table.t .no { text-align:left; padding-left:0; }
  #cs-report table.t th.g, #cs-report table.t td.g { background:#f6f4fb; }
  #cs-report table.t tr.avg td { border-top:1.5px solid #1D1247; border-bottom:0; font-weight:600; background:#faf9fd; }
  #cs-report table.t tr.avg td.g { background:#efecf8; }
  #cs-report .pin { display:inline-flex; align-items:center; justify-content:center; width:18px; height:18px; border-radius:50%; background:#1D1247; color:#fff; font-style:normal; font-size:7.5pt; font-weight:600; margin-right:6px; vertical-align:middle; }
  #cs-report .pin.uc { background:#d08a12; border-radius:4px; }
  #cs-report td.nm .pin { margin-right:8px; }
  #cs-report .tg { font-style:normal; font-size:7pt; font-weight:600; padding:1px 6px; border-radius:3px; margin-left:6px; vertical-align:1px; }
  #cs-report .tg.pre { background:#f6efe0; color:#7a5413; }
  #cs-report .tg.lu { background:#e7f3f1; color:#1f6f63; }
  #cs-report table.mix td.mx b { display:block; font-size:10pt; }
  #cs-report table.mix td.mx span { display:block; font-size:7.5pt; color:#7d7994; }
  #cs-report table.mix th.mx { text-align:right; }
  #cs-report p.none { color:#7d7994; font-size:10pt; }
  /* cover */
  #cs-report .cover { flex-direction:row; padding:0; }
  #cs-report .cv-l { width:5.1in; flex:none; padding:0.6in 0.5in 0.45in 0.65in; display:flex; flex-direction:column; background:#1D1247; color:#fff; }
  #cs-report .cv-mark { height:0.5in; align-self:flex-start; filter:brightness(0) invert(1); opacity:.95; }
  #cs-report .cv-k { margin:0.42in 0 6px; font-size:10pt; font-weight:600; letter-spacing:.12em; text-transform:uppercase; color:#b9aef0; }
  #cs-report .cover h1 { margin:0; font-size:34pt; line-height:1.05; font-weight:600; letter-spacing:-.015em; }
  #cs-report .cv-sub { margin:10px 0 0; font-size:10pt; color:#cfc9ea; }
  #cs-report .cv-site { margin:10px 0 0; font-size:10pt; color:#fff; } #cs-report .cv-site span { color:#ffd54a; margin-right:6px; }
  #cs-report .cks { margin-top:0.38in; display:grid; grid-template-columns:1fr 1fr; gap:0.2in 0.3in; }
  #cs-report .ck { border-top:1px solid rgba(255,255,255,.22); padding-top:8px; }
  #cs-report .ck .l { margin:0; font-size:7.5pt; font-weight:600; letter-spacing:.08em; text-transform:uppercase; color:#b9aef0; }
  #cs-report .ck .v { margin:4px 0 1px; font-size:20pt; font-weight:600; letter-spacing:-.01em; }
  #cs-report .ck .v small { color:#cfc9ea; }
  #cs-report .ck .s { margin:0; font-size:8pt; color:#cfc9ea; }
  #cs-report .cv-foot { margin:auto 0 0; padding-top:0.15in; font-size:8.5pt; color:#cfc9ea; display:flex; justify-content:space-between; border-top:1px solid rgba(255,255,255,.22); }
  #cs-report .cv-r { flex:1; position:relative; }
  #cs-report #csr-map { position:absolute; inset:0; background:#eef0f3; overflow:hidden; }
  #cs-report .csr-static { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
  #cs-report .csr-attr { position:absolute; right:8px; bottom:6px; font-size:6.5pt; color:#5a5672; background:rgba(255,255,255,.75); padding:1px 4px; }
  #cs-report .cv-key { position:absolute; left:0.3in; bottom:0.3in; z-index:500; display:flex; gap:14px; background:#fff; padding:7px 12px; border-radius:6px; box-shadow:0 1px 6px rgba(0,0,0,.18); font-size:8.5pt; color:#1D1247; }
  #cs-report .cv-key i { display:inline-block; width:11px; height:11px; border-radius:50%; margin-right:5px; vertical-align:-1px; font-style:normal; }
  #cs-report .cv-key i.ex { background:#1D1247; } #cs-report .cv-key i.uc { background:#d08a12; border-radius:3px; }
  #cs-report .cv-key i.st { background:none; color:#1D1247; width:auto; font-size:10pt; vertical-align:0; }
  #cs-report .csr-pin span { display:flex; align-items:center; justify-content:center; width:22px; height:22px; border-radius:50%; background:#1D1247; color:#fff; font:600 10px Inter, Arial, sans-serif; box-shadow:0 0 0 2px #fff, 0 1px 4px rgba(0,0,0,.3); }
  #cs-report .csr-pin.uc span { width:20px; height:20px; border-radius:4px; background:#d08a12; }
  #cs-report .csr-site span { display:flex; align-items:center; justify-content:center; width:28px; height:28px; border-radius:5px; background:#432890; color:#ffd54a; font-size:15px; border:2px solid #fff; box-shadow:0 1px 6px rgba(0,0,0,.35); }
  #cs-report .csr-lab { background:#fff; border:0; box-shadow:0 1px 4px rgba(0,0,0,.25); color:#1D1247; font:600 10px Aptos, Inter, Arial, sans-serif; padding:3px 7px; border-radius:3px; }
  #cs-report .csr-lab::before { display:none; }
  /* lease-up timeline */
  #cs-report table.tl td { padding-top:8px; padding-bottom:8px; }
  #cs-report th.tlh { position:relative; padding:0 !important; height:22px; }
  #cs-report .tl-ax { position:absolute; inset:0; }
  #cs-report .tl-ax span { position:absolute; bottom:6px; transform:translateX(-50%); font-size:7.5pt; color:#7d7994; letter-spacing:0; text-transform:none; }
  #cs-report .tl-ax span.today { color:#432890; font-weight:700; }
  #cs-report td.tlc { padding:0 6px !important; }
  #cs-report .tl-bar { position:relative; height:26px; }
  #cs-report .tl-bar .tl-today { position:absolute; top:-8px; bottom:-8px; width:0; border-left:1.5px dashed #432890; opacity:.55; }
  #cs-report .tl-bar .seg { position:absolute; top:8px; height:10px; border-radius:2px; }
  #cs-report .seg.done, #cs-report .tl-key i.done { background:#1f8a7a; }
  #cs-report .seg.ahead, #cs-report .tl-key i.ahead { background:repeating-linear-gradient(90deg,#432890 0 6px,#8a79d6 6px 9px); }
  #cs-report .seg.build, #cs-report .tl-key i.build { background:#ecd9b4; }
  #cs-report .seg.next, #cs-report .tl-key i.next { background:#d08a12; }
  #cs-report .tl-bar .end { position:absolute; top:6px; margin-left:6px; font-size:7.5pt; font-weight:600; color:#1D1247; white-space:nowrap; }
  #cs-report .tl-bar .end.ok { color:#1f6f63; }
  #cs-report .tl-key { display:flex; gap:18px; margin-top:0.12in; font-size:8pt; color:#5a5672; flex:none; }
  #cs-report .tl-key i { display:inline-block; width:16px; height:8px; border-radius:2px; margin-right:6px; vertical-align:0; }
  `;
})();
