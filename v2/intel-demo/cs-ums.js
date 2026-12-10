/* Unit mix saturation workbook (Dec 2026). Fills Willow Bridge's unit mix survey template (docs/ums-template.xlsx, built
   from the Littleton survey) for a comp set: one tab per comp with its floor plans, a blank Subject tab with formulas for our
   own plans, and Master Data / Sort / Directory / Summary rebuilt to match. Same layout, styles and formulas as the original.
   Works in the browser (window.wbUmsBuild) and in Node for testing (module.exports). */
(function (root) {
  'use strict';
  const SUBJ_ROWS = [31, 76], COMP_ROWS = [31, 90], COMP_TOTAL = 91, SLOTS = 15, MD_FIRST = 11;
  const BUCKETS = [
    [0, 0, 99999, 'Studio Units'], [1, 0, 599, 'One Bedroom Units Under 600 SF'], [1, 600, 699, 'One Bedroom Units 600–699 SF'], [1, 700, 799, 'One Bedroom Units 700–799 SF'],
    [1, 800, 899, 'One Bedroom Units 800–899 SF'], [1, 900, 99999, 'One Bedroom Units Over 900 SF'], [2, 0, 1099, 'Two Bedroom Units Under 1,100 SF'], [2, 1100, 1199, 'Two Bedroom Units 1,100–1,199 SF'],
    [2, 1200, 1299, 'Two Bedroom Units 1,200–1,299 SF'], [2, 1300, 1399, 'Two Bedroom Units 1,300–1,399 SF'], [2, 1400, 99999, 'Two Bedroom Units Over 1,400 SF'], [3, 0, 1299, 'Three Bedroom Units Under 1,300 SF'],
    [3, 1300, 1399, 'Three Bedroom Units 1,300–1,399 SF'], [3, 1400, 1499, 'Three Bedroom Units 1,400–1,499 SF'], [3, 1500, 1599, 'Three Bedroom Units 1,500–1,599 SF'], [3, 1600, 99999, 'Three Bedroom Units Over 1,600 SF']];
  const bucketOf = (b, sf) => BUCKETS.findIndex((x) => x[0] === Math.min(3, b) && sf >= x[1] && sf <= x[2]);
  const q = (name) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !/^[A-Z]{1,3}\d+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
  const safeName = (s, used) => {
    let n = String(s || 'Comp').replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Comp';
    if (/^(summary|sort|master data|affordable housing|directory|lookups|subject|history)$/i.test(n)) n = (n + ' (comp)').slice(0, 31);
    let k = 2, base = n; while (used.has(n.toLowerCase())) n = (base.slice(0, 27) + ' ' + k++);
    used.add(n.toLowerCase()); return n;
  };
  const F = (s) => ({ formula: s.replace(/^=/, '') });
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const styleOf = (cell) => clone(cell.style || {});
  // merged ranges in rows we rewrite turn every cell into its block's top-left one: drop them first
  const unmergeFrom = (w, row) => { (w.model.merges || []).slice().forEach((mg) => { const top = +((/\d+/.exec(mg.split(':')[0]) || [0])[0]); if (top >= row) { try { w.unMergeCells(mg); } catch (e) {} } }); };

  // fewer than 60 rows per comp tab: merge plans of the same bed/bath and near-identical size until they fit
  function fitPlans(plans, max) {
    let ps = plans.filter((p) => p.u > 0 && p.sf > 0).map((p) => ({ ...p })).sort((a, b) => (a.b - b.b) || (a.sf - b.sf));
    let tol = 10;
    while (ps.length > max && tol < 400) {
      const out = [];
      ps.forEach((p) => {
        const last = out[out.length - 1];
        if (last && last.b === p.b && (last.ba || 0) === (p.ba || 0) && Math.abs(last.sf - p.sf) <= tol) {
          const u = last.u + p.u; const w = (a, b) => (a == null ? b : b == null ? a : (a * last.u + b * p.u) / u);
          last.sf = Math.round(w(last.sf, p.sf)); last.a = w(last.a, p.a); last.av = (last.av || 0) + (p.av || 0); last.u = u; last.merged = true;
        } else out.push(p);
      });
      ps = out; tol *= 2;
    }
    return ps.slice(0, max);
  }

  async function build(ExcelJS, templateBuf, D) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(templateBuf);
    wb.calcProperties.fullCalcOnLoad = true;
    const ws = (n) => wb.getWorksheet(n);
    const used = new Set(['summary', 'sort', 'master data', 'affordable housing', 'directory', 'lookups', 'subject', 'comp']);
    const subjName = !D.subjectName || /^subject$/i.test(String(D.subjectName).trim()) ? 'Subject' : safeName(D.subjectName, new Set(['summary', 'sort', 'master data', 'affordable housing', 'directory', 'lookups', 'comp']));
    used.add(subjName.toLowerCase());
    const proto = ws('Comp');

    // ---------- comp tabs ----------
    const comps = D.comps.map((c) => ({ ...c, sheet: safeName(c.name, used), plans: fitPlans(c.plans || [], COMP_ROWS[1] - COMP_ROWS[0] + 1) }));
    const listDV = (formulae) => ({ type: 'list', allowBlank: true, formulae: [formulae] });
    comps.forEach((c) => {
      const s = wb.addWorksheet(c.sheet);
      const m = clone(proto.model); m.name = c.sheet; m.id = s.id; m.mergeCells = m.merges;
      s.model = m; s.name = c.sheet;
      s.getCell('B3').value = c.name;
      s.getCell('B4').value = [c.address, [c.city, c.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
      const set = (a, v) => { s.getCell(a).value = v == null || v === '' ? null : v; };
      set('C9', c.address); set('C10', [c.city, c.state].filter(Boolean).join(', ')); set('C11', c.submarket); set('C12', c.units); set('C13', c.style); set('C14', c.status);
      set('C15', c.owner); set('C16', c.developer); set('C17', c.manager); set('J9', c.yearBuilt); set('J10', c.stories); set('J11', c.occ != null ? c.occ / 100 : null);
      set('J13', c.star); set('J14', c.cls);
      if (c.wks > 0.05) { set('C22', 'Number of Weeks Free'); set('E22', Math.round(c.wks * 10) / 10); set('G22', 12); }
      c.plans.forEach((p, i) => {
        const r = COMP_ROWS[0] + i;
        set('C' + r, 'Market'); set('D' + r, p.label || `${p.b === 0 ? 'Studio' : p.b + '×' + (p.ba || (p.b > 1 ? 2 : 1))} · ${Math.round(p.sf).toLocaleString('en-US')} SF${p.merged ? ' (combined)' : ''}`);
        set('E' + r, p.b); set('F' + r, p.ba || (p.b > 1 ? 2 : 1)); set('G' + r, p.av); set('H' + r, p.u); set('J' + r, Math.round(p.sf)); set('K' + r, p.a != null ? Math.round(p.a) : null);
        s.getCell('O' + r).value = c.wks > 0.05 ? 1 : 0;
      });
      set('Q30', c.read || null);
      s.dataValidations.add(`C${COMP_ROWS[0]}:C${COMP_ROWS[1]}`, listDV('"Market,Affordable"'));
      s.dataValidations.add('C22:C23', listDV('"Number of Weeks Free,Amount Off,None"'));
      s.dataValidations.add('C14', listDV('"Stabilized,Lease-Up,Pre-Leasing,Proposed"'));
    });
    wb.removeWorksheet(proto.id);

    // ---------- subject tab ----------
    const sj = ws('Subject');
    sj.getCell('B3').value = subjName;
    (D.subjectPlans || []).slice(0, SUBJ_ROWS[1] - SUBJ_ROWS[0] + 1).forEach((p, i) => {
      const r = SUBJ_ROWS[0] + i; const v = (a, x) => { sj.getCell(a).value = x == null || x === '' ? null : x; };
      v('C' + r, 'Market'); v('D' + r, p.n); v('E' + r, p.b); v('F' + r, p.b > 1 ? 2 : 1); v('H' + r, p.u); v('J' + r, p.sf); v('K' + r, p.r); v('P' + r, p.note);
    });
    sj.dataValidations.add(`C${SUBJ_ROWS[0]}:C${SUBJ_ROWS[1]}`, listDV('"Market,Affordable"'));
    sj.dataValidations.add('C22:C23', listDV('"Number of Weeks Free,Amount Off,None"'));
    sj.dataValidations.add('C14', listDV('"Stabilized,Lease-Up,Pre-Leasing,Proposed"'));
    const S = q(subjName);

    // ---------- Master Data ----------
    const md = ws('Master Data');
    const mdStyle = {}; 'BCDEFGHIJKLMNOPQRSTU'.split('').forEach((c) => { mdStyle[c] = styleOf(md.getCell(c + MD_FIRST)); });
    mdStyle.U = clone(mdStyle.E); md.getCell('U10').value = 'Notes'; md.getCell('U10').style = styleOf(md.getCell('T10')); md.getColumn('U').width = 36;
    const intStyle = { lbl: styleOf(md.getCell('B232')), val: styleOf(md.getCell('F232')), head: styleOf(md.getCell('B231')) };
    unmergeFrom(md, MD_FIRST);
    for (let r = MD_FIRST; r <= Math.max(md.rowCount, 260); r++) md.getRow(r).eachCell({ includeEmpty: false }, (cell) => { cell.value = null; });
    const sources = [{ sh: S, rows: SUBJ_ROWS, subj: true }].concat(comps.map((c) => ({ sh: q(c.sheet), rows: COMP_ROWS })));
    const mdLast = MD_FIRST - 1 + sources.reduce((t, x) => t + (x.rows[1] - x.rows[0] + 1), 0);
    let n = MD_FIRST;
    sources.forEach((src) => {
      const X = src.sh;
      for (let r = src.rows[0]; r <= src.rows[1]; r++, n++) {
        const row = md.getRow(n);
        const put = (c, f) => { const cell = row.getCell(c); cell.value = F(f); cell.style = clone(mdStyle[c]); };
        put('B', `${X}!$B$3`); put('C', `IF(${X}!$C$13="","",${X}!$C$13)`); put('D', `IF(${X}!$C$14="","",${X}!$C$14)`);
        put('E', `IF(${X}!D${r}="","",${X}!D${r})`); put('F', `IF(${X}!E${r}="","",${X}!E${r})`); put('G', `IF(${X}!F${r}="","",${X}!F${r})`);
        put('H', `IF(${X}!G${r}="","",${X}!G${r})`); put('I', `IF(${X}!H${r}="","",${X}!H${r})`); put('J', `IFERROR(${X}!I${r},"")`);
        put('K', `IF(${X}!J${r}="","",${X}!J${r})`); put('L', `IF(${X}!K${r}="","",${X}!K${r})`); put('M', `IFERROR(L${n}/K${n},"")`);
        put('N', `IF(${X}!M${r}="","",${X}!M${r})`); put('O', `IFERROR(N${n}/K${n},"")`); put('P', `IF(${X}!$C$11="","",${X}!$C$11)`);
        put('Q', `IF(AND($B${n}=${S}!$B$3,$T${n}="Affordable"),"",IF(N(F${n})+N(K${n})=0,"",IFERROR(INDEX(Lookups!$E$10:$E$25,MATCH(1,INDEX((Lookups!$B$10:$B$25=F${n})*(Lookups!$C$10:$C$25<=K${n})*(Lookups!$D$10:$D$25>=K${n}),0),0)),"Check Data")))`);
        put('R', `IF(Q${n}="","",COUNTIFS($Q$${MD_FIRST}:$Q$${mdLast},Q${n},$K$${MD_FIRST}:$K$${mdLast},"<"&K${n})+COUNTIFS($Q$${MD_FIRST}:$Q${n},Q${n},$K$${MD_FIRST}:$K${n},K${n}))`);
        put('S', `IF(Q${n}="","",Q${n}&"|"&R${n})`); put('T', `IF(${X}!C${r}="","",${X}!C${r})`);
        put('U', src.subj ? `IF(${X}!P${r}="","",${X}!P${r})` : '""');
      }
    });
    const ir = mdLast + 3, ib = (r, lbl, f) => { const a = md.getCell('B' + r), b = md.getCell('F' + r); a.value = lbl; a.style = clone(intStyle.lbl); b.value = F(f); b.style = clone(intStyle.val); };
    md.getCell('B' + ir).value = 'INTEGRITY CHECK'; md.getCell('B' + ir).style = clone(intStyle.head);
    ib(ir + 1, 'Floorplan rows classified', `SUMPRODUCT(--($Q$${MD_FIRST}:$Q$${mdLast}<>""),--($Q$${MD_FIRST}:$Q$${mdLast}<>"Check Data"))`);
    ib(ir + 2, 'Rows failing classification', `COUNTIF($Q$${MD_FIRST}:$Q$${mdLast},"Check Data")`);
    ib(ir + 3, 'Total units — Master Data (priced)', `SUMPRODUCT(--($Q$${MD_FIRST}:$Q$${mdLast}<>""),--($Q$${MD_FIRST}:$Q$${mdLast}<>"Check Data"),$I$${MD_FIRST}:$I$${mdLast})`);
    ib(ir + 4, 'Total units — Sort tab', `SUMIF(Sort!$C$27:$C$4997,"Total / Average",Sort!$F$27:$F$4997)`);
    ib(ir + 5, 'Variance', `F${ir + 3}-F${ir + 4}`);

    // ---------- Sort ----------
    const so = ws('Sort');
    const st = {}; const cols = 'ACDEFGHIJKLN'.split('');
    [['title', 27], ['head', 28], ['slot', 29], ['tot', 40]].forEach(([k, r]) => { st[k] = {}; cols.concat(['AC']).forEach((c) => { st[k][c] = styleOf(so.getCell(c + r)); }); });
    const sumRowStyle = {}; 'CEFHIJKL'.split('').forEach((c) => { sumRowStyle[c] = styleOf(so.getCell(c + 8)); });
    const headVals = {}; cols.forEach((c) => { headVals[c] = so.getCell(c + 28).value; });
    const totStyle24 = {}; 'CEFHIJKL'.split('').forEach((c) => { totStyle24[c] = styleOf(so.getCell(c + 24)); });
    for (let r = 25; r <= Math.max(so.rowCount, 400); r++) { const row = so.getRow(r); row.eachCell({ includeEmpty: false }, (cell) => { cell.value = null; }); }
    unmergeFrom(so, 25);
    so.conditionalFormattings = [];
    const counts = BUCKETS.map(() => 0);
    comps.forEach((c) => c.plans.forEach((p) => { const i = bucketOf(p.b, p.sf); if (i >= 0) counts[i]++; }));
    (D.subjectPlans || []).forEach((p) => { const i = bucketOf(+p.b || 0, +p.sf || 0); if (i >= 0) counts[i]++; });
    const MDR = (c) => `'Master Data'!$${c}$${MD_FIRST}:$${c}$${mdLast}`;
    let r = 27; const totRows = [];
    const cf = [];
    BUCKETS.forEach((bk, i) => {
      const slots = Math.max(6, counts[i] + 10), tr = r;
      const T = so.getRow(r); T.getCell('C').value = bk[3]; cols.forEach((c) => { T.getCell(c).style = clone(st.title[c]); }); r++;
      const H = so.getRow(r); cols.forEach((c) => { H.getCell(c).value = headVals[c]; H.getCell(c).style = clone(st.head[c]); }); H.getCell('N').value = 'Notes'; r++;
      const s0 = r;
      for (let k = 1; k <= slots; k++, r++) {
        const R = so.getRow(r), put = (c, f) => { R.getCell(c).value = F(f); R.getCell(c).style = clone(st.slot[c]); };
        R.getCell('A').value = k; R.getCell('A').style = clone(st.slot.A);
        put('C', `IFERROR(INDEX(${MDR('B')},$AC${r}),"")`); put('D', `IFERROR(INDEX(${MDR('E')},$AC${r}),"")`); put('E', `IFERROR(INDEX(${MDR('P')},$AC${r}),"")`);
        put('F', `IFERROR(INDEX(${MDR('I')},$AC${r}),0)`); put('G', `IFERROR(INDEX(${MDR('F')},$AC${r}),0)`); put('H', `IFERROR(INDEX(${MDR('K')},$AC${r}),0)`);
        put('I', `IFERROR(INDEX(${MDR('L')},$AC${r}),0)`); put('J', `IFERROR(INDEX(${MDR('M')},$AC${r}),0)`); put('K', `IFERROR(INDEX(${MDR('N')},$AC${r}),0)`);
        put('L', `IFERROR(INDEX(${MDR('O')},$AC${r}),0)`); put('N', `IFERROR(INDEX(${MDR('U')},$AC${r})&"","")`);
        put('AC', `IFERROR(MATCH($C$${tr}&"|"&$A${r},${MDR('S')},0),"")`);
      }
      const s1 = r - 1;
      const X = so.getRow(r), put = (c, f) => { X.getCell(c).value = f && f.startsWith('=') ? F(f) : f; X.getCell(c).style = clone(st.tot[c]); };
      cols.forEach((c) => { X.getCell(c).style = clone(st.tot[c]); });
      put('C', 'Total / Average'); put('F', `=SUM(F${s0}:F${s1})`); put('H', `=IFERROR(SUMPRODUCT(H${s0}:H${s1},F${s0}:F${s1})/$F$${r},"")`);
      put('I', `=IFERROR(SUMPRODUCT(I${s0}:I${s1},F${s0}:F${s1})/$F$${r},"")`); put('J', `=IFERROR(I${r}/H${r},"")`);
      put('K', `=IFERROR(SUMPRODUCT(K${s0}:K${s1},F${s0}:F${s1})/$F$${r},"")`); put('L', `=IFERROR(K${r}/H${r},"")`);
      totRows.push(r);
      cf.push({ ref: `C${s0}:L${s1}`, rules: [{ type: 'expression', priority: i + 1, formulae: [`$C${s0}=$AE$2`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFE7E1F4' } }, font: { color: { argb: 'FF1D1247' }, bold: true } } }] });
      r += 3;
    });
    so.conditionalFormattings = cf;
    // Excel won't take a conditional format that points at another sheet (it calls the file corrupt): the subject's name sits here instead
    { const h = so.getCell('AE2'); h.value = F(`${S}!$B$3`); h.font = { color: { argb: 'FFFFFFFF' }, size: 8 }; so.getColumn('AE').hidden = true; }
    [['C', 'Total / Average'], ['E', 'SUMIF(E8:E23,"<>–")'], ['F', 'SUMIF(F8:F23,"<>–")'], ['H', 'IFERROR(SUMPRODUCT(H8:H23,F8:F23)/F24,"–")'], ['I', 'IFERROR(SUMPRODUCT(I8:I23,$F$8:$F$23)/$F$24,"–")'],
      ['J', 'IFERROR(I24/H24,"–")'], ['K', 'IFERROR(SUMPRODUCT(K8:K23,$F$8:$F$23)/$F$24,"–")'], ['L', 'IFERROR(K24/H24,"–")']].forEach(([c, f], k) => { const cell = so.getCell(c + 24); cell.value = k ? F(f) : f; cell.style = clone(totStyle24[c]); });
    BUCKETS.forEach((bk, i) => {
      const rr = 8 + i, t = totRows[i], R = so.getRow(rr), put = (c, f) => { R.getCell(c).value = F(f); R.getCell(c).style = clone(sumRowStyle[c]); };
      put('C', `$C$${t - 2 - Math.max(6, counts[i] + 10)}`);
      put('E', `IF(F${t}=0,"–",IFERROR(F${rr}/$F$24,"–"))`); put('F', `IF(F${t}=0,"–",F${t})`);
      put('H', `IF(F${t}=0,"–",IFERROR(H${t},"–"))`); put('I', `IF(F${t}=0,"–",IFERROR(I${t},"–"))`); put('J', `IF(F${t}=0,"–",IFERROR(J${t},"–"))`);
      put('K', `IF(F${t}=0,"–",IFERROR(K${t},"–"))`); put('L', `IF(F${t}=0,"–",IFERROR(L${t},"–"))`);
    });

    // ---------- Directory ----------
    const di = ws('Directory');
    const dSt = {}; 'BCDEF'.split('').forEach((c) => { dSt[c] = styleOf(di.getCell(c + 10)); });
    for (let rr = 10; rr <= 60; rr++) 'BCDEFGHIJKL'.split('').forEach((c) => { di.getCell(c + rr).value = null; });
    [{ sh: S, name: subjName }].concat(comps.map((c) => ({ sh: q(c.sheet), name: c.sheet }))).forEach((x, i) => {
      const rr = 10 + i, put = (c, v) => { di.getCell(c + rr).value = v; di.getCell(c + rr).style = clone(dSt[c]); };
      put('B', i + 1); put('C', x.name);
      put('D', F(`IF(${x.sh}!$C$11="","",${x.sh}!$C$11)`)); put('E', F(`IF(${x.sh}!$C$14="","",${x.sh}!$C$14)`)); put('F', F(`IF(${x.sh}!$C$12="","",${x.sh}!$C$12)`));
    });

    // ---------- Summary ----------
    const sm = ws('Summary');
    sm.getCell('B3').value = `${subjName} — Market Survey`;
    sm.getCell('B4').value = `Comparable set${D.setName ? ' “' + D.setName + '”' : ''} as of ${D.asOf}.   Property and floorplan data: CoStar.   Submarket forecast: RealPage.   Built from Willow Bridge Market Intel.`;
    const SR = 19;
    for (let i = 0; i < SLOTS; i++) {
      const rr = SR + i, c = comps[i], row = sm.getRow(rr);
      if (!c) { row.hidden = true; continue; }
      const X = q(c.sheet), put = (col, f) => { row.getCell(col).value = F(f); };
      put('B', `${X}!$B$3`); put('C', `IF(${X}!$C$14="","",${X}!$C$14)`); put('D', `IF(${X}!$C$13="","",${X}!$C$13)`); put('E', `IF(${X}!$C$11="","",${X}!$C$11)`);
      put('F', `IF(${X}!$J$9="","",${X}!$J$9)`); put('G', `${X}!H${COMP_TOTAL}`); put('H', `IF(${X}!$J$11="",0,${X}!$J$11)`); put('I', `${X}!J${COMP_TOTAL}`);
      put('J', `${X}!K${COMP_TOTAL}`); put('K', `IFERROR(J${rr}/I${rr},"")`); put('L', `${X}!M${COMP_TOTAL}`); put('M', `IFERROR(L${rr}/I${rr},"")`); put('N', `IF(${X}!$C$17="","",${X}!$C$17)`);
    }
    if (comps.length > SLOTS) sm.getCell('B39').value = `Summary shows the first ${SLOTS} comps; every comp is on its own tab, in Master Data and on Sort.`;
    // RealPage forecast for the set's submarket
    if (D.rp && D.rp.rows && D.rp.rows.length) {
      sm.getCell('B62').value = `${String(D.rp.label || 'Submarket').toUpperCase()} — REALPAGE FORECAST`;
      D.rp.rows.slice(0, 9).forEach((x, i) => {
        const rr = 64 + i; const v = (c, val) => { sm.getCell(c + rr).value = val == null ? null : val; };
        v('B', x.year); v('C', x.sp); v('D', x.dm); v('E', x.ig); v('F', x.yr); v('G', x.oc); v('H', x.basis);
      });
      sm.getCell('B73').value = `Source: RealPage, ${D.rp.label}.`;
    }

    // ---------- Affordable Housing: the set's properties, affordability left to research ----------
    const ah = ws('Affordable Housing');
    if (ah) {
      for (let rr = 5; rr <= 30; rr++) 'BCDEFGHIJ'.split('').forEach((c) => { ah.getCell(c + rr).value = null; });
      const aSt = {}; 'BCDEFGHIJ'.split('').forEach((c) => { aSt[c] = styleOf(ah.getCell(c + 5)); });
      comps.forEach((c, i) => { const rr = 5 + i; [['B', c.name], ['C', [c.address, c.city].filter(Boolean).join(', ')], ['D', c.city || ''], ['E', c.units], ['F', c.yearBuilt]].forEach(([k, v]) => { ah.getCell(k + rr).value = v == null ? null : v; ah.getCell(k + rr).style = clone(aSt[k]); }); });
    }

    // the subject tab takes the deal's name: point every formula at it
    if (subjName !== 'Subject') {
      sj.name = subjName;
      wb.eachSheet((w) => w.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => {
        const v = cell.value; if (!v || typeof v !== 'object' || typeof v.formula !== 'string') return;
        if (/Subject!/.test(v.formula)) cell.value = { ...v, formula: v.formula.replace(/(^|[^A-Za-z0-9_'])(?:'Subject'|Subject)!/g, `$1${S}!`), result: undefined };
      })));
      // conditional formats on Summary use RentView only; Sort's were written with the name already
    }
    // ExcelJS writes <outlinePr> after <pageSetUpPr>, which Excel rejects: drop the outline settings (defaults are the same)
    wb.eachSheet((w) => { if (w.properties) delete w.properties.outlineProperties; });
    // footers still name the original deal; Summary opens selected
    const foot = String((D.setName || D.subjectName || 'Comp set')).replace(/&/g, '&&');
    wb.eachSheet((w) => { const h = w.headerFooter; if (h) ['oddFooter', 'evenFooter', 'firstFooter', 'oddHeader'].forEach((k) => { if (typeof h[k] === 'string') h[k] = h[k].replace(/Littleton Equine/g, foot); }); (w.views || []).forEach((v) => { v.tabSelected = w.name === 'Summary'; }); });
    // order: Summary, Sort, Master Data, Affordable Housing, Directory, Lookups, subject, comps
    return wb;
  }

  const api = { build, BUCKETS, fitPlans };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.wbUmsBuild = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* Browser hook: Actions → Unit mix saturation. Pulls the set from compsets.js (wbCsReport), fetches the template, builds, downloads. */
(function () {
  if (typeof window === 'undefined') return;
  const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
  let libP = null;
  const loadLib = () => libP || (libP = new Promise((res, rej) => { if (window.ExcelJS) return res(); const s = document.createElement('script'); s.src = LIB; s.onload = () => res(); s.onerror = () => { libP = null; rej(new Error('Excel library did not load')); }; document.head.appendChild(s); }));
  const toast = (t) => { try { if (window.WB && WB.toast) WB.toast(t); } catch (e) {} };
  const num = (v) => (v == null || v === '' || isNaN(v) ? null : +v);
  function plansOf(p) {
    const fps = Array.isArray(p.floorplans) && p.floorplans.length ? p.floorplans : null;
    if (fps) return fps.filter((x) => x.u && x.sf).map((x) => ({ b: +x.b || 0, ba: num(x.ba), sf: +x.sf, u: +x.u, av: num(x.av), a: x.a != null ? +x.a : (x.as && x.sf ? x.as * x.sf : null) }));
    return [['unitsStudio', 'studio', 0], ['units1Bed', 'one', 1], ['units2Bed', 'two', 2], ['units3Bed', 'three', 3]]
      .map(([uk, k, b]) => ({ b, sf: num(p[k + 'SF']), u: num(p[uk]), a: num(p[k + 'Rent']), label: `${b === 0 ? 'Studio' : b + ' bed'} average · from CoStar summary` }))
      .filter((x) => x.u && x.sf);
  }
  function rpRows(bl, cs) {
    try {
      if (!bl) return null;
      const B = window.wbCsRpForecast ? window.wbCsRpForecast(cs, bl) : { f: typeof getRpForecastForWbSubmarket === 'function' ? getRpForecastForWbSubmarket(bl) : null, label: bl };
      const f = B.f; if (!f) return null;
      const Y = typeof CURRENT_YEAR !== 'undefined' ? CURRENT_YEAR : new Date().getFullYear();
      const rows = [];
      for (let y = Y; y < Y + 9; y++) { const r = f[y]; if (!r) continue; const oc = num(r.oc); rows.push({ year: y, sp: num(r.sp), dm: num(r.dm), ig: r.sp != null && r.eu ? r.sp / r.eu : null, yr: num(r.yR), oc: oc != null && oc > 1 ? oc / 100 : oc, basis: 'RealPage forecast' }); }
      return rows.length ? { label: bl + (B.label && B.label !== bl ? ' (RealPage ' + B.label + ')' : ''), rows } : null;
    } catch (e) { return null; }
  }
  window.wbCsUms = async function (cs) {
    if (!cs || typeof window.wbCsReport !== 'function' || !window.wbUmsBuild) return;
    toast('Building the unit mix survey…');
    try {
      const base = (document.querySelector('script[src*="cs-ums.js"]') || {}).src || location.href;
      const [R, buf] = await Promise.all([window.wbCsReport(cs), fetch(new URL('docs/ums-template.xlsx', base)).then((r) => { if (!r.ok) throw new Error('template missing'); return r.arrayBuffer(); }), loadLib()]);
      const comps = R.ex.map(({ p, pre, lease, occ, wks }) => ({
        name: p.name, address: p.address, city: p.city, state: p.state || 'CO', submarket: p.submarket, units: p.units, style: p.style,
        status: pre ? 'Pre-Leasing' : lease ? 'Lease-Up' : 'Stabilized', owner: p.owner, developer: p.developer, manager: p.propertyManager,
        yearBuilt: p.yearBuilt, stories: p.stories, occ: occ != null ? occ : null, star: p.starRating, wks: wks || 0, plans: plansOf(p),
      })).filter((c) => c.plans.length);
      if (!comps.length) { toast('No rent comps with unit mix data in this set yet.'); return; }
      const asOf = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      const sub = (R.ums && R.ums.ours || []).filter((o) => o.sf || o.u).map((o) => ({ n: o.n, b: o.b, sf: o.sf, u: o.u, r: o.r, note: o.note }));
      const wb = await window.wbUmsBuild.build(window.ExcelJS, buf, { subjectName: (R.ums && R.ums.name && R.ums.name !== 'Subject') ? R.ums.name : 'Subject', setName: cs.name, asOf, comps, subjectPlans: sub, rp: rpRows(R.pipe && R.pipe.bl, cs) });
      const out = await wb.xlsx.writeBuffer();
      const d = new Date(), stamp = `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}${String(d.getFullYear()).slice(2)}`;
      const name = `Willow Bridge - ${String(cs.name || 'Comp set').replace(/[^\w\s.-]/g, '').trim()} unit mix survey ${stamp}.xlsx`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      toast('Unit mix survey downloaded.');
    } catch (e) { console.error('[ums]', e); toast('Couldn’t build the unit mix survey: ' + (e.message || e)); }
  };
})();
