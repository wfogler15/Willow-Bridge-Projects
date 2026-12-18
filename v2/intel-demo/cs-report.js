/* Comp set PDF (rebuilt Dec 18 2026). A landscape letter PDF that downloads straight from the Comp Sets tab.
   Cover (headline figures + map) · Rent comps · Lease-up · Pipeline · RealPage forecast · Sale comps.
   Same numbering and figures as the Excel workbook (window.wbCsNumber, window.wbCsMapImage in cs-excel.js).
   Pages are laid out in HTML off screen, rendered with html2canvas and assembled with jsPDF. */
(function () {
  'use strict';
  const LIBS = ['https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'];
  let libP = null;
  const loadOne = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('PDF library did not load')); document.head.appendChild(s); });
  const loadLibs = () => libP || (libP = (async () => { if (!window.html2canvas) await loadOne(LIBS[0]); if (!(window.jspdf && window.jspdf.jsPDF)) await loadOne(LIBS[1]); })().catch((e) => { libP = null; throw e; }));

  const E = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ok = (v) => v != null && v !== '' && !isNaN(v);
  const n0 = (v) => (ok(v) ? Math.round(v).toLocaleString('en-US') : '–');
  const usd = (v) => (ok(v) ? '$' + Math.round(v).toLocaleString('en-US') : '–');
  const psf = (v) => (ok(v) ? '$' + (+v).toFixed(2) : '–');
  const pc = (v, d = 1) => (ok(v) ? (+v * 100).toFixed(d) + '%' : '–');          // v is a fraction
  const sg = (v, d = 1) => (ok(v) ? (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(d) + '%' : '–');
  const mUSD = (v) => (!ok(v) ? '–' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : usd(v));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const my = (d) => (d ? MON[d.getMonth()] + ' ' + d.getFullYear() : '–');
  const sDay = (s) => { if (!s) return '–'; const d = new Date(String(s).slice(0, 10) + 'T12:00:00'); return MON[d.getMonth()] + ' ' + d.getFullYear(); };
  const chunk = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out.length ? out : [[]]; };
  const wavg = (rows, f, w) => { let s = 0, t = 0; rows.forEach((r) => { const v = f(r), x = w(r); if (ok(v) && ok(x) && x > 0) { s += v * x; t += x; } }); return t ? s / t : null; };
  const addMo = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() + Math.ceil(m)); return x; };

  // the mark in white for the purple cover panel
  async function whiteMark() {
    try {
      const img = new Image(); img.src = 'shared/wb-mark.png'; await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    } catch (e) { return ''; }
  }

  const CSS = `
  #csx-pdf{position:fixed;left:-30000px;top:0;z-index:-1}
  #csx-pdf .pg{width:1056px;height:816px;background:#fff;box-sizing:border-box;padding:40px 48px 34px;position:relative;overflow:hidden;font-family:Aptos,"Aptos Narrow","Segoe UI",Arial,sans-serif;color:#1D1247;margin-bottom:20px}
  #csx-pdf .hd{display:flex;align-items:flex-end;justify-content:space-between;border-bottom:3px solid #432890;padding-bottom:10px;margin-bottom:18px}
  #csx-pdf .hd .k{font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#432890;margin:0 0 4px}
  #csx-pdf .hd h2{font-size:24px;font-weight:700;margin:0;color:#1D1247;letter-spacing:-.01em}
  #csx-pdf .hd .r{text-align:right;font-size:11.5px;color:#4a4560;line-height:1.5}
  #csx-pdf .hd img{width:34px;height:34px;margin-left:16px;vertical-align:middle}
  #csx-pdf .ft{position:absolute;left:48px;right:48px;bottom:18px;display:flex;justify-content:space-between;font-size:9.5px;color:#6f6a86;border-top:1px solid #e4e1ee;padding-top:7px}
  #csx-pdf .strip{display:flex;gap:10px;margin-bottom:16px}
  #csx-pdf .strip>div{flex:1;background:#F3F1FA;border-left:4px solid #432890;padding:9px 12px}
  #csx-pdf .strip .l{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#432890;margin:0}
  #csx-pdf .strip .v{font-size:21px;font-weight:700;margin:3px 0 0;color:#1D1247}
  #csx-pdf .strip .v small{font-size:12px;font-weight:600;color:#4a4560}
  #csx-pdf .strip .s{font-size:10.5px;color:#4a4560;margin:2px 0 0}
  #csx-pdf .sec{background:#432890;color:#fff;font-size:12px;font-weight:700;padding:6px 10px;letter-spacing:.02em;margin:0}
  #csx-pdf table{width:100%;border-collapse:collapse;font-size:11.5px;table-layout:fixed}
  #csx-pdf th{text-transform:none;letter-spacing:0;white-space:normal;background:#C7C9FE;color:#1D1247;font-weight:700;font-size:10.5px;padding:7px 6px;text-align:center;border-bottom:2px solid #1D1247;line-height:1.2}
  #csx-pdf th.l,#csx-pdf td.l{text-align:left}
  #csx-pdf td{text-transform:none;letter-spacing:0;padding:6px 6px;text-align:center;border-bottom:1px solid #e4e1ee;color:#1D1247;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #csx-pdf td.nm b{display:block;font-weight:700;overflow:hidden;text-overflow:ellipsis}
  #csx-pdf td.nm span{display:block;font-size:10px;color:#5b5670;overflow:hidden;text-overflow:ellipsis}
  #csx-pdf td.key{font-weight:700}
  #csx-pdf tr.tot td{background:#F3F1FA;font-weight:700;border-top:1px solid #1D1247;border-bottom:2px solid #1D1247}
  #csx-pdf .pin{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:#1D1247;color:#fff;font-size:10px;font-weight:700;font-style:normal}
  #csx-pdf .pin.uc{background:#D08A12}
  #csx-pdf .tag{display:inline-block;font-size:9.5px;font-weight:700;padding:2px 7px;border-radius:9px}
  #csx-pdf .tag.lu{background:#FFF1D6;color:#8a5a00}#csx-pdf .tag.pre{background:#E8E4F7;color:#432890}#csx-pdf .tag.st{background:#E6F2EC;color:#1f6b44}
  #csx-pdf .two{display:flex;gap:22px}#csx-pdf .two>div{flex:1;min-width:0}
  #csx-pdf .note{font-size:10.5px;color:#4a4560;margin:8px 0 0}
  #csx-pdf .chart{border:1px solid #e4e1ee;padding:10px 12px 6px}
  #csx-pdf .chart h4{margin:0 0 6px;font-size:11.5px;font-weight:700;color:#1D1247}
  #csx-pdf .chart .lg{font-size:10px;color:#4a4560;margin-top:4px}
  #csx-pdf .chart .lg i{display:inline-block;width:10px;height:10px;margin:0 4px -1px 10px}
  /* cover */
  #csx-pdf .cover{padding:0;display:flex}
  #csx-pdf .cv-l{width:360px;background:#1D1247;color:#fff;padding:44px 36px 30px;box-sizing:border-box;display:flex;flex-direction:column}
  #csx-pdf .cv-l img{width:46px;height:46px}
  #csx-pdf .cv-k{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#C7C9FE;margin:34px 0 8px}
  #csx-pdf .cv-l h1{font-size:34px;line-height:1.08;margin:0;font-weight:700;letter-spacing:-.01em}
  #csx-pdf .cv-sub{font-size:13px;color:#dcd8f2;margin:12px 0 0;line-height:1.45}
  #csx-pdf .cks{margin-top:26px;display:grid;grid-template-columns:1fr 1fr;gap:16px 14px}
  #csx-pdf .ck .l{font-size:9.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#C7C9FE;margin:0}
  #csx-pdf .ck .v{font-size:22px;font-weight:700;margin:3px 0 0}
  #csx-pdf .ck .v small{font-size:12px;font-weight:600;color:#dcd8f2}
  #csx-pdf .ck .s{font-size:10px;color:#dcd8f2;margin:1px 0 0}
  #csx-pdf .cv-f{margin-top:auto;font-size:10.5px;color:#C7C9FE;border-top:1px solid rgba(255,255,255,.25);padding-top:10px}
  #csx-pdf .cv-r{flex:1;position:relative;background:#eef0f4}
  #csx-pdf .cv-r img.map{width:100%;height:100%;object-fit:cover;display:block}
  #csx-pdf .cv-r .nomap{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#6f6a86;font-size:13px}
  #csx-pdf .cv-key{position:absolute;left:16px;bottom:16px;background:#fff;padding:8px 12px;font-size:10.5px;color:#1D1247;box-shadow:0 1px 4px rgba(0,0,0,.18);display:flex;gap:14px;align-items:center}
  #csx-pdf .cv-key i{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:5px;vertical-align:-1px}
  `;

  window.wbCsPrint = async function (cs) {
    if (!cs || typeof window.wbCsReport !== 'function') return;
    const toast = (t) => { try { if (window.WB && WB.toast) WB.toast(t); } catch (e) {} };
    toast('Building the PDF…');
    let R;
    try { [R] = await Promise.all([window.wbCsReport(cs), loadLibs()]); } catch (e) { toast('Couldn’t build the PDF: ' + (e.message || e)); return; }
    window.wbCsNumber(R);
    const [mapImg, mark] = await Promise.all([Promise.race([window.wbCsMapImage(R, 696, 816), new Promise((r) => setTimeout(() => r(null), 12000))]), whiteMark()]);
    const W = window.__WBD || {};
    const mkt = String(W.title || '').replace(/\s*(MSA|Metro)$/i, '').split(',')[0] || 'Market';
    const today = new Date(), todayS = today.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const rent = R._rent, uc = R._uc, S = R.stats || {}, O = R.O || { cur: [], fut: [] }, V = R.V || 25;
    const subs = [...new Set(rent.map((r) => r.p.submarket).filter(Boolean))];
    const pages = [];
    let pgN = 0;
    const head = (k, sub) => `<div class="hd"><div><p class="k">${E(k)}</p><h2>${E(cs.name)}</h2></div><div class="r">${E(sub || (subs.join(' · ') || mkt))}<br>${E(todayS)}<img src="shared/wb-mark.png" alt=""></div></div>`;
    const foot = (src) => `<div class="ft"><span>${E(src || 'Source: CoStar, RealPage and Willow Bridge research.')}</span><span>Willow Bridge Property Company · Confidential · ${++pgN}</span></div>`;
    const strip = (items) => `<div class="strip">${items.map(([l, v, s]) => `<div><p class="l">${l}</p><p class="v">${v}</p>${s ? `<p class="s">${s}</p>` : ''}</div>`).join('')}</div>`;
    const statTag = (r) => (r.pre ? '<span class="tag pre">Pre-leasing</span>' : r.lease ? '<span class="tag lu">Lease-up</span>' : '<span class="tag st">Stabilized</span>');
    const effU = wavg(rent, (r) => r.p.avgEffectiveUnit, (r) => r.p.units);

    // ---------- cover ----------
    pages.push(`<section class="pg cover">
      <div class="cv-l">
        ${mark ? `<img src="${mark}" alt="">` : ''}
        <p class="cv-k">Rent comp set</p>
        <h1>${E(cs.name)}</h1>
        <p class="cv-sub">${E(mkt)}${subs.length ? ' · ' + E(subs.length > 3 ? subs.length + ' submarkets' : subs.join(', ')) : ''}<br>${rent.length} rent comps · ${n0(S.units)} units${R.site ? '<br>Site: ' + E(R.site.name || 'Site') : ''}</p>
        <div class="cks">
          <div class="ck"><p class="l">Asking rent</p><p class="v">${psf(S.ask)}<small> /SF</small></p><p class="s">${usd(S.askU)} per month</p></div>
          <div class="ck"><p class="l">Effective rent</p><p class="v">${psf(S.eff)}<small> /SF</small></p><p class="s">${usd(effU)} per month</p></div>
          <div class="ck"><p class="l">Occupancy</p><p class="v">${ok(S.occ) ? (+S.occ).toFixed(1) + '%' : '–'}</p><p class="s">Stabilized and leasing up</p></div>
          <div class="ck"><p class="l">Concessions</p><p class="v">${ok(S.wks) ? (+S.wks).toFixed(1) : '–'}<small> wks free</small></p><p class="s">${rent.filter((r) => r.wks > 0.25).length} of ${rent.length} offering</p></div>
          <div class="ck"><p class="l">Under construction</p><p class="v">${n0(R.pipe.ucU)}<small> units</small></p><p class="s">${R.pipe.base ? ((R.pipe.ucU / R.pipe.base) * 100).toFixed(1) + '% of ' + E(R.pipe.bl) + ' inventory' : uc.length + ' projects'}</p></div>
          <div class="ck"><p class="l">Rent growth</p><p class="v">${R.rp ? sg(avgGrowth(R.rp, 1, 3)) : '–'}<small>${R.rp ? ' /yr' : ''}</small></p><p class="s">${R.rp ? 'RealPage forecast, next 3 yrs' : 'No RealPage link'}</p></div>
        </div>
        <p class="cv-f">Willow Bridge Property Company<br>${E(todayS)}</p>
      </div>
      <div class="cv-r">${mapImg ? `<img class="map" src="${mapImg}" alt="">` : '<div class="nomap">Map unavailable</div>'}
        <div class="cv-key"><span><i style="background:#1D1247"></i>Rent comp (#)</span>${uc.length ? '<span><i style="background:#D08A12"></i>Under construction (letter)</span>' : ''}${R.site ? '<span><i style="background:#432890"></i>Site</span>' : ''}</div>
      </div></section>`);

    // ---------- rent comps ----------
    if (rent.length) {
      const parts = rent.length <= 10 ? [rent] : [rent.slice(0, 10)].concat(chunk(rent.slice(10), 13));
      const totRow = (label, rows) => `<tr class="tot"><td></td><td class="l">${label}</td><td></td><td>${n0(rows.reduce((a, r) => a + (+r.p.units || 0), 0))}</td>
        <td>${n0(wavg(rows, (r) => r.p.yearBuilt, (r) => r.p.units))}</td><td></td><td>${n0(wavg(rows, (r) => r.p.avgUnitSF, (r) => r.p.units))}</td><td>${ok(wavg(rows, (r) => r.occ, (r) => r.p.units)) ? wavg(rows, (r) => r.occ, (r) => r.p.units).toFixed(1) + '%' : '–'}</td>
        <td class="key">${psf(wavg(rows, (r) => r.p.avgAskingSF, (r) => (r.p.units || 0) * (r.p.avgUnitSF || 0)))}</td><td>${usd(wavg(rows, (r) => r.p.avgAskingUnit, (r) => r.p.units))}</td>
        <td class="key">${psf(wavg(rows, (r) => r.p.avgEffectiveSF, (r) => (r.p.units || 0) * (r.p.avgUnitSF || 0)))}</td><td>${usd(wavg(rows, (r) => r.p.avgEffectiveUnit, (r) => r.p.units))}</td><td>${ok(wavg(rows, (r) => r.wks, (r) => r.p.units)) ? wavg(rows, (r) => r.wks, (r) => r.p.units).toFixed(1) : '–'}</td></tr>`;
      const stab = rent.filter((r) => r.stat === 'Stabilized'), lu = rent.filter((r) => r.stat === 'Lease-Up');
      parts.forEach((part, k) => pages.push(`<section class="pg">${head('Rent comps' + (parts.length > 1 ? ` · ${k + 1} of ${parts.length}` : ''))}
        ${k === 0 ? strip([['Asking rent', psf(S.ask) + '<small> /SF</small>', usd(S.askU) + ' per month'], ['Effective rent', psf(S.eff) + '<small> /SF</small>', usd(effU) + ' per month'],
          ['Occupancy', ok(S.occ) ? (+S.occ).toFixed(1) + '%' : '–', stab.length + ' stabilized · ' + lu.length + ' leasing up'], ['Concessions', (ok(S.wks) ? (+S.wks).toFixed(1) : '–') + '<small> wks free</small>', 'weighted by units'],
          ['Avg unit', n0(S.sf) + '<small> SF</small>', n0(S.units) + ' units']]) : ''}
        <table><colgroup><col style="width:4%"><col style="width:25%"><col style="width:9%"><col style="width:6%"><col style="width:5.5%"><col style="width:6.5%"><col style="width:6%"><col style="width:6.5%"><col style="width:7%"><col style="width:7%"><col style="width:7%"><col style="width:7%"><col style="width:6.5%"></colgroup>
        <thead><tr><th>#</th><th class="l">Property</th><th>Status</th><th>Units</th><th>Built</th><th>Style</th><th>Avg SF</th><th>Occupancy</th><th>Asking /SF</th><th>Asking /mo</th><th>Effective /SF</th><th>Effective /mo</th><th>Wks free</th></tr></thead>
        <tbody>${part.map((r) => `<tr><td><i class="pin">${r.n}</i></td><td class="l nm"><b>${E(r.p.name || '')}</b><span>${E([r.p.address, r.p.submarket].filter(Boolean).join(' · '))}</span></td><td>${statTag(r)}</td>
          <td>${n0(r.p.units)}</td><td>${r.p.yearBuilt || '–'}</td><td>${E(r.p.style || '–')}</td><td>${n0(r.p.avgUnitSF)}</td><td>${r.pre ? (ok(r.p.preLeasing) ? (+r.p.preLeasing).toFixed(0) + '% pre' : '–') : ok(r.occ) ? (+r.occ).toFixed(1) + '%' : '–'}</td>
          <td class="key">${psf(r.p.avgAskingSF)}</td><td>${usd(r.p.avgAskingUnit)}</td><td class="key">${psf(r.p.avgEffectiveSF)}</td><td>${usd(r.p.avgEffectiveUnit)}</td><td>${ok(r.wks) ? (+r.wks).toFixed(1) : '–'}</td></tr>`).join('')}
        ${k === parts.length - 1 ? (stab.length && lu.length ? totRow('Stabilized', stab) + totRow('Lease-up', lu) : '') + totRow('All comps', rent) : ''}</tbody></table>
        ${foot('Source: CoStar and Willow Bridge research. Averages weighted by units; rent per SF by square feet. Concessions in weeks free.')}</section>`));
    }

    // ---------- lease-up ----------
    if (O.cur.length || O.fut.length) {
      const cur = O.cur.slice().sort((a, b) => (a.start || 0) - (b.start || 0));
      const ownTo95 = (x) => (x.l.done ? 'Stabilized' : x.l.stab ? my(x.l.stab) : '–');
      const atPace = (x) => (x.l.done ? 'Stabilized' : x.atV ? my(x.atV) : '–');
      const absAvg = wavg(cur, (x) => x.l.v, (x) => x.p.units);
      const fut = O.fut.slice().sort((a, b) => (a.dv || Infinity) - (b.dv || Infinity));
      pages.push(`<section class="pg">${head('Lease-up outlook')}
        ${strip([['Leasing now', n0(cur.length) + '<small> properties</small>', n0(O.uNow) + ' units'], ['Avg absorption', ok(absAvg) ? absAvg.toFixed(1) + '<small> /mo</small>' : '–', 'per property, since leasing began'],
          ['Assumed pace', n0(V) + '<small> /mo</small>', 'for projects still to deliver'], ['Delivering next', n0(fut.length) + '<small> projects</small>', n0(O.uNext) + ' units under construction']])}
        ${cur.length ? `<p class="sec">Leasing now</p><table><colgroup><col style="width:27%"><col style="width:8%"><col style="width:9%"><col style="width:10%"><col style="width:10%"><col style="width:11%"><col style="width:9%"><col style="width:8%"><col style="width:8%"></colgroup>
          <thead><tr><th class="l">Property</th><th>Units</th><th>Occupancy</th><th>Leasing since</th><th>Months leasing</th><th>Avg absorption /mo</th><th>Units to 95%</th><th>95% (own pace)</th><th>95% (at ${n0(V)}/mo)</th></tr></thead>
          <tbody>${cur.map((x) => `<tr><td class="l nm"><b>${E(x.p.name || '')}</b><span>${E([x.p.style, x.p.yearBuilt].filter(Boolean).join(' · '))}</span></td><td>${n0(x.p.units)}</td><td>${ok(x.l.o) ? (+x.l.o).toFixed(1) + '%' : '–'}</td>
            <td>${my(x.start)}</td><td>${ok(x.l.mo) ? Math.round(x.l.mo) : '–'}</td><td class="key">${ok(x.l.v) ? x.l.v.toFixed(1) : '–'}</td><td>${x.l.target != null ? n0(Math.max(0, x.l.target - x.l.leased)) : '–'}</td><td>${ownTo95(x)}</td><td>${atPace(x)}</td></tr>`).join('')}
          <tr class="tot"><td class="l">Total / avg</td><td>${n0(O.uNow)}</td><td>${O.uNow ? ((O.leased / O.uNow) * 100).toFixed(1) + '%' : '–'}</td><td></td><td></td><td>${ok(absAvg) ? absAvg.toFixed(1) : '–'}</td><td>${n0(cur.reduce((a, x) => a + (x.l.target != null ? Math.max(0, x.l.target - x.l.leased) : 0), 0))}</td><td></td><td></td></tr></tbody></table>` : ''}
        ${fut.length ? `<p class="sec" style="margin-top:16px">Under construction · leasing from delivery at ${n0(V)} units/mo</p><table><colgroup><col style="width:4%"><col style="width:31%"><col style="width:25%"><col style="width:10%"><col style="width:10%"><col style="width:10%"><col style="width:10%"></colgroup>
          <thead><tr><th>Map</th><th class="l">Project</th><th class="l">Developer</th><th>Units</th><th>Est. delivery</th><th>Months to 95%</th><th>Est. 95%</th></tr></thead>
          <tbody>${fut.slice(0, cur.length > 8 ? 4 : 8).map((x) => { const u = uc.find((q) => q.p === x.p); return `<tr><td>${u ? `<i class="pin uc">${u.L}</i>` : ''}</td><td class="l nm"><b>${E(x.p.name || '')}</b><span>${E(x.p.address || '')}</span></td><td class="l">${E(x.p.developer || x.p.owner || '–')}</td>
            <td>${n0(x.p.units)}</td><td>${my(x.dv)}</td><td>${n0(Math.ceil(((x.p.units || 0) * 0.95) / V))}</td><td class="key">${my(x.atV)}</td></tr>`; }).join('')}</tbody></table>` : ''}
        ${foot('Absorption = occupied units ÷ months since leasing began (CoStar occupancy). 95% dates at the assumed pace are a planning view, not a forecast.')}</section>`);
    }

    // ---------- pipeline ----------
    if (uc.length || R.pipe.pr.length) {
      const pr = R.pipe.pr.slice().sort((a, b) => (a.dl || Infinity) - (b.dl || Infinity));
      const y0 = today.getFullYear(), halves = [];
      for (let k = (today.getMonth() < 6 ? 0 : 1); halves.length < 6; k++) { const y = y0 + Math.floor(k / 2), h = k % 2; halves.push({ l: `H${h + 1} ${y}`, a: new Date(y, h ? 6 : 0, 1), b: new Date(h ? y + 1 : y, h ? 0 : 6, 1) }); }
      const inH = (list, h) => list.reduce((a, x) => a + (x.dl && x.dl >= h.a && x.dl < h.b ? +x.p.units || 0 : 0), 0);
      const rowsUC = uc.slice(0, 9), rowsPR = pr.slice(0, Math.max(0, 12 - rowsUC.length));
      pages.push(`<section class="pg">${head('Pipeline', R.pipe.bl || undefined)}
        ${strip([['Under construction', n0(R.pipe.ucU) + '<small> units</small>', uc.length + (uc.length === 1 ? ' project' : ' projects')], ['Planned & proposed', n0(R.pipe.prU) + '<small> units</small>', pr.length + (pr.length === 1 ? ' project' : ' projects')],
          ['Delivering in 12 months', n0(R.pipe.in12) + '<small> units</small>', 'under construction'], ['Share of inventory', R.pipe.base ? ((R.pipe.ucU / R.pipe.base) * 100).toFixed(1) + '%' : '–', R.pipe.base ? 'UC vs ' + n0(R.pipe.base) + ' existing units' : '']])}
        <div class="two"><div style="flex:2.3">
        ${rowsUC.length ? `<p class="sec">Under construction</p><table><colgroup><col style="width:7%"><col style="width:33%"><col style="width:25%"><col style="width:9%"><col style="width:13%"><col style="width:13%"></colgroup>
          <thead><tr><th>Map</th><th class="l">Project</th><th class="l">Developer</th><th>Units</th><th>Start</th><th>Delivery</th></tr></thead>
          <tbody>${rowsUC.map((x) => `<tr><td><i class="pin uc">${x.L}</i></td><td class="l nm"><b>${E(x.p.name || '')}</b><span>${E([x.p.address, x.p.style].filter(Boolean).join(' · '))}</span></td><td class="l">${E(x.p.developer || x.p.owner || '–')}</td><td>${n0(x.p.units)}</td><td>${my(x.begun)}</td><td class="key">${my(x.dl)}</td></tr>`).join('')}
          <tr class="tot"><td></td><td class="l">Total under construction</td><td></td><td>${n0(R.pipe.ucU)}</td><td></td><td></td></tr></tbody></table>` : ''}
        ${rowsPR.length ? `<p class="sec" style="margin-top:14px">Planned &amp; proposed</p><table><colgroup><col style="width:7%"><col style="width:37%"><col style="width:28%"><col style="width:10%"><col style="width:18%"></colgroup>
          <thead><tr><th></th><th class="l">Project</th><th class="l">Developer</th><th>Units</th><th>Est. delivery</th></tr></thead>
          <tbody>${rowsPR.map((x) => `<tr><td></td><td class="l nm"><b>${E(x.p.name || '')}</b><span>${E(x.p.address || '')}</span></td><td class="l">${E(x.p.developer || x.p.owner || '–')}</td><td>${n0(x.p.units)}</td><td>${my(x.dl)}</td></tr>`).join('')}
          <tr class="tot"><td></td><td class="l">Total planned &amp; proposed</td><td></td><td>${n0(R.pipe.prU)}</td><td></td></tr></tbody></table>` : ''}
        </div><div>
          <p class="sec">Delivery schedule (units)</p>
          <table><thead><tr><th class="l">Half</th><th>UC</th><th>Proposed</th><th>Total</th></tr></thead>
          <tbody>${halves.map((h) => { const a = inH(uc, h), b = inH(pr, h); return `<tr><td class="l">${h.l}</td><td>${a ? n0(a) : '–'}</td><td>${b ? n0(b) : '–'}</td><td class="key">${a + b ? n0(a + b) : '–'}</td></tr>`; }).join('')}
          <tr class="tot"><td class="l">Total</td><td>${n0(halves.reduce((s, h) => s + inH(uc, h), 0))}</td><td>${n0(halves.reduce((s, h) => s + inH(pr, h), 0))}</td><td>${n0(halves.reduce((s, h) => s + inH(uc, h) + inH(pr, h), 0))}</td></tr></tbody></table>
        </div></div>
        ${foot('Source: CoStar, city planning records and Willow Bridge research. Delivery dates are estimates.' + (uc.length > rowsUC.length || pr.length > rowsPR.length ? ' Full list in the Excel workbook.' : ''))}</section>`);
    }

    // ---------- RealPage forecast ----------
    if (R.rp) {
      const RP = R.rp, Y = RP.Y, ys = Object.keys(RP.f).map(Number).filter((y) => y >= Y - 10 && y <= Y + 5).sort((a, b) => a - b);
      const v = (y, k) => (RP.f[y] || {})[k];
      const hs = ys.filter((y) => y > Y - 10 && y <= Y), nx = ys.filter((y) => y > Y && y <= Y + 3);
      const avg = (arr, k) => { const a = arr.map((y) => v(y, k)).filter(ok); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };
      const sum = (arr, k) => arr.reduce((s, y) => s + (v(y, k) || 0), 0);
      // charts: effective rent per SF (line) and supply vs demand (bars)
      const CW = 430, CH = 150, P = 26;
      const xs = (i) => P + (i * (CW - P - 8)) / Math.max(1, ys.length - 1);
      const isPsf = ys.every((y) => ok(v(y, 'eS'))), rk = isPsf ? 'eS' : 'eR';
      const rv = ys.map((y) => v(y, rk)).map((x) => (ok(x) ? +x : null)), rmin = Math.min(...rv.filter(ok)), rmax = Math.max(...rv.filter(ok));
      const ry = (x) => CH - 18 - ((x - rmin) / ((rmax - rmin) || 1)) * (CH - 36);
      const splitX = xs(ys.indexOf(Y)) + 4;
      const line = rv.map((x, i) => (ok(x) ? `${xs(i).toFixed(1)},${ry(x).toFixed(1)}` : null)).filter(Boolean).join(' ');
      const rentSvg = `<svg width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}"><rect x="${splitX}" y="0" width="${CW - splitX}" height="${CH - 16}" fill="#F3F1FA"/><polyline points="${line}" fill="none" stroke="#432890" stroke-width="2.5"/>
        ${rv.map((x, i) => (ok(x) && (i === 0 || ys[i] === Y || i === ys.length - 1) ? `<text x="${xs(i)}" y="${ry(x) - 7}" font-size="10" text-anchor="${i === ys.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}" fill="#1D1247" font-weight="700">${isPsf ? psf(x) : usd(x)}</text>` : '')).join('')}
        ${ys.map((y, i) => (i % 2 === 0 ? `<text x="${xs(i)}" y="${CH - 3}" font-size="9" text-anchor="middle" fill="#4a4560">${String(y).slice(2)}</text>` : '')).join('')}</svg>`;
      const smax = Math.max(1, ...ys.map((y) => Math.max(v(y, 'sp') || 0, v(y, 'dm') || 0))), smin = Math.min(0, ...ys.map((y) => v(y, 'dm') || 0));
      const sy = (x) => (CH - 18) - ((x - smin) / (smax - smin)) * (CH - 30), bw = ((CW - P - 8) / ys.length) / 2.6;
      const sdSvg = `<svg width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}"><rect x="${splitX}" y="0" width="${CW - splitX}" height="${CH - 16}" fill="#F3F1FA"/><line x1="${P - 6}" x2="${CW}" y1="${sy(0)}" y2="${sy(0)}" stroke="#bdb8cf"/>
        ${ys.map((y, i) => { const s = v(y, 'sp') || 0, d = v(y, 'dm') || 0; return `<rect x="${xs(i) - bw - 1}" y="${Math.min(sy(s), sy(0))}" width="${bw}" height="${Math.abs(sy(s) - sy(0))}" fill="#C7C9FE"/><rect x="${xs(i) + 1}" y="${Math.min(sy(d), sy(0))}" width="${bw}" height="${Math.abs(sy(d) - sy(0))}" fill="#1D1247"/>`; }).join('')}
        ${ys.map((y, i) => (i % 2 === 0 ? `<text x="${xs(i)}" y="${CH - 3}" font-size="9" text-anchor="middle" fill="#4a4560">${String(y).slice(2)}</text>` : '')).join('')}</svg>`;
      const tys = ys.filter((y) => y >= Y - 5);
      pages.push(`<section class="pg">${head('RealPage forecast', RP.label)}
        ${strip([['Rent growth', sg(avgGrowth(RP, 1, 3)) + '<small> /yr</small>', `forecast ${Y + 1}–${Y + 3} · 10-yr ${sg(avg(hs, 'yR'))}/yr`], ['Occupancy', pc(v(Y + 3, 'oc')), `in ${Y + 3} · 10-yr avg ${pc(avg(hs, 'oc'))}`],
          ['Supply', n0(sum(nx, 'sp')) + '<small> units</small>', `delivered ${Y + 1}–${Y + 3}`], ['Demand', n0(sum(nx, 'dm')) + '<small> units</small>', `absorbed ${Y + 1}–${Y + 3} · net ${n0(sum(nx, 'dm') - sum(nx, 'sp'))}`]])}
        <div class="two"><div class="chart"><h4>Effective rent ${isPsf ? 'per SF' : 'per unit'}</h4>${rentSvg}<div class="lg">Shaded = forecast</div></div>
          <div class="chart"><h4>Supply vs demand (units)</h4>${sdSvg}<div class="lg"><i style="background:#C7C9FE"></i>Delivered<i style="background:#1D1247"></i>Absorbed · shaded = forecast</div></div></div>
        <table style="margin-top:14px"><colgroup><col style="width:15%"></colgroup><thead><tr><th class="l">Year</th>${tys.map((y) => `<th${y > Y ? ' style="background:#E8E4F7"' : ''}>${y}${y > Y ? ' F' : y === Y ? ' E' : ''}</th>`).join('')}</tr></thead>
          <tbody>
            <tr><td class="l key">Occupancy</td>${tys.map((y) => `<td>${pc(v(y, 'oc'))}</td>`).join('')}</tr>
            <tr><td class="l key">Effective rent ${isPsf ? '/SF' : '/mo'}</td>${tys.map((y) => `<td>${isPsf ? psf(v(y, 'eS')) : usd(v(y, 'eR'))}</td>`).join('')}</tr>
            <tr><td class="l key">Rent growth</td>${tys.map((y) => `<td>${sg(v(y, 'yR'))}</td>`).join('')}</tr>
            <tr><td class="l key">Supply</td>${tys.map((y) => `<td>${n0(v(y, 'sp'))}</td>`).join('')}</tr>
            <tr><td class="l key">Demand</td>${tys.map((y) => `<td>${n0(v(y, 'dm'))}</td>`).join('')}</tr>
            <tr><td class="l key">Net absorption</td>${tys.map((y) => `<td>${n0((v(y, 'dm') || 0) - (v(y, 'sp') || 0))}</td>`).join('')}</tr>
          </tbody></table>
        ${foot('Source: RealPage. E = estimate, F = forecast. No secondary distribution permitted without the express permission of RealPage.')}</section>`);
    }

    // ---------- sale comps ----------
    const inv = R.sales.filter((s) => s.x.comp_type !== 'land').sort((a, b) => String(b.x.sale_date).localeCompare(String(a.x.sale_date)));
    const land = R.sales.filter((s) => s.x.comp_type === 'land').sort((a, b) => String(b.x.sale_date).localeCompare(String(a.x.sale_date)));
    if (inv.length || land.length) {
      const invRows = inv.slice(0, land.length ? 9 : 14), landRows = land.slice(0, Math.max(0, 14 - invRows.length - 2));
      const ppu = wavg(inv, (s) => s.ppu, (s) => +s.x.units || 1), caps = inv.map((s) => s.cap).filter(ok);
      pages.push(`<section class="pg">${head('Sale comps')}
        ${strip([['Investment sales', n0(inv.length), mUSD(inv.reduce((a, s) => a + (+s.x.sale_price || 0), 0)) + ' total'], ['Avg price per unit', usd(ppu), 'weighted by units'],
          ['Avg cap rate', caps.length ? (caps.reduce((a, x) => a + x, 0) / caps.length).toFixed(2) + '%' : '–', caps.length + ' reported'], ['Land sales', n0(land.length), land.length ? usd(wavg(land, (s) => s.ppu, () => 1)) + ' per planned unit' : '']])}
        ${invRows.length ? `<p class="sec">Investment sales</p><table><colgroup><col style="width:9%"><col style="width:27%"><col style="width:7%"><col style="width:7%"><col style="width:11%"><col style="width:10%"><col style="width:8%"><col style="width:21%"></colgroup>
          <thead><tr><th>Sold</th><th class="l">Property</th><th>Built</th><th>Units</th><th>Price</th><th>Price /unit</th><th>Cap rate</th><th class="l">Buyer</th></tr></thead>
          <tbody>${invRows.map((s) => `<tr><td>${sDay(s.x.sale_date)}</td><td class="l nm"><b>${E(s.x.name || s.x.address || '')}</b><span>${E([s.x.address, s.x.city || s.x.submarket].filter(Boolean).join(' · '))}</span></td><td>${s.x.year_built || '–'}</td><td>${n0(s.x.units)}</td>
            <td>${mUSD(+s.x.sale_price)}</td><td class="key">${usd(s.ppu)}</td><td>${ok(s.cap) ? (+s.cap).toFixed(2) + '%' : '–'}</td><td class="l">${E(s.x.buyer || '–')}</td></tr>`).join('')}</tbody></table>` : ''}
        ${landRows.length ? `<p class="sec" style="margin-top:14px">Land sales</p><table><colgroup><col style="width:9%"><col style="width:30%"><col style="width:8%"><col style="width:10%"><col style="width:12%"><col style="width:10%"><col style="width:21%"></colgroup>
          <thead><tr><th>Sold</th><th class="l">Site</th><th>Acres</th><th>Planned units</th><th>Price</th><th>Price /unit</th><th class="l">Buyer</th></tr></thead>
          <tbody>${landRows.map((s) => `<tr><td>${sDay(s.x.sale_date)}</td><td class="l nm"><b>${E(s.x.name || s.x.address || '')}</b><span>${E([s.x.address, s.x.city || s.x.submarket].filter(Boolean).join(' · '))}</span></td><td>${ok(s.x.acres) ? (+s.x.acres).toFixed(2) : '–'}</td>
            <td>${n0(s.x.proposed_units || s.x.units)}</td><td>${mUSD(+s.x.sale_price)}</td><td class="key">${usd(s.ppu)}</td><td class="l">${E(s.x.buyer || '–')}</td></tr>`).join('')}</tbody></table>` : ''}
        ${foot('Source: CoStar, county records and Willow Bridge research. Closed sales only.' + (inv.length > invRows.length || land.length > landRows.length ? ' Full list in the Excel workbook.' : ''))}</section>`);
    }

    // ---------- render and download ----------
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const host = document.createElement('div'); host.id = 'csx-pdf'; host.innerHTML = pages.join(''); document.body.appendChild(host);
    if (window.__csxPreview) { host.style.cssText = 'position:absolute;left:0;top:0;z-index:99999;background:#888;padding:20px'; window.__csxHost = host; return; }   // testing: show the pages instead of downloading
    try {
      await Promise.all([...host.querySelectorAll('img')].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))));
      try { await document.fonts.ready; } catch (e) {}
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'in', format: 'letter', compress: true });
      const secs = [...host.querySelectorAll('.pg')];
      for (let i = 0; i < secs.length; i++) {
        const canvas = await window.html2canvas(secs[i], { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false, width: 1056, height: 816, windowWidth: 1200 });
        if (i) pdf.addPage('letter', 'landscape');
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 11, 8.5, undefined, 'FAST');
      }
      pdf.save(`${mkt} - ${cs.name.replace(/[^\w .-]+/g, '')} - Comp Set ${today.toISOString().slice(0, 10)}.pdf`);
      toast('PDF downloaded');
    } catch (e) { console.error(e); toast('Couldn’t build the PDF: ' + (e.message || e)); }
    finally { host.remove(); st.remove(); }
  };

  // average annual effective rent growth over years Y+a … Y+b of a RealPage blend
  function avgGrowth(RP, a, b) {
    const g = []; for (let i = a; i <= b; i++) { const r = RP.f[RP.Y + i]; if (r && ok(r.yR)) g.push(+r.yR); }
    return g.length ? g.reduce((s, x) => s + x, 0) / g.length : null;
  }
})();
