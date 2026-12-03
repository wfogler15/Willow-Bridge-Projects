// Browser reader: opens the tracked websites the plain reader can't (units load after the page opens) in a real
// browser, the way a person would, and sends what it sees to the web-scrape function, which reads it with the same
// code-based readers (no AI). Runs on GitHub Actions (.github/workflows/web-read.yml); needs the WB_READER_KEY and WB_ANON_KEY secrets.
import pw from 'playwright';
const { chromium } = pw;

const FN = 'https://wmydniiakotcliraajaa.supabase.co/functions/v1/web-scrape';
const PUB = 'sb_publishable_FWrjAmI9VJZpXWJ5Q7AmFg_2zluUmIL';   // the dashboard's public key (already in the site's code)
const KEY = process.env.WB_READER_KEY, ANON = process.env.WB_ANON_KEY;   // both GitHub secrets
if (!KEY || !ANON) { console.error('Missing the WB_READER_KEY or WB_ANON_KEY secret'); process.exit(1); }

const call = async (body) => {
  const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: PUB, Authorization: 'Bearer ' + ANON, 'x-cron-key': KEY }, body: JSON.stringify(body) });
  const t = await r.text();
  try { return JSON.parse(t); } catch (_) { return { error: `HTTP ${r.status}: ${t.slice(0, 200)}` }; }
};

const only = (process.env.WB_ONLY || '').trim();   // optional: one track id, from a manual run
const list = await call({ browser_list: true });
if (list.error) { console.error('Could not get the list:', list.error); process.exit(1); }
const tracks = (list.tracks || []).filter((t) => !only || t.id === only);
console.log(`${tracks.length} site(s) to read`);

const NOISE = /google|doubleclick|facebook|clarity\.ms|audioeye|hotjar|hubspot|sierra\.chat|termly|cdn-website|analytics|gstatic|fonts\./i;
const browser = await chromium.launch();
const ctx = await browser.newContext({
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  viewport: { width: 1440, height: 900 }, locale: 'en-US', timezoneId: 'America/Denver',
});

let ok = 0;
for (const t of tracks) {
  const page = await ctx.newPage();
  const extras = []; let extraBytes = 0;
  // keep the data the page fetched for itself (unit lists usually arrive this way)
  page.on('response', async (r) => {
    try {
      const u = r.url(), ct = r.headers()['content-type'] || '';
      if (NOISE.test(u) || r.request().resourceType() === 'document' || !/json|html|text\/plain/i.test(ct)) return;
      const b = await r.text();
      if (b.length < 200 || b.length > 1.5e6 || !/\$|rent|price|unit/i.test(b) || extraBytes > 3e6) return;
      extras.push(b); extraBytes += b.length;
    } catch (_) { /* response gone */ }
  });
  let res;
  try {
    // one retry: some sites drop the first connection
    await page.goto(t.url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(async () => { await page.waitForTimeout(4000); await page.goto(t.url, { waitUntil: 'domcontentloaded', timeout: 45000 }); });
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
    // a home page: go to the floor plans / availability page when no prices show
    const hasPrices = async () => /\$\s?\d,\d{3}/.test(await page.innerText('body').catch(() => ''));
    if (!(await hasPrices())) {
      const link = await page.$('a[href*="floor" i], a[href*="availab" i]');
      if (link) {
        const href = await link.getAttribute('href');
        if (href) { await page.goto(new URL(href, page.url()).toString(), { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {}); await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {}); }
      }
    }
    // scroll so lazy-loaded unit lists appear, then let them settle
    await page.evaluate(async () => { for (let y = 0, n = 0; y < document.body.scrollHeight && n < 25; y += 700, n++) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 200)); } }).catch(() => {});
    await page.waitForTimeout(2500);
    const html = await page.evaluate(() => {
      const c = document.documentElement.cloneNode(true);
      c.querySelectorAll('script:not([type*="json"]):not(#__NEXT_DATA__), style, svg, noscript, link, meta, iframe').forEach((e) => e.remove());
      return c.outerHTML;
    });
    // listing cards: the smallest blocks on screen that hold one price plus a size or bedroom count
    // (unit cards, or floor plan cards with a "starting at" price when the site doesn't list units)
    const cards = await page.evaluate(() => {
      const PRICE = /\$\s?\d{1,2},?\d{3}/g, SIZE = /\d{3,4}\s*(?:-\s*\d{3,4}\s*)?sq\.?\s*ft|\bsf\b/i, BED = /studio|\bbed|bedroom/i;
      const els = [...document.querySelectorAll('body *')].filter((e) => {
        if (!e.offsetParent && e.tagName !== 'BODY') return false;
        const t = e.innerText || ''; if (t.length > 900) return false;
        const n = (t.match(PRICE) || []).length; return n >= 1 && n <= 2 && (SIZE.test(t) || BED.test(t));
      });
      const keep = els.filter((e) => !els.some((o) => o !== e && e.contains(o)));   // smallest blocks only
      return [...new Set(keep.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))].slice(0, 400);
    }).catch(() => []);
    res = await call({ browser_ingest: { track_id: t.id, html: html.slice(0, 2.5e6), extras, cards } });
    if (!res.ok || process.env.WB_DEBUG) {   // show what the page had, to tune the readers
      const body = await page.innerText('body').catch(() => '');
      const hits = [...body.matchAll(/\$\s?\d,\d{3}/g)].slice(0, 4).map((m) => body.slice(Math.max(0, m.index - 140), m.index + 60).replace(/\s+/g, ' '));
      console.log(`   page ${page.url().slice(0, 90)} | text ${body.length} chars | $ prices ${(body.match(/\$\s?\d,\d{3}/g) || []).length} | feeds ${extras.length} (${extras.map((x) => x.length).join(',')}) | cards ${cards.length}`);
      cards.slice(0, 3).forEach((c) => console.log('   card: ' + c.slice(0, 200)));
      hits.forEach((h) => console.log('   …' + h));
    }
  } catch (e) {
    res = await call({ browser_ingest: { track_id: t.id, html: '', extras: [], error: 'The browser couldn’t open the page: ' + String(e.message || e).slice(0, 150) } });
  }
  if (res && res.ok) ok++;
  console.log(`${res && res.ok ? 'OK ' : 'NO '} ${t.url} ${res && res.ok ? `${res.units} units (${res.how})` : (res && res.error) || ''}`);
  await page.close();
  await new Promise((r) => setTimeout(r, 3000));   // gentle: one site at a time
}
await browser.close();
console.log(`Done: ${ok} of ${tracks.length} read`);
