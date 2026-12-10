/* Property website tracking (Nov 23): the "Website" section of the property card.
   Editors turn tracking on with the site's URL, how often and until when. A scheduled Supabase function
   (web-scrape) reads the site and saves a snapshot each run; this file only reads those snapshots.
   What a single read gives: units listed as available, asking rent by bedroom ($/SF first), the posted special.
   What needs time: leasing pace (units dropping off the list) — shown once there are 14 days of reads. */
(function () {
  const S = () => WB.sb.schema('market');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el) => (el || document).querySelector(sel);
  const money = (v) => v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US');
  const psf = (v) => v == null ? '—' : '$' + (+v).toFixed(2);
  const BEDS = { '0': 'Studio', '1': '1 Bed', '2': '2 Bed', '3': '3 Bed', '4': '4 Bed', '?': 'Unknown' };
  const PLAT = { greystar: 'Greystar site', 'unit-rows': 'property site', browser: 'read in a browser' };
  const MIN_DAYS = 14;
  let cur = null;   // { p, uuid, track, snaps }

  const canEdit = () => { try { return window.wbCsCanEdit ? window.wbCsCanEdit() : false; } catch (e) { return false; } };
  const uuidOf = (p) => { const W = window.__WBD || {}; return (W.propByCostar && W.propByCostar[p.id]) || p.id; };
  const ago = (iso) => {
    if (!iso) return 'never';
    const h = (Date.now() - Date.parse(iso)) / 36e5;
    return h < 1 ? 'under an hour ago' : h < 24 ? Math.round(h) + ' hr ago' : Math.round(h / 24) + ' days ago';
  };
  const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  // leasing pace: units listed on one read and gone on the next. A signal, not a fact: a unit can come off for other reasons.
  // server errors in plain words; anything the regular reader can't reach goes to the browser reader the next morning
  function plainError(e) {
    const next = ' Press Read now to send it to the browser reader, or paste the page in.';
    if (/connection reset|connection closed|connect\)|os error|tcp connect|dns|signal has been aborted|timed? ?out/i.test(e)) return 'the website refused or dropped the connection from our server.' + next;
    if (/answered 403/i.test(e)) return 'the website blocks automated visits.' + next;
    if (/answered 404/i.test(e)) return 'that page doesn’t exist anymore. Check the link in Settings.';
    return e;
  }
  // Leasing pace (Dec 10), same rule ApartmentIQ uses: a unit that drops off the site is an application for 7 days.
  // Back on the site inside 7 days = a cancel / hold / rotation, not a lease. Off for 7 days = a lease, dated the day it came off.
  // Unit numbers are normalized ("Unit 1-308 details" = "1-308"), and a read that shares almost no units with the reads around it
  // (a different reader or page format) is set aside instead of counting every unit as leased and re-listed.
  const HOLD_DAYS = 7;
  const normUnit = (u) => String(u == null ? '' : u).toLowerCase().replace(/\s*(details|view|apply( now)?|select|available|tour)\s*$/g, '').replace(/^(unit|apt\.?|apartment|#|no\.?)\s*/g, '').replace(/[\s#]+/g, '').trim();
  function pace(snaps) {
    let reads = snaps.filter((s) => s.ok && Array.isArray(s.units) && s.units.length && !(s.summary && s.summary.level === 'plan'))
      .map((s) => ({ t: Date.parse(s.scraped_at), ids: new Set(s.units.map((u) => normUnit(u.unit)).filter(Boolean)), plans: s.units.reduce((m, u) => { const k = String(u.plan || u.beds || '?'); m[k] = (m[k] || 0) + 1; return m; }, {}) }));
    if (reads.length < 2) return null;
    // set aside reads that look like a different page: under 50% of their units match both neighbours
    const ov = (a, b) => { let n = 0; a.forEach((x) => { if (b.has(x)) n++; }); return n / Math.max(1, Math.min(a.size, b.size)); };
    const bad = reads.filter((r, i) => { const pv = reads[i - 1], nx = reads[i + 1]; const o1 = pv ? ov(r.ids, pv.ids) : 1, o2 = nx ? ov(r.ids, nx.ids) : 1; return (pv || nx) && o1 < 0.5 && o2 < 0.5; });
    reads = reads.filter((r) => !bad.includes(r));
    if (reads.length < 2) return null;
    const t0 = reads[0].t, tN = reads[reads.length - 1].t, DAY = 864e5;
    // each unit's spells on the site
    const ids = new Set(); reads.forEach((r) => r.ids.forEach((x) => ids.add(x)));
    let leases = 0, pending = 0, relisted = 0, fresh = 0;
    const leaseDays = [];
    ids.forEach((id) => {
      let on = reads[0].ids.has(id), offAt = null;
      if (!on) fresh++;
      for (let i = 1; i < reads.length; i++) {
        const now = reads[i].ids.has(id);
        if (on && !now) offAt = reads[i].t;
        if (!on && now) {
          if (offAt != null) { if (reads[i].t - offAt < HOLD_DAYS * DAY) relisted++; else { leases++; leaseDays.push(offAt); } offAt = null; }
          else if (i > 0 && !reads[0].ids.has(id)) { /* first appearance: counted in fresh */ }
        }
        on = now;
      }
      if (!on && offAt != null) { if (tN - offAt >= HOLD_DAYS * DAY) { leases++; leaseDays.push(offAt); } else pending++; }
    });
    // only removals at least 7 days old can be confirmed, so the pace window ends 7 days before the last read
    const confirmable = Math.max(0, (tN - HOLD_DAYS * DAY) - t0) / DAY;
    // capped display: some plan shows the exact same count on most reads while its units change underneath
    const keys = new Set(); reads.forEach((r) => Object.keys(r.plans).forEach((k) => keys.add(k)));
    let capped = 0; keys.forEach((k) => { const c = reads.map((r) => r.plans[k] || 0); const mx = Math.max(...c); if (mx >= 3 && c.filter((v) => v === mx).length >= reads.length * 0.8) capped++; });
    const churn = relisted / Math.max(1, leases + relisted);
    return { leases, pending, relisted, fresh, badReads: bad.length, reads: reads.length, days: (tN - t0) / DAY, confirmDays: confirmable,
      perWeek: confirmable >= 1 ? leases / confirmable * 7 : null, capped: capped >= Math.max(2, keys.size * 0.5) && relisted >= 3, churn,
      net: [...reads[0].ids].length - [...reads[reads.length - 1].ids].length };
  }

  function spark(snaps) {
    const pts = snaps.filter((s) => s.ok && s.summary).map((s) => [Date.parse(s.scraped_at), s.summary.available]);
    if (pts.length < 3) return '';
    const W = 220, H = 36, x0 = pts[0][0], x1 = pts[pts.length - 1][0] || x0 + 1;
    const ys = pts.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys) || 1;
    const X = (t) => (t - x0) / ((x1 - x0) || 1) * (W - 4) + 2, Y = (v) => H - 3 - (v - lo) / ((hi - lo) || 1) * (H - 6);
    return `<svg class="wbw-spark" viewBox="0 0 ${W} ${H}" aria-label="Units listed over time"><polyline points="${pts.map((p) => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="#432890" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  }

  function paint() {
    const host = $('#wbw'); if (!host || !cur) return;
    const { p, track, snaps } = cur;
    if (!track) {
      host.innerHTML = canEdit() ? `<div class="detail-section-title">Website</div>
        <div class="wbw-off"><p>Read this property’s website: units listed, asking rent by unit type and the posted special, next to CoStar’s figures.</p>
        <button type="button" class="wbw-btn" data-act="once">Read website…</button></div>` : '';
      return;
    }
    const last = [...snaps].reverse().find((s) => s.ok);
    const lastAny = snaps[snaps.length - 1];
    const status = track.frequency === 'once' ? 'Read once (no schedule)' : !track.enabled ? `Paused${track.last_error && /^Stopped/.test(track.last_error) ? ' · ' + esc(track.last_error) : ''}`
      : `${track.frequency === 'weekly' ? 'Weekly' : 'Daily'}${track.until ? ' until ' + day(track.until + 'T12:00:00') : ' until ' + (track.stop_at_occ || 95) + '% occupied'}`;
    const menu = canEdit() ? `<span class="wbw-acts">
        <button type="button" data-act="run" title="Read the site now (at most every 10 minutes)">Read now</button>
        ${track.frequency === 'once' ? '' : `<button type="button" data-act="toggle">${track.enabled ? 'Pause' : 'Resume'}</button>`}
        <button type="button" data-act="setup">Settings</button></span>` : '';
    let body = '';
    // Dec 3: queued for the browser reader (GitHub Actions checks every 10 minutes), and a paste-it-in fallback for sites that block both readers
    const queued = track.browser_requested_at && (!lastAny || Date.parse(track.browser_requested_at) >= Date.parse(lastAny.scraped_at) - 5000);
    const pasteLink = canEdit() ? ' <button type="button" class="wbw-link" data-act="paste">Paste the page instead</button>' : '';
    if (queued) {
      body = `<p class="wbw-note wbw-queued"><span class="wbw-dot"></span>Our server was blocked, so it’s queued for the browser reader. Results usually land within 15 minutes; reopen the property to see them.${pasteLink}</p>`;
    } else if (!last) {
      body = `<p class="wbw-note">${lastAny && lastAny.error ? 'Couldn’t read the site: ' + esc(plainError(lastAny.error)) + pasteLink : (track.frequency === 'once' ? 'Reading the site…' : 'Waiting for the first read. It runs within a minute of turning tracking on, then every morning.')}</p>`;
    } else {
      const s = last.summary || {}, units = +p.units || null;
      const days = (Date.now() - Date.parse(snaps.find((x) => x.ok).scraped_at)) / 864e5;
      const pc = pace(snaps);
      const vsC = (a, b) => a != null && b ? `${a >= b ? '+' : '−'}${Math.abs((a / b - 1) * 100).toFixed(1)}% vs CoStar` : 'CoStar has no figure';
      const wkC = p.concessions == null ? null : p.concessions / 100 * 52;
      const g = (k, v, unit, sub) => `<div class="pcg-c"><div class="pcg-k">${k}</div><div class="pcg-v">${v}${unit ? `<i>${unit}</i>` : ''}</div><div class="pcg-s">${sub || '&nbsp;'}</div></div>`;
      const plan = s.level === 'plan';   // the site shows floor plans with "starting at" prices, not individual units
      const ready = pc && pc.days >= MIN_DAYS && pc.perWeek != null;
      const paceCell = plan ? g('Leasing pace', '—', '', 'needs a unit list; this site shows floor plans only') : ready
        ? (pc.confirmDays >= 30   // a month of confirmable reads: switch to leases per month (lease-up convention)
          ? g('Leasing pace', (pc.leases / pc.confirmDays * 30.4).toFixed(1), ' /mo', `${pc.leases} leased · ${pc.pending} pending · ${(pc.perWeek).toFixed(1)}/wk${pc.capped ? ' · <span class="wbw-err">site caps units shown</span>' : ''}`)
          : g('Leasing pace', pc.perWeek.toFixed(1), ' /wk', `${pc.leases} leased · ${pc.pending} pending · switches to /mo after 30 days${pc.capped ? ' · <span class="wbw-err">site caps units shown</span>' : ''}`))
        : g('Leasing pace', 'Building', '', `day ${Math.max(1, Math.round(days) + 1)} of ${MIN_DAYS} · needs two weeks of reads`);
      const rows = Object.keys(s.byBeds || {}).sort().map((k) => { const b = s.byBeds[k];
        return `<tr><td>${BEDS[k] || k + ' Bed'}</td><td class="num">${b.n}</td><td class="num">${b.sf ? Math.round(b.sf).toLocaleString('en-US') : '—'}</td><td class="num"><b>${psf(b.psf)}</b></td><td class="num">${money(b.rent)}</td><td class="num">${money(b.min)}</td></tr>`; }).join('');
      body = `<div class="pcg pcg4">
          ${g('Listed available', s.available == null ? '—' : s.available, units ? ` of ${units.toLocaleString('en-US')}` : '', units && s.available != null ? `${(s.available / units * 100).toFixed(0)}% of units` : '')}
          ${g(plan ? 'Asking from' : 'Asking', psf(s.psf), '/SF', `${money(s.rent)}/mo · ${vsC(s.psf, p.avgAskingSF)}`)}
          ${g('Special', last.weeks_free != null ? (+last.weeks_free).toFixed(1).replace(/\.0$/, '') : (last.specials ? 'Listed' : 'None'), last.weeks_free != null ? ' wks' : '', wkC != null ? `CoStar shows ${wkC.toFixed(1)} wks` : 'CoStar has no figure')}
          ${paceCell}
        </div>
        ${last.specials ? `<p class="wbw-special">“${esc(last.specials)}”</p>` : ''}
        <table class="unit-mix-table wbw-tbl"><thead><tr><th style="text-align:left">Type</th><th class="num">Listed</th><th class="num">Avg SF</th><th class="num">Asking / SF</th><th class="num">Asking / Mo</th><th class="num" title="Cheapest unit of this type listed on the site today">Lowest / Mo</th></tr></thead><tbody>${rows}</tbody></table>
        ${spark(snaps) ? `<div class="wbw-trend">${spark(snaps)}<span>Units listed, ${day(snaps.find((x) => x.ok).scraped_at)} to today${pc ? ` · ${pc.leases} leased (off 7+ days), ${pc.pending} pending, ${pc.relisted} back on the site, ${pc.fresh} newly listed${pc.badReads ? ` · ${pc.badReads} read${pc.badReads > 1 ? 's' : ''} set aside (page came back in a different format)` : ''}` : ''}</span></div>` : ''}
        <p class="wbw-note">${plan ? 'This site lists floor plans, not individual units, so these are each plan’s “starting at” price weighted by units available.' : 'Asking rents are what the site quotes today for available units only, not the whole building.'} ${ready ? `A unit counts as leased once it has been off the site 7 days; back on sooner is a hold or cancel, not a lease. Pace covers the ${Math.round(pc.confirmDays)} days that can be confirmed so far.${pc.capped ? ' This site seems to cap how many units it shows per floor plan, so units rotate on and off and the pace likely runs low; lean on CoStar’s occupancy here.' : ''}` : ''}</p>`;
    }
    host.innerHTML = `<div class="detail-section-title wbw-h">Website <span class="wbw-src">${esc(PLAT[track.platform] || 'website')} · ${status} · last read ${ago(track.last_ok_at)}${track.last_error && track.enabled ? ' · <span class="wbw-err">last try failed</span>' : ''}</span>${menu}</div>
      ${body}
      <p class="wbw-url"><a href="${esc(track.url)}" target="_blank" rel="noopener">${esc(track.url.replace(/^https:\/\//, ''))}</a></p>`;
  }

  // ---------- paste the page (sites that block automated reading) ----------
  function pasteForm() {
    const host = $('#wbw'); if (!host || !cur) return;
    host.innerHTML = `<div class="detail-section-title">Website</div>
      <div class="wbw-form">
        <p class="wbw-note" style="margin:0 0 10px">Open <a href="${esc(cur.track.url)}" target="_blank" rel="noopener">the floor plans page</a>, press <b>Ctrl+A</b> then <b>Ctrl+C</b>, and paste it below. Floor plans, sizes, prices, units available and the special are read the same way as an automatic read.</p>
        <textarea class="edit-input" id="wbw-paste" rows="7" placeholder="Paste the whole page here" style="width:100%;font:13px/1.4 Aptos,sans-serif"></textarea>
        <div class="wbw-formacts"><button type="button" class="wbw-btn" data-act="paste-go">Read what I pasted</button><button type="button" class="wbw-link" data-act="cancel">Cancel</button><span class="wbw-msg" id="wbw-msg"></span></div>
      </div>`;
    setTimeout(() => { const t = $('#wbw-paste'); if (t) t.focus(); }, 30);
  }
  // pasted page text -> one card per floor plan / unit: its name line, then its lines down to the price
  function pasteCards(text) {
    const raw = String(text || '').split(/\r?\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const lines = [];
    for (let i = 0; i < raw.length; i++) {   // "1" + "Bed" on separate lines -> "1 Bed"
      if (/^\d+(\.\d)?$/.test(raw[i]) && raw[i + 1] && /^(bed|bath|br|ba|bd)/i.test(raw[i + 1])) { lines.push(raw[i] + ' ' + raw[i + 1]); i++; } else lines.push(raw[i]);
    }
    const BED = /^(studio|\d+\s*(bed|br|bd)\b|(one|two|three|four)[\s-]+bed)/i, PRICE = /\$\s?\d{1,2},?\d{3}/;
    const cards = [];
    for (let i = 0; i < lines.length; i++) {
      if (!BED.test(lines[i])) continue;
      const name = i > 0 && !BED.test(lines[i - 1]) && !PRICE.test(lines[i - 1]) ? lines[i - 1] : '';
      const buf = [name];
      for (let j = i; j < Math.min(lines.length, i + 14); j++) {
        if (j > i && BED.test(lines[j])) break;
        buf.push(lines[j]);
        if (PRICE.test(lines[j])) break;
      }
      if (buf.some((l) => PRICE.test(l))) cards.push(buf.join(' | '));
    }
    return cards;
  }
  async function pasteGo() {
    const text = ($('#wbw-paste') || {}).value || '', msg = $('#wbw-msg');
    if (text.trim().length < 40) { if (msg) msg.textContent = 'Paste the page first'; return; }
    if (msg) msg.textContent = 'Reading…';
    try {
      const { data: s } = await WB.sb.auth.getSession();
      const r = await fetch(WB.SB_URL + '/functions/v1/web-scrape', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (s && s.session ? s.session.access_token : '') }, body: JSON.stringify({ paste_ingest: { track_id: cur.track.id, text: text.slice(0, 400000), cards: pasteCards(text) } }) });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) { if (msg) msg.textContent = j.error || 'Couldn’t read that'; return; }
      WB.toast && WB.toast(`Read ${j.units} ${/cards/.test(j.how) ? 'floor plans' : 'units'} from what you pasted`);
    } catch (e) { if (msg) msg.textContent = 'Couldn’t send it: ' + e.message; return; }
    await load(cur.p, true);
  }

  function setup(once) {
    const host = $('#wbw'); if (!host || !cur) return;
    const t = cur.track || (once ? { frequency: 'once' } : {});
    host.innerHTML = `<div class="detail-section-title">Website</div>
      <div class="wbw-form">
        <label class="wbw-f wide"><span>Website page that lists available units</span><input class="edit-input" id="wbw-url" type="url" placeholder="https://…" value="${esc(t.url || '')}"></label>
        <label class="wbw-f"><span>How often</span><select class="edit-input" id="wbw-freq"><option value="once"${t.frequency === 'once' ? ' selected' : ''}>Just once (no schedule)</option><option value="daily"${!t.frequency || t.frequency === 'daily' ? ' selected' : ''}>Daily</option><option value="weekly"${t.frequency === 'weekly' ? ' selected' : ''}>Weekly</option></select></label>
        <label class="wbw-f wbw-sched"${t.frequency === 'once' ? ' hidden' : ''}><span>Stop on <em>(optional)</em></span><input class="edit-input" id="wbw-until" type="date" value="${esc(t.until || '')}"></label>
        <label class="wbw-f wbw-sched"${t.frequency === 'once' ? ' hidden' : ''}><span>Or once occupancy reaches</span><input class="edit-input" id="wbw-stop" type="number" min="50" max="100" step="1" value="${t.stop_at_occ != null ? t.stop_at_occ : 95}"></label>
        <p class="wbw-hint">Paste the property’s website. It finds the floor plans page on its own. “Just once” reads it now and doesn’t repeat; use Read now to check again later.</p>
        <div class="wbw-formacts"><button type="button" class="wbw-btn" data-act="save">${cur.track ? 'Save' : once ? 'Read it' : 'Start tracking'}</button><button type="button" class="wbw-link" data-act="cancel">Cancel</button>
        ${cur.track ? '<button type="button" class="wbw-link wbw-danger" data-act="delete">Stop tracking and delete its readings</button>' : ''}<span class="wbw-msg" id="wbw-msg"></span></div>
      </div>`;
  }

  async function runNow() {
    if (!cur || !cur.track) return;
    try {
      const { data: s } = await WB.sb.auth.getSession();
      const r = await fetch(WB.SB_URL + '/functions/v1/web-scrape', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (s && s.session ? s.session.access_token : '') }, body: JSON.stringify({ track_id: cur.track.id }) });
      const j = await r.json().catch(() => ({}));
      if (j.queued) WB.toast && WB.toast('Sent to the browser reader. Results in about 15 minutes.');
      else if (j.skipped) WB.toast && WB.toast('Read in the last 10 minutes already');
      else if (j.error) WB.toast && WB.toast(j.error);
    } catch (e) { /* the scheduled run will pick it up */ }
    await load(cur.p, true);
  }

  async function act(a) {
    if (!cur) return;
    if (a === 'setup') return setup();
    if (a === 'once') return setup(true);
    if (a === 'freq') { document.querySelectorAll('#wbw .wbw-sched').forEach((el) => { el.hidden = $('#wbw-freq').value === 'once'; }); return; }
    if (a === 'cancel') return paint();
    if (a === 'paste') return pasteForm();
    if (a === 'paste-go') return pasteGo();
    if (a === 'run') { const h = $('#wbw .wbw-acts'); if (h) h.innerHTML = '<span class="wbw-src">Reading…</span>'; return runNow(); }
    if (a === 'toggle') {
      const { error } = await S().from('web_tracks').update({ enabled: !cur.track.enabled, last_error: null }).eq('id', cur.track.id);
      if (error) return alert('Couldn’t change it: ' + error.message);
      return load(cur.p, true);
    }
    if (a === 'delete') {
      if (!confirm('Stop tracking this website and delete all of its readings?')) return;
      const { error } = await S().from('web_tracks').delete().eq('id', cur.track.id);
      if (error) return alert('Couldn’t delete: ' + error.message);
      cur.track = null; cur.snaps = []; return paint();
    }
    if (a === 'save') {
      const msg = $('#wbw-msg'), url = ($('#wbw-url').value || '').trim();
      if (!/^https:\/\/[^\s]+\.[^\s]+/.test(url)) { msg.textContent = 'Paste the full https:// address'; return; }
      const row = { property_id: cur.uuid, market_id: (window.__WBD || {}).market, url, frequency: $('#wbw-freq').value, until: $('#wbw-until').value || null, stop_at_occ: +$('#wbw-stop').value || 95, enabled: true };
      msg.textContent = 'Saving…';
      const q = cur.track ? S().from('web_tracks').update(row).eq('id', cur.track.id).select('*') : S().from('web_tracks').insert(row).select('*');
      const { data, error } = await q;
      if (error || !data || !data.length) { msg.textContent = 'Couldn’t save: ' + ((error && error.message) || 'no edit access in this market'); return; }
      const fresh = !cur.track || cur.track.url !== url;
      cur.track = data[0]; paint();
      if (fresh) { const h = $('#wbw .wbw-acts'); if (h) h.innerHTML = '<span class="wbw-src">Reading the site…</span>'; await runNow(); }
    }
  }

  async function load(p, force) {
    const uuid = uuidOf(p);
    if (!force && cur && cur.uuid === uuid) { paint(); return; }
    cur = { p, uuid, track: null, snaps: [] };
    const { data: t } = await S().from('web_tracks').select('*').eq('property_id', uuid).maybeSingle();
    if (!cur || cur.uuid !== uuid) return;
    cur.track = t || null;
    if (t) {
      const { data: s } = await S().from('web_snapshots').select('scraped_at,ok,error,summary,specials,weeks_free,units').eq('track_id', t.id).order('scraped_at').limit(400);
      if (!cur || cur.uuid !== uuid) return;
      cur.snaps = s || [];
    }
    cur.p = p; paint();
  }

  document.addEventListener('change', (e) => { if (e.target && e.target.id === 'wbw-freq') act('freq'); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#wbw [data-act]'); if (!b) return;
    e.preventDefault(); act(b.dataset.act);
  });
  window.wbWebFill = (p) => { load(p).catch((e) => console.warn('[website]', e)); };
})();
