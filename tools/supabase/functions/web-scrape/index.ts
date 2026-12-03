// web-scrape: reads tracked property websites and saves a snapshot per run (market.web_snapshots).
// Runs daily from pg_cron (6:15am Mountain, with the scheduler key); the property card can also ask for one run of a single track (editors only).
// The browser reader (GitHub Actions, tools/browser-reader) sends rendered pages here for sites whose units load after the page opens.
// No Claude or third-party service involved: plain fetch + a reader per website platform.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const M = sb.schema('market');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

type Unit = { unit: string; plan?: string; beds?: number | null; sf?: number | null; rent?: number | null; available?: string | null; count?: number | null; level?: 'plan' };

async function get(url: string): Promise<string> {
  if (!/^https?:\/\//i.test(url)) throw new Error('Only web addresses (http/https) can be read');
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 25000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' }, redirect: 'follow', signal: ac.signal });
    if (!r.ok) throw new Error(`The website answered ${r.status}${r.status === 403 ? ' (it blocks automated visits)' : ''}`);
    return await r.text();
  } finally { clearTimeout(t); }
}

// ---- readers -------------------------------------------------------------------------------------
// Greystar (greystar.com property pages): units sit in the page's embedded data; bedrooms come from the floor plan list.
function readGreystar(html: string): Unit[] {
  const s = html.replace(/\\+"/g, '"');
  const beds: Record<string, number> = {};
  for (const m of s.matchAll(/"identifier":"(\d+)","name":"([^"]*)","numberOfBedrooms":(\d+)/g)) beds[m[1]] = +m[3];
  const out: Record<string, Unit> = {};
  const re = /"area":(\d+(?:\.\d+)?),"availableOn":"([^"]*)","floorPlanId":"(\d+)","floorPlanLabel":"([^"]*)"((?:(?!"area":)[\s\S]){0,6000}?)"unitNumber":"([^"]+)"/g;
  for (const m of s.matchAll(re)) {
    const mid = m[5];
    // price: minPrice when given; else the per-term table ("<day>-<months>":rent), 12-month terms first, else the lowest
    let price: any = (mid.match(/"minPrice":(\d+(?:\.\d+)?)/) || [])[1];
    if (!price) {
      const terms = [...mid.matchAll(/"\d{1,3}-(\d{1,2})":(\d{3,5})/g)].map((t) => ({ m: +t[1], v: +t[2] }));
      const twelve = terms.filter((t) => t.m === 12).map((t) => t.v), all = terms.map((t) => t.v);
      price = twelve.length ? Math.min(...twelve) : all.length ? Math.min(...all) : null;
    }
    const uid = (mid.match(/"unitId":"(\d+)"/) || [])[1] || m[6];
    out[uid] = { unit: m[6], plan: m[4], beds: beds[m[3]] ?? null, sf: +m[1] || null, rent: price && +price > 0 ? +price : null, available: m[2] || null };
  }
  return Object.values(out);
}
// Sites that list units as <tr class="unit" data-price=… data-sq-footage=… data-type=beds …> (Shorehaven's theme and similar)
function readUnitRows(html: string): Unit[] {
  const out: Record<string, Unit> = {};
  const re = /<tr class="unit"([^>]*)>([\s\S]*?)<\/tr>/g;
  for (const m of html.matchAll(re)) {
    const a = m[1], body = m[2];
    const at = (k: string) => (a.match(new RegExp(`data-${k}="([^"]*)"`)) || [])[1];
    if (at('availability') === 'false') continue;
    const unit = (body.match(/View unit ([^"]+)"/) || body.match(/Apply for unit ([^"]+)"/) || [])[1];
    if (!unit) continue;
    const d = at('available-date'); let iso: string | null = null;
    if (d && /^\d{2}\/\d{2}\/\d{4}$/.test(d)) { const [mm, dd, yy] = d.split('/'); iso = `${yy}-${mm}-${dd}`; }
    const plan = (body.match(/floor-plans\/([^/"]+)\//) || [])[1];
    const price = +at('price')!;   // -1 / 0 = "call for pricing"
    out[unit] = { unit, plan, beds: at('type') != null && at('type') !== '' ? +at('type')! : null, sf: +at('sq-footage')! || null, rent: price > 0 ? price : null, available: iso };
  }
  return Object.values(out);
}
// SightMap (Engrain) interactive maps, embedded on many Class A sites: the embed page names a JSON feed with every listed unit
async function readSightMap(html: string): Promise<Unit[]> {
  const ids = [...new Set([...html.matchAll(/sightmap\.com\/embed\/([a-z0-9]{6,})/gi), ...html.matchAll(/["']?sightmap_?id["']?\s*[:=]\s*["']([a-z0-9]{6,})["']/gi), ...html.matchAll(/data-sightmap(?:-embed)?-id=["']([a-z0-9]{6,})["']/gi)].map((m) => m[1]).filter((x) => x !== 'api'))].slice(0, 3);
  const out: Record<string, Unit> = {};
  for (const id of ids) {
    const page = await get(`https://sightmap.com/embed/${id}`);
    const feeds = [...new Set([...page.replace(/\\\//g, '/').matchAll(/https:\/\/sightmap\.com\/app\/api\/v1\/[a-z0-9]+\/sightmaps\/\d+/gi)].map((m) => m[0]))].slice(0, 4);
    for (const f of feeds) {
      const j = JSON.parse(await get(f)); const d = j && j.data; if (!d) continue;
      const beds: Record<string, number> = {}, plans: Record<string, string> = {};
      for (const fp of d.floor_plans || []) { beds[String(fp.id)] = fp.bedroom_count; plans[String(fp.id)] = fp.name && typeof fp.name === 'object' ? fp.name.name : fp.name; }
      for (const u of d.units || []) {
        const key = String(u.unit_number || u.label || u.id);
        out[key] = { unit: key, plan: plans[String(u.floor_plan_id)], beds: beds[String(u.floor_plan_id)] ?? null, sf: +u.area || null, rent: +u.price > 0 ? +u.price : null, available: u.available_on || null };
      }
    }
  }
  return Object.values(out);
}
// Jonah Digital sites carry their unit list as JSON in the floor plans page
function readJonah(html: string): Unit[] {
  const s = html.replace(/\\+"/g, '"').replace(/\\\//g, '/');
  const out: Record<string, Unit> = {};
  const starts = [...s.matchAll(/\{"type":"unit","slug":/g)].map((m) => m.index!);
  for (let i = 0; i < starts.length; i++) {
    const seg = s.slice(starts[i], Math.min(starts[i + 1] ?? Infinity, starts[i] + 8000));
    const f = (k: string) => (seg.match(new RegExp(`"${k}":"?([^",}]*)"?`)) || [])[1];
    const unit = f('apartment_number'); if (!unit) continue;
    const b = f('bedrooms'), rent = +(f('rent_min') || 0), ad = +(f('available_date') || 0);
    out[unit] = { unit, plan: f('floorplan_title'), beds: b == null ? null : /studio/i.test(b) ? 0 : +b || null, sf: +(f('square_feet') || 0) || null, rent: rent > 0 ? rent : null, available: ad ? new Date(ad * 1000).toISOString().slice(0, 10) : null };
  }
  return Object.values(out);
}
// Fallback for other platforms: unit records embedded as JSON (unit number + size + rent under any of the common key names)
function readGeneric(html: string): Unit[] {
  const s = html.replace(/\\+"/g, '"');
  const out: Record<string, Unit> = {};
  const UN = /"(?:unit_number|unitNumber|UnitNumber|apartment_number|apartmentNumber|ApartmentName|apartmentName|unit_name|unitName|unitCode|UnitCode)"\s*:\s*"?([A-Za-z0-9\-#]{1,12})"?/g;
  const num = (seg: string, keys: string) => { const m = seg.match(new RegExp(`"(?:${keys})"\\s*:\\s*"?\\$?([\\d,]+(?:\\.\\d+)?)`)); return m ? +m[1].replace(/,/g, '') : null; };
  for (const m of s.matchAll(UN)) {
    const seg = s.slice(Math.max(0, m.index! - 900), m.index! + 900);
    const sf = num(seg, 'square_feet|squareFeet|SquareFeet|sqft|SQFT|SqFt|sq_ft|area|MaxSqFt|MinSqFt|size');
    const rent = num(seg, 'rent_min|minRent|MinimumRent|MinRent|minimumRent|rent|Rent|price|Price|effectiveRent|EffectiveRent|marketRent|MarketRent|amount');
    const beds = num(seg, 'bedrooms|Bedrooms|beds|Beds|bedroom_count|bedroomCount|BedRooms|numberOfBedrooms');
    if (!rent || rent < 300 || rent > 30000) continue;
    out[m[1]] = { unit: m[1], beds: beds != null && beds <= 6 ? beds : null, sf: sf && sf >= 200 && sf <= 6000 ? sf : null, rent, available: null };
  }
  const units = Object.values(out);
  return units.length >= 3 ? units : [];
}
// Rendered pages (from the browser reader, or sites that print units into the HTML): read the visible text.
// Each "Unit 0308 … $1,595 … 745 sq ft" stretch becomes a unit; bedrooms come from the stretch or the floor plan heading above it.
function readRendered(html: string): Unit[] {
  const txt = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/gi, ' ').replace(/<[^>]+>/g, ' | ')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#36;/g, '$').replace(/\s+/g, ' ').replace(/(\s*\|\s*)+/g, ' | ');
  const marks = [...txt.matchAll(/\b(?:Unit|Apt\.?|Apartment|Residence|Home)\s*(?:#|No\.?)?\s*:?\s*([A-Z]{0,2}-?\d{2,5}[A-Z]?(?:-\d{1,4})?)\b/g)];
  const out: Record<string, Unit> = {};
  for (let i = 0; i < marks.length; i++) {
    const at = marks[i].index!, end = Math.min(marks[i + 1] ? marks[i + 1].index! : txt.length, at + 700);
    const seg = txt.slice(at, end);
    const pm = seg.match(/\$\s?(\d{1,2},?\d{3})(?:\.\d{2})?(?!\d)/); if (!pm) continue;
    const rent = +pm[1].replace(/,/g, ''); if (rent < 500 || rent > 25000) continue;
    // size and bedrooms: this unit's own text near its price, else the floor plan heading above it (not the next plan's heading)
    const core = seg.slice(0, pm.index! + pm[0].length + 30), before = seg.slice(0, pm.index!), back = txt.slice(Math.max(0, at - 700), at);
    const SF = /(\d,\d{3}|\d{3,4})\s*(?:sq\.?\s*ft\.?|sf\b|sqft|square\s+feet)/gi, BD = /\bstudio\b|\b(\d)\s*(?:bed(?:room)?s?|br|bd)\b/gi;
    const last = (t: string, re: RegExp) => { const a = [...t.matchAll(re)]; return a.length ? a[a.length - 1] : null; };
    const sm = core.match(new RegExp(SF.source, 'i')) || last(back, SF);
    const sf = sm ? +sm[1].replace(/,/g, '') : null;
    const bm = before.match(new RegExp(BD.source, 'i')) || last(back, BD);
    const beds = bm ? (bm[1] ? +bm[1] : 0) : null;
    const dm = core.match(/\b(?:avail(?:able)?\.?\s*(?:on|date)?:?\s*)?(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/i);
    const available = dm ? `${dm[3].length === 2 ? '20' + dm[3] : dm[3]}-${dm[1].padStart(2, '0')}-${dm[2].padStart(2, '0')}` : (/\bavailable\s+now\b|\bnow\b/i.test(core) ? new Date().toISOString().slice(0, 10) : null);
    const key = marks[i][1];
    if (!out[key]) out[key] = { unit: key, beds, sf: sf && sf >= 250 && sf <= 6000 ? sf : null, rent, available };
  }
  const units = Object.values(out);
  return units.length >= 3 ? units : [];
}
// Listing cards from the browser reader: one block of text per unit or per floor plan.
// A card with a unit number is a unit; otherwise it is a floor plan with its "starting at" price and units-available count.
const WORDN: Record<string, number> = { studio: 0, one: 1, two: 2, three: 3, four: 4 };
function readCards(cards: string[]): Unit[] {
  const out: Record<string, Unit> = {};
  for (const c of cards) {
    const pm = c.match(/\$\s?(\d{1,2},?\d{3})(?:\.\d{2})?(?!\d)/); if (!pm) continue;
    const rent = +pm[1].replace(/,/g, ''); if (rent < 500 || rent > 25000) continue;
    const sm = c.match(/(\d,?\d{3}|\d{3,4})\s*(?:-\s*(\d,?\d{3}|\d{3,4})\s*)?sq\.?\s*ft/i);
    const sf = sm ? (sm[2] ? (+sm[1].replace(/,/g, '') + +sm[2].replace(/,/g, '')) / 2 : +sm[1].replace(/,/g, '')) : null;
    const bm = c.match(/\bstudio\b|\b(\d)\s*(?:bed(?:room)?s?|br|bd)\b|\b(one|two|three|four)[\s-]+bed(?:room)?s?\b/i);
    const beds = bm ? (bm[1] ? +bm[1] : bm[2] ? WORDN[bm[2].toLowerCase()] : 0) : null;
    const um = c.match(/\b(?:Unit|Apt\.?|Apartment|Residence|Home)\s*(?:#|No\.?)?\s*:?\s*([A-Z]{0,2}-?\d{2,5}[A-Z]?(?:-\d{1,4})?)\b/);
    if (um) { if (!out[um[1]]) out[um[1]] = { unit: um[1], beds, sf: sf && sf >= 250 && sf <= 6000 ? sf : null, rent }; continue; }
    if (/unavailable|no units|waitlist|call for/i.test(c) && !/\d+\s+units?\s+available/i.test(c)) continue;
    const cm = c.match(/(\d+)\s+(?:(?:units?|homes?|apartments?)\s+)?available/i);
    const name = c.slice(0, Math.min(pm.index!, (c.search(/\b(?:studio|\d\s*bed|one|two|three|four)\b/i) + 1 || 999) - 1)).replace(/total monthly cost.*$|gallery|floor ?plan|zoom in|\||starting(?: at| from)?|from/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 30) || `Plan ${Object.keys(out).length + 1}`;
    const key = name + '|' + (beds ?? '') + '|' + (sf ?? '');
    if (!out[key]) out[key] = { unit: name, plan: name, beds, sf: sf && sf >= 250 && sf <= 6000 ? Math.round(sf) : null, rent, count: cm ? +cm[1] : null, level: 'plan' };
  }
  let units = Object.values(out);
  // floor plan cards: when most show a size, a card without one is something else on the page (e.g. "nearby communities")
  const plans = units.filter((u) => u.level === 'plan');
  if (plans.length && plans.filter((u) => u.sf).length >= plans.length / 2) units = units.filter((u) => u.level !== 'plan' || u.sf);
  return units.length >= 2 ? units : [];
}
function platformOf(url: string, html: string): string | null {
  if (/greystar\.com/i.test(url)) return 'greystar';
  if (/sightmap\.com\/embed\/(?!api\.js)[a-z0-9]{6,}|["']?sightmap_?id["']?\s*[:=]\s*["'][a-z0-9]{6,}|data-sightmap(?:-embed)?-id=/i.test(html)) return 'sightmap';
  if (/jonahdigital/i.test(html) && /"type\\?":\\?"unit\\?"/.test(html)) return 'jonah';
  if (/<tr class="unit"[^>]*data-price=/.test(html)) return 'unit-rows';
  return 'generic';
}
async function readBy(platform: string, html: string): Promise<Unit[]> {
  if (platform === 'greystar') return readGreystar(html);
  if (platform === 'sightmap') { const u = await readSightMap(html).catch(() => []); return u.length ? u : readJonah(html).length ? readJonah(html) : readGeneric(html); }
  if (platform === 'jonah') return readJonah(html);
  if (platform === 'unit-rows') return readUnitRows(html);
  const g = readGeneric(html); return g.length ? g : readRendered(html);
}
// the tracked link is often the home page: look for the floor plans / availability page it links to
function unitPages(url: string, html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href="([^"#]*(?:floor-?plans?|availab|apartments\/?$|units)[^"#]*)"/gi)) {
    try { const u = new URL(m[1], url); if (u.host === new URL(url).host && !/unit-[0-9a-f]{20,}|\/floorplans\/[^/]+\/?$/i.test(u.pathname)) out.push(u.toString()); } catch (_) { /* skip */ }
  }
  for (const p of ['/floorplans/', '/floor-plans/', '/availability/']) out.push(new URL(p, url).toString());
  return [...new Set(out)].filter((u) => u !== url).slice(0, 4);
}

// ---- specials: the promotion as written, and weeks free when it states a number --------------------
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10, twelve: 12 };
function readSpecial(html: string): { text: string | null; weeks: number | null } {
  const txt = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&bull;|&#8226;|&middot;|&#183;/g, '·').replace(/&rsquo;|&#8217;|&#039;|&#39;/g, '’').replace(/&ldquo;|&rdquo;|&#8220;|&#8221;|&quot;/g, '"').replace(/&ndash;|&#8211;|&mdash;|&#8212;/g, '–').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  const m = txt.match(/[^.!?]{0,120}\b(?:up to\s+)?(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|ten|twelve)\s+(weeks?|months?)\s+(?:of\s+)?(?:free|off)\b[^.!?]{0,80}[.!?]?/i);
  if (!m) {
    const f = txt.match(/[^.!?]{0,80}\b(?:special|promotion|look and lease|move-in special)\b[^.!?]{0,120}[.!?]?/i);
    return { text: f ? f[0].trim().slice(0, 240) : null, weeks: null };
  }
  const n = NUM[m[1].toLowerCase()] ?? +m[1];
  const weeks = /month/i.test(m[2]) ? Math.round(n * 52 / 12 * 10) / 10 : n;
  return { text: m[0].trim().slice(0, 240), weeks };
}

function summarize(units: Unit[]) {
  const byBeds: Record<string, { n: number; rent: number | null; sf: number | null; psf: number | null; min: number | null }> = {};
  const w = (u: Unit) => (u.level === 'plan' ? (u.count && u.count > 0 ? u.count : 1) : 1);   // a floor plan row stands for its listed units
  const agg = (us: Unit[]) => {
    const r = us.filter((u) => u.rent), s = us.filter((u) => u.sf), b = us.filter((u) => u.rent && u.sf);
    const W = (a: Unit[]) => a.reduce((x, u) => x + w(u), 0);
    const rent = r.length ? r.reduce((x, u) => x + u.rent! * w(u), 0) / W(r) : null;
    const sf = s.length ? s.reduce((x, u) => x + u.sf! * w(u), 0) / W(s) : null;
    const psf = b.length ? b.reduce((x, u) => x + u.rent! * w(u), 0) / b.reduce((x, u) => x + u.sf! * w(u), 0) : null;
    const min = r.length ? Math.min(...r.map((u) => u.rent!)) : null;
    return { n: W(us), rent, sf, psf, min };
  };
  for (const u of units) { const k = u.beds == null ? '?' : String(u.beds); (byBeds[k] ||= agg([])); }
  for (const k of Object.keys(byBeds)) byBeds[k] = agg(units.filter((u) => (u.beds == null ? '?' : String(u.beds)) === k));
  const plan = units.length > 0 && units.every((u) => u.level === 'plan');
  // floor plans: available = the units the plans say are available (a plan with no count, e.g. "inquire for details", adds none)
  return { available: plan ? (units.some((u) => u.count) ? units.reduce((x, u) => x + (u.count || 0), 0) : null) : agg(units).n, ...agg(units), byBeds, ...(plan ? { level: 'plan' } : {}) };
}

async function occupancyOf(propertyId: string): Promise<number | null> {
  const { data: p } = await sb.schema('core').from('properties').select('attrs').eq('id', propertyId).single();
  const { data: o } = await M.from('property_overrides').select('edits').eq('property_id', propertyId).maybeSingle();
  const v = (o && o.edits && o.edits.vacancy != null) ? +o.edits.vacancy : (p && p.attrs && p.attrs.vacancy != null ? +p.attrs.vacancy : null);
  return v == null || isNaN(v) ? null : 100 - v;
}

// fingerprints of the leasing platforms behind a page (for diagnosing misses)
function hintsOf(html: string): string[] {
  const H: [string, RegExp][] = [['rentcafe', /rentcafe|securecafe|yardi/i], ['entrata', /entrata|prospectportal/i], ['realpage', /realpage|onlineleasing|leasestar|g5-|g5marketing|getg5/i], ['sightmap', /sightmap\.com/i], ['jonah', /jonahdigital/i], ['knock', /knockrentals|knck\.io/i], ['appfolio', /appfolio/i], ['rentpress', /rentpress|30lines/i], ['funnel', /funnelleasing|nestio/i], ['engrain', /engrain/i], ['repli', /repli360|myrepli/i], ['rentmanager', /rentmanager/i], ['nextjs', /__NEXT_DATA__/], ['wordpress', /wp-content/i]];
  return H.filter(([, re]) => re.test(html)).map(([k]) => k);
}

// read one website: the page itself, then the floor plans / availability page it links to
async function readSite(url: string, hint: string | null) {
  let html = await get(url), platform = hint;
  let units: Unit[] = [];
  if (hint && hint !== 'generic' && hint !== 'browser') { units = await readBy(hint, html).catch(() => []); }
  if (!units.length) { platform = platformOf(url, html)!; units = await readBy(platform, html).catch(() => []); }
  let page = url;
  if (!units.length) {
    for (const u of unitPages(url, html)) {
      try { const h2 = await get(u); const p2 = platformOf(u, h2)!; const u2 = await readBy(p2, h2).catch(() => []); if (u2.length) { units = u2; platform = p2; html = h2; page = u; break; } } catch (_) { /* next */ }
    }
  }
  return { html, platform: platform || 'generic', units, page };
}

async function runTrack(t: any) {
  const now = new Date().toISOString();
  let snap: any = { track_id: t.id, property_id: t.property_id, market_id: t.market_id, ok: false };
  let platform = t.platform;
  try {
    const r = await readSite(t.url, t.platform);
    platform = r.platform;
    const units = r.units, html = r.html;
    if (!units.length) throw new Error(platform === 'generic' ? 'Couldn’t find unit prices on this site. The browser reader will try it on its next run.' : 'Read the page but found no units listed. The browser reader will try it on its next run.');
    let sp = readSpecial(html);
    if (!sp.text) {   // many sites put the promotion only on the home page
      try { const home = await get(new URL('/', t.url).toString()); const h = readSpecial(home); if (h.text) sp = h; } catch (_) { /* optional */ }
    }
    snap = { ...snap, ok: true, units, specials: sp.text, weeks_free: sp.weeks, summary: summarize(units) };
    await M.from('web_tracks').update({ platform, last_run_at: now, last_ok_at: now, last_error: null }).eq('id', t.id);
  } catch (e) {
    snap.error = String((e as Error).message || e).slice(0, 300);
    await M.from('web_tracks').update({ platform: t.platform === 'browser' ? 'browser' : platform, last_run_at: now, last_error: snap.error }).eq('id', t.id);
  }
  const { error } = await M.from('web_snapshots').insert(snap);
  if (error) throw error;
  return { id: t.id, ok: snap.ok, units: snap.units ? snap.units.length : 0, error: snap.error || null };
}

// test mode (scheduler key): read websites without saving anything, for measuring the hit rate
async function testUrl(url: string) {
  try {
    const r = await readSite(url, null);
    const s = r.units.length ? summarize(r.units) : null;
    return { url, ok: r.units.length > 0, platform: r.platform, page: r.page, units: r.units.length, rent: s && s.rent ? Math.round(s.rent) : null, psf: s && s.psf ? +s.psf.toFixed(2) : null, special: readSpecial(r.html).text, hints: hintsOf(r.html), len: r.html.length };
  } catch (e) { return { url, ok: false, error: String((e as Error).message || e).slice(0, 200) }; }
}

// the property card calls this from the browser ("Read now"), so answer the browser's cross-site check
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

// who may call: "Read now" needs a signed-in user with edit rights on the track's market;
// the full daily run needs the scheduler's key (kept in core.app_secrets, readable only server-side)
async function canEdit(req: Request, marketId: string): Promise<boolean> {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return false;
  const { data: u } = await sb.auth.getUser(jwt);
  const email = u && u.user && u.user.email ? u.user.email.toLowerCase() : null;
  if (!email) return false;
  const { data: rows } = await sb.schema('core').from('market_access').select('email, market_id, role');
  return (rows || []).some((r: any) => String(r.email).toLowerCase() === email && (r.market_id === '*' || r.market_id === marketId) && (r.role === 'edit' || r.role === 'admin'));
}
async function isScheduler(req: Request): Promise<boolean> {
  const k = req.headers.get('x-cron-key') || '';
  if (!k) return false;
  const { data } = await sb.schema('core').from('app_secrets').select('name, value').in('name', ['web_scrape_cron_key', 'browser_reader_key']);
  return (data || []).some((d: any) => d.value === k);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let body: any = {}; try { body = await req.json(); } catch (_) { /* scheduled call has no body */ }
  const results: any[] = [];
  if (body.track_id) {
    // one track on demand (from the property card); at most once every 10 minutes
    const { data: t } = await M.from('web_tracks').select('*').eq('id', body.track_id).maybeSingle();
    if (!t) return J({ error: 'unknown track' }, 404);
    if (!(await canEdit(req, t.market_id))) return J({ error: 'You need edit access to this market to read the website' }, 403);
    // Dec 3: sites that need a real browser go straight to the browser reader's queue (GitHub Actions checks it every 10 minutes)
    const queue = async () => { await M.from('web_tracks').update({ browser_requested_at: new Date().toISOString() }).eq('id', t.id); return J({ results, queued: true }); };
    if (t.platform === 'browser') return queue();
    if (t.last_run_at && Date.now() - Date.parse(t.last_run_at) < 10 * 60e3) {
      if (t.last_error && !t.browser_requested_at) return queue();
      return J({ skipped: 'ran in the last 10 minutes', queued: !!t.browser_requested_at });
    }
    const res = await runTrack(t); results.push(res);
    if (!res || !res.ok) return queue();
    return J({ results });
  }
  // Dec 3: sites that block automated visits can be pasted in by hand (select all on the floor plans page, copy, paste).
  // The text is read the same way as the browser reader's cards; editors only.
  if (body.paste_ingest) {
    const b = body.paste_ingest, now = new Date().toISOString();
    const { data: t } = await M.from('web_tracks').select('*').eq('id', b.track_id).maybeSingle();
    if (!t) return J({ error: 'unknown track' }, 404);
    if (!(await canEdit(req, t.market_id))) return J({ error: 'You need edit access to this market' }, 403);
    const text = String(b.text || '').slice(0, 400000), cards: string[] = Array.isArray(b.cards) ? b.cards.map(String).slice(0, 400) : [];
    let units = readCards(cards), how = 'paste:cards';
    if (!units.length) { units = readRendered(text.replace(/\n/g, ' | ')); how = 'paste:text'; }
    if (!units.length) return J({ ok: false, error: 'Couldn’t find floor plans or units with prices in what was pasted' });
    const sp = readSpecial(text);
    const snap = { track_id: t.id, property_id: t.property_id, market_id: t.market_id, ok: true, units, specials: sp.text, weeks_free: sp.weeks, summary: summarize(units) };
    const { error } = await M.from('web_snapshots').insert(snap); if (error) throw error;
    await M.from('web_tracks').update({ last_run_at: now, last_ok_at: now, last_error: null, browser_requested_at: null }).eq('id', t.id);
    return J({ ok: true, units: units.length, how });
  }
  if (!(await isScheduler(req))) return J({ error: 'not allowed' }, 403);
  if (Array.isArray(body.test_urls)) {   // measure: read these sites, save nothing
    const urls: string[] = body.test_urls.slice(0, 12), out: any[] = new Array(urls.length);
    let i = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (i < urls.length) { const k = i++; out[k] = await testUrl(urls[k]); } }));
    return J({ results: out });
  }
  // browser reader (GitHub Actions): which sites need a real browser, and saving what it saw
  if (body.browser_list) {
    const { data: ts } = await M.from('web_tracks').select('id, url, frequency, last_ok_at, last_error, last_run_at, platform, enabled, browser_requested_at').eq('enabled', true);
    if (body.queue) return J({ tracks: (ts || []).filter((t: any) => t.browser_requested_at).map((t: any) => ({ id: t.id, url: t.url })) });
    const want = (ts || []).filter((t: any) => t.platform === 'browser' || (t.last_error && !/^Stopped:/.test(t.last_error)) || (!t.last_ok_at && t.last_run_at))
      .filter((t: any) => t.frequency !== 'once' || !t.last_ok_at);
    return J({ tracks: want.map((t: any) => ({ id: t.id, url: t.url })) });
  }
  if (body.browser_ingest) {
    const b = body.browser_ingest, now = new Date().toISOString();
    const { data: t } = await M.from('web_tracks').select('*').eq('id', b.track_id).maybeSingle();
    if (!t) return J({ error: 'unknown track' }, 404);
    const html = String(b.html || ''), extras: string[] = Array.isArray(b.extras) ? b.extras.map(String) : [];
    let units: Unit[] = [], how = 'browser';
    for (const p of [platformOf(t.url, html) || 'generic', 'generic']) { units = await readBy(p, html).catch(() => []); if (units.length) { how = 'browser:' + p; break; } }
    if (!units.length) for (const x of extras) { const u = readGeneric(x); const v = u.length ? u : readRendered(x); if (v.length > units.length) { units = v; how = 'browser:feed'; } }
    if (!units.length && Array.isArray(b.cards)) { units = readCards(b.cards.map(String)); if (units.length) how = units[0].level === 'plan' ? 'browser:floor-plans' : 'browser:cards'; }
    let snap: any = { track_id: t.id, property_id: t.property_id, market_id: t.market_id, ok: units.length > 0 };
    if (units.length) {
      let sp = readSpecial(html); for (const x of extras) { if (sp.text) break; sp = readSpecial(x); }
      snap = { ...snap, units, specials: sp.text, weeks_free: sp.weeks, summary: summarize(units) };
      await M.from('web_tracks').update({ platform: 'browser', last_run_at: now, last_ok_at: now, last_error: null, browser_requested_at: null }).eq('id', t.id);
    } else {
      snap.error = b.error ? String(b.error).slice(0, 300) : 'The browser opened the page but found no unit prices';
      await M.from('web_tracks').update({ last_run_at: now, last_error: snap.error, browser_requested_at: null }).eq('id', t.id);
    }
    const { error } = await M.from('web_snapshots').insert(snap); if (error) throw error;
    return J({ id: t.id, ok: snap.ok, units: units.length, how, error: snap.error || null });
  }
  if (Array.isArray(body.track_ids)) {   // maintenance: read specific tracks now (scheduler key only)
    const { data: ts } = await M.from('web_tracks').select('*').in('id', body.track_ids.slice(0, 10));
    for (const t of ts || []) { try { results.push(await runTrack(t)); } catch (e) { results.push({ id: t.id, error: String(e) }); } }
    return J({ results });
  }
  const { data: tracks } = await M.from('web_tracks').select('*').eq('enabled', true);
  const today = new Date().toISOString().slice(0, 10);
  for (const t of tracks || []) {
    const gapH = t.last_run_at ? (Date.now() - Date.parse(t.last_run_at)) / 36e5 : 1e9;
    if (t.frequency === 'once') continue;   // read-once tracks only run on "Read now"
    if (t.platform === 'browser') continue;   // read by the browser reader (GitHub Actions) instead
    if (gapH < (t.frequency === 'weekly' ? 6.5 * 24 : 12)) continue;   // daily: anything not read in the last 12 hours
    if (t.until && today > t.until) { await M.from('web_tracks').update({ enabled: false, last_error: 'Stopped: reached its end date' }).eq('id', t.id); continue; }
    const occ = t.stop_at_occ != null ? await occupancyOf(t.property_id) : null;
    if (occ != null && occ >= +t.stop_at_occ) { await M.from('web_tracks').update({ enabled: false, last_error: `Stopped: ${occ.toFixed(0)}% occupied` }).eq('id', t.id); continue; }
    try { results.push(await runTrack(t)); } catch (e) { results.push({ id: t.id, error: String(e) }); }
    await new Promise((r) => setTimeout(r, 1500));   // gentle: one site at a time
  }
  return J({ results });
});
