// web-probe: maintenance tool for designing website readers. Fetches pages and returns text around a pattern. No writes.
// Needs the scheduler key (x-cron-key). Body: { jobs: [{ url, find?, w?, before?, n?, head?, headers? }] }
import { createClient } from 'jsr:@supabase/supabase-js@2';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
async function get(url: string, hdr: Record<string, string> = {}) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 20000);
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/json,*/*', ...hdr }, redirect: 'follow', signal: ac.signal }); return { status: r.status, final: r.url, ct: r.headers.get('content-type'), text: await r.text() }; }
  catch (e) { return { status: 0, final: url, ct: null, text: '', err: String(e) }; } finally { clearTimeout(t); }
}
Deno.serve(async (req) => {
  const { data } = await sb.schema('core').from('app_secrets').select('value').eq('name', 'web_scrape_cron_key').single();
  if (!data || req.headers.get('x-cron-key') !== data.value) return new Response('no', { status: 403 });
  const { jobs = [] } = await req.json().catch(() => ({}));
  const out: any[] = [];
  for (const j of jobs.slice(0, 8)) {
    let r: any;
    if (j.method === 'POST') { const ac = new AbortController(); setTimeout(() => ac.abort(), 20000); try { const rr = await fetch(j.url, { method: 'POST', headers: { 'User-Agent': UA, ...(j.headers || {}) }, body: j.body || '', signal: ac.signal }); r = { status: rr.status, final: rr.url, ct: rr.headers.get('content-type'), text: await rr.text() }; } catch (e) { r = { status: 0, text: '', err: String(e) }; } }
    else r = await get(j.url, j.headers || {});
    // b64: also search inside base64 blobs embedded in the page (site builders ship widget code that way)
    if (j.b64) { const parts: string[] = []; for (const m of r.text.matchAll(/"js\\?":\\?"([A-Za-z0-9+/=]{40,})/g)) { try { parts.push(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))); } catch (_) { /* skip */ } } r.text = parts.join('\n/*----*/\n'); }
    const re = j.find ? new RegExp(j.find, 'g') : null, w = j.w || 300;
    const hits = re ? [...r.text.matchAll(re)].slice(0, j.n || 4).map((m: any) => r.text.slice(Math.max(0, m.index - (j.before ?? 100)), m.index + w)) : [];
    out.push({ url: j.url, status: r.status, final: r.final, ct: r.ct, err: r.err, len: r.text.length, head: j.head ? r.text.slice(0, j.head) : undefined, count: re ? [...r.text.matchAll(re)].length : undefined, hits });
  }
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
});
