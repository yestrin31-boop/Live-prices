// Load simulation of the real server code, locally (nothing sent anywhere, no spending): N visitors at once, each making the
// requests a measured real visit makes. Counts database reads/writes per request (the free plan limits those too), errors and time.
import { DatabaseSync } from 'node:sqlite';
let reads = 0, writes = 0;
const mk = () => { const sq = new DatabaseSync(':memory:'); return { sq, prepare(sql) { const o = { a: [], bind(...a) { this.a = a; return this },
  async run() { const r = sq.prepare(sql).run(...this.a); if (/^\s*(INSERT|UPDATE|DELETE|REPLACE)/i.test(sql)) writes += Math.max(1, r.changes || 0); return {} },
  async first() { const st = sq.prepare(sql); const x = (/RETURNING/i.test(sql) ? st.all(...this.a)[0] : st.get(...this.a)) ?? null; reads++; if (/RETURNING/i.test(sql)) writes++; return x },
  async all() { const r = sq.prepare(sql).all(...this.a); reads += r.length || 1; return { results: r } } }; return o }, async batch(l) { for (const x of l) await x.run() } }; };
const CACHE = new Map(); globalThis.caches = { default: { async match(k) { const v = CACHE.get(k.url || k); return v ? new Response(v) : undefined }, async put(k, r) { CACHE.set(k.url || k, await r.text()) }, async delete(k) { CACHE.delete(k.url || k) } } };
let outside = 0;
globalThis.fetch = async (url) => { outside++; url = String(url);
  if (url.includes('boi.org.il')) return new Response('{"exchangeRates":[]}');
  return new Response('{}', { status: 404 }); };
const w = (await import(process.env.W)).default;
const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20), ASSETS: { fetch: async () => new Response('<html>app</html>', { headers: { 'content-type': 'text/html' } }) } };
const O = 'https://live-prices.chipiapp1.workers.dev';
const call = async (method, path, body, ip) => { const t0 = performance.now(); const r = await w.fetch(new Request(O + path, { method, headers: { Origin: O, 'content-type': 'application/json', 'CF-Connecting-IP': ip }, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} }); await r.text(); return [r.status, performance.now() - t0]; };
// a visit as measured in the browser after this round: page, icon, partners, one AI try, two live tries; plus deals and fx from the tools screen
const visit = async (i) => { const ip = '10.' + (i >> 16 & 255) + '.' + (i >> 8 & 255) + '.' + (i & 255), dev = 'dev' + String(i).padStart(10, '0'); const out = [];
  out.push(await call('GET', '/', null, ip)); out.push(await call('GET', '/partners', null, ip));
  out.push(await call('POST', '/identify', { prompt: 'x', device: dev }, ip)); out.push(await call('POST', '/live', { q: 'אייפון 16', quick: true, device: dev }, ip)); out.push(await call('POST', '/live', { q: 'אייפון 16', device: dev }, ip));
  out.push(await call('POST', '/deals', {}, ip)); out.push(await call('POST', '/fx', {}, ip)); return out; };
for (const N of (process.env.NS || '100,1000,5000').split(',').map(Number)) {
  reads = writes = outside = 0; const t0 = performance.now(); const mem0 = process.memoryUsage().heapUsed;
  const res = (await Promise.all(Array.from({ length: N }, (_, i) => visit(i + N * 7)))).flat();
  const secs = (performance.now() - t0) / 1000; const st = {}; res.forEach(([s]) => st[s] = (st[s] || 0) + 1); const lat = res.map(x => x[1]).sort((a, b) => a - b);
  console.log(`${N} visitors at once: ${res.length} requests in ${secs.toFixed(1)}s · statuses ${JSON.stringify(st)} · per request: db reads ${(reads / res.length).toFixed(2)}, db writes ${(writes / res.length).toFixed(2)}, outside calls ${(outside / res.length).toFixed(3)} · p50 ${lat[lat.length >> 1].toFixed(1)}ms p99 ${lat[Math.floor(lat.length * .99)].toFixed(1)}ms (one machine, one thread) · heap +${((process.memoryUsage().heapUsed - mem0) / 1e6).toFixed(0)}MB`);
}
