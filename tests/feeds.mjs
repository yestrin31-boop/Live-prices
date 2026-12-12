import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, createHmac } from 'node:crypto';
const mk = () => { const sq = new DatabaseSync(':memory:');
  const DB = { sq, prepare(sql){ const o={a:[],bind(...a){this.a=a;return this},
    async run(){ sq.prepare(sql).run(...this.a); return {} },
    async first(){ const st=sq.prepare(sql); return (/RETURNING/i.test(sql)? st.all(...this.a)[0] : st.get(...this.a)) ?? null },
    async all(){ return { results: sq.prepare(sql).all(...this.a) } } }; return o },
    async batch(l){ for(const x of l) await x.run() } }; return DB; };
const CACHE=new Map();globalThis.caches={default:{async match(k){const v=CACHE.get(k.url);return v?new Response(v):undefined},async put(k,r){CACHE.set(k.url,await r.text())}}};
let AI = { calls: 0, mode: 'ok', ws: 4, inTok: 30000, outTok: 1500, delay: 20 }, TG = [], PAGES = 0, pageName = 'Test product 128GB', G = { ack: 0, state: 'SUBSCRIPTION_STATE_ACTIVE', product: 'chipi_basic_m' };
globalThis.fetch = async (url, init) => {
  url = String(url);
  if (url.startsWith('https://api.admitad.com/')) { globalThis.ADM_CALLS = (globalThis.ADM_CALLS || []).concat(url);
    if (url.endsWith('/token/')) return new Response(JSON.stringify({ access_token: 'tok', scope: 'advcampaigns websites advcampaigns_for_website', expires_in: 604800 }));
    if (url.includes('/websites/v2/')) return new Response(JSON.stringify({ results: [{ id: 77, name: 'Chipi', kind: 'website', status: 'active' }] }));
    const one = (id, extra) => Object.assign({ id, name: 'Shop ' + id, site_url: 'https://shop' + id + '.co.il/', regions: [{ region: id === 1 ? 'IL' : 'RU' }], categories: [{ name: 'Electronics' }], actions: [{ name: 'Sale', payment_size: '5%' }], currency: 'USD', ecpc: '0.1', cr: '1.2', allow_deeplink: true }, extra || {});
    if (url.includes('/advcampaigns/website/77/')) return new Response(JSON.stringify({ results: [one(1, { connection_status: 'active', gotolink: 'https://ad.admitad.com/g/abc/', feeds_info: [Object.assign({ name: 'f' }, globalThis.ADM_FEED ? { xml_link: 'https://feeds.example/f.xml?code=SECRET', admitad_last_update: '2026-12-11T06:00:00' } : {})] })], _meta: { count: 1 } }));
    return new Response(JSON.stringify({ results: [one(1), one(2)], _meta: { count: 2 } })); }
  if (url.startsWith('https://api.brightdata.com/')) { globalThis.BD_CALLS = (globalThis.BD_CALLS || 0) + 1; globalThis.BD_BODY = JSON.parse(init.body);
    return new Response(JSON.stringify({ shopping: [ { title: 'Logitech MX Master 3S', shop: 'KSP', link: 'https://ksp.co.il/item/1', price: '‏395.00 ‏₪' }, { title: 'Logitech MX Master 3S', shop: 'desertcart.ae', link: 'https://desertcart.ae/x', price: '‏300 ‏₪' } ] })); }
  if (url.startsWith('https://serpapi.com/')) { globalThis.SERPAPI_CALLS = (globalThis.SERPAPI_CALLS || 0) + 1;
    return new Response(JSON.stringify({ shopping_results: [ { title: 'Logitech MX Master 3S', source: 'KSP', product_link: 'https://www.google.com/shopping/product/1', price: '₪395.00' }, { title: 'עכבר Logitech MX Master 3S', source: 'Bug', product_link: 'https://www.google.com/shopping/product/2', price: '₪405.00' } ] })); }
  if (url.startsWith('https://google.serper.dev/')) { globalThis.SERPER_CALLS = (globalThis.SERPER_CALLS || 0) + 1; if (globalThis.SERPER_STATUS) return new Response('{"message":"Not enough credits"}', { status: globalThis.SERPER_STATUS });
    return new Response(JSON.stringify({ shopping: [
      { title: 'Logitech MX Master 3S Performance Wireless Mouse', source: 'KSP', link: 'https://ksp.co.il/web/item/1', price: '₪399.00' },
      { title: 'עכבר Logitech MX Master 3S שחור', source: 'IVORY - אייבורי', link: 'https://www.ivory.co.il/item/2', price: '₪419.00' },
      { title: 'Logitech MX Master 3S', source: 'eBay', link: 'https://www.ebay.com/itm/3', price: '₪310.00' },
      { title: 'נרתיק לעכבר Logitech MX Master 3S', source: 'Bug', link: 'https://www.bug.co.il/4', price: '₪49.00' },
      { title: 'Logitech MX Master 3', source: 'Old Shop', link: 'https://oldshop.co.il/5', price: '₪250.00' } ] })); }
  if (url.includes('/v1/organizations/cost_report')) return new Response(JSON.stringify({ data: [{ results: [{ amount: String(globalThis.BILL_CENTS || 0), currency: 'USD' }] }], has_more: false }));
  if (url.startsWith('https://api.anthropic.com')) {
    AI.calls++; await new Promise(r => setTimeout(r, AI.delay));
    if (AI.mode === 'throw') throw new Error('timeout');
    if (AI.mode === '529') return new Response('{"type":"error","error":{"type":"overloaded_error"}}', { status: 529 });
    if (AI.mode === '500') return new Response('{"type":"error","error":{"type":"api_error"}}', { status: 500 });
    const body = JSON.parse(init.body);
    const text = body.tools ? JSON.stringify({ offers: Array.from({ length: AI.offers || 1 }, (_, k) => ({ store: 'Shop' + k, url: 'https://shop' + k + (AI.blocked ? 'blk' : '') + '.co.il/p/' + AI.calls, price: 100, match: 'exact' })) }) : 'hello';
    const big = AI.mode === 'big';
    return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn',
      usage: { input_tokens: body.tools ? (big ? 190000 : AI.inTok) : 2000, output_tokens: body.tools ? AI.outTok : 300, server_tool_use: { web_search_requests: body.tools ? Math.min(AI.ws, body.tools[0].max_uses) : 0 } } }), { status: 200 });
  }
  if (url.startsWith('https://data.gov.il/api/3/action/datastore_search')) { globalThis.CAR_GETS = (globalThis.CAR_GETS || 0) + 1;
    const plate = JSON.parse(new URL(url).searchParams.get('filters')).mispar_rechev;
    return new Response(JSON.stringify({ success: true, result: { records: plate === 1234567 ? [{ mispar_rechev: 1234567, tozeret_nm: 'טויוטה יפן', kinuy_mishari: 'COROLLA', shnat_yitzur: 2019, sug_delek_nm: 'בנזין', zmig_kidmi: '205/55R16', zmig_ahori: '205/55R16', mivchan_acharon_dt: '2026-03-01T00:00:00', tokef_dt: '2027-03-01T00:00:00', baalut: 'פרטי' }] : [] } })); }
  if (url.startsWith('https://feeds.example/')) { globalThis.FEED_GETS = (globalThis.FEED_GETS || 0) + 1;
    const offers = Array.from({ length: 25 }, (_, k) => '<offer id="' + k + '" available="' + (k % 5 ? 'true' : 'false') + '"><url>https://ad.admitad.com/g/abc/?ulp=' + encodeURIComponent('https://shop1.co.il/p/' + k) + '</url><price>' + (100 + k) + '</price><currencyId>ILS</currencyId><name>Item ' + k + '</name>' + (k % 2 ? '<barcode>72900000000' + (10 + k) + '</barcode>' : '') + '</offer>').join('');
    return new Response('<?xml version="1.0"?><yml_catalog><shop><offers>' + offers + '</offers></shop></yml_catalog>'); }
  if (url.startsWith('https://api.telegram.org')) { TG.push(JSON.parse(init.body).text); return new Response('{"ok":true}'); }
  if (url.startsWith('https://oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'gtok', expires_in: 3600 }));
  if (url.includes('androidpublisher')) {
    if (url.includes(':acknowledge')) { G.ack++; return new Response('{}'); }
    if (url.includes('FAKE')) return new Response('{"error":{}}', { status: 404 });
    return new Response(JSON.stringify({ subscriptionState: G.state, acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', lineItems: [{ productId: G.product, expiryTime: new Date(Date.now() + 30 * 86400000).toISOString() }] }));
  }
  if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
  if (url.endsWith('/chipi-verify.txt')) return globalThis.VERIFY ? new Response(globalThis.VERIFY) : new Response('', { status: 404 });
  if (url.includes('/wp-json/wc/store/v1/products')) { if (!globalThis.WOO) return new Response('<html>no</html>', { headers: { 'content-type': 'text/html' } });
    return new Response(JSON.stringify([{ name: 'Woo Lamp 40W', permalink: url.split('/wp-json')[0] + '/p/lamp', is_in_stock: true, is_purchasable: true, prices: { price: String(Math.round(5000 + Math.random() * 3000)), currency_code: 'ILS', currency_minor_unit: 2 } }]), { headers: { 'content-type': 'application/json' } }); }
  if (url.includes('blk.co.il')) return new Response('Forbidden', { status: 403 });
  PAGES++;
  return new Response(`<html><head><title>T</title><script type="application/ld+json">{"@type":"Product","name":"${pageName}","offers":{"price":"100","priceCurrency":"ILS","availability":"https://schema.org/InStock"}}</script></head><body>₪100 יבואן רשמי אחריות 2 שנים</body></html>`, { status: 200, headers: { 'content-type': 'text/html' } });
};
globalThis.CHIPI_SOURCES_ON = true; globalThis.CHIPI_MONEY_OPEN = true;   // tests exercise the switched-off sources too; one test below checks the default
const WMOD = await import(process.env.WORKER_MJS || '/tmp/wt3/w.mjs'); const w = WMOD.default;
const O = 'https://yestrin31-boop.github.io';
const mkCall = (env) => async (path, body, ip = '1.1.1.1', headers = {}) => {
  const r = await w.fetch(new Request('https://x' + path, { method: 'POST', headers: { Origin: O, 'content-type': 'application/json', 'CF-Connecting-IP': ip, ...headers }, body: JSON.stringify(body) }), env, { waitUntil() {} });
  let j = null; try { j = await r.json(); } catch {} return [r.status, j];
};
const n = (DB, k, who) => { try { return (DB.sq.prepare('SELECT n FROM usage WHERE day=? AND who=?').get(k, who) || { n: 0 }).n; } catch { return 0; } };
const day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7);
const dev = (i) => ('dev' + String(i).padStart(10, '0'));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const reset = () => { AI.mode = 'ok'; AI.calls = 0; CACHE.clear(); if (WMOD.__test && WMOD.__test.resetFlags) WMOD.__test.resetFlags(); };
const sub = (DB, device, plan = 'basic', yearly = 0) => { DB.sq.exec('CREATE TABLE IF NOT EXISTS subs (tok TEXT PRIMARY KEY, device TEXT NOT NULL, plan TEXT NOT NULL, yearly INTEGER NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL, test INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL, moves INTEGER NOT NULL DEFAULT 0, raw TEXT)'); DB.sq.prepare('INSERT INTO subs VALUES (?,?,?,?,?,?,0,?,0,NULL)').run('t' + device, device, plan, yearly, Date.now() + 86400000 * 20, 'ACTIVE', Date.now()); };


// Round 18: the big-catalogue pipeline end to end: tools/feeds.py (Python, as on GitHub Actions) talks to the real worker
// code (mock database) over HTTP. N products (env FEED_N, default 10,000). Run:
//   cp worker/worker.js /tmp/w.mjs && WORKER_MJS=/tmp/w.mjs FEED_N=10000 node tests/feeds.mjs
import http from 'node:http'; import { execFileSync } from 'node:child_process';
const N = +(process.env.FEED_N || 10000);
const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20), FEED_KEY: 'f'.repeat(30) }; const call = mkCall(env);
await call('/admin', { action: 'flag', feature: 'portal', off: false }, '52.0.0.1', { 'x-admin-key': 'k'.repeat(20) });
const j = await call('/store', { action: 'join', site: 'https://www.bigfeed.co.il', name: 'Big', email: 'o@bigfeed.co.il' }, '52.1.0.1'); globalThis.VERIFY = j[1].token; await call('/store', { action: 'verify', id: j[1].id, key: j[1].key }, '52.1.0.1');
let FEED = '';
const mkFeed = (n, from = 0, price = 100) => '<?xml version="1.0"?><rss xmlns:g="http://base.google.com/ns/1.0"><channel>' + Array.from({ length: n }, (_, i) => `<item><g:id>P${from + i}</g:id><title>מקדחה רוטטת דגם ${from + i}</title><g:price>${price + (i % 50)} ILS</g:price><link>https://www.bigfeed.co.il/p/${from + i}</link><g:brand>Bosch</g:brand></item>`).join('') + '</channel></rss>';
const srv = http.createServer(async (rq, rs) => {
  if (rq.url === '/feed.xml') { rs.writeHead(200, { 'content-type': 'application/xml' }); return rs.end(FEED); }
  let body = ''; for await (const c of rq) body += c;
  const res = await WMOD.default.fetch(new Request('https://x' + rq.url, { method: rq.method, headers: { Origin: O, 'content-type': 'application/json', 'CF-Connecting-IP': '52.9.9.9', 'x-admin-key': rq.headers['x-admin-key'] || '' }, body }), env, { waitUntil() {} });
  rs.writeHead(res.status, { 'content-type': 'application/json' }); rs.end(await res.text());
}).listen(0);
const port = srv.address().port;
DB.sq.prepare("UPDATE stores SET status = 'live', kind = 'feed', feed = ? WHERE id = ?").run('http://127.0.0.1:' + port + '/feed.xml', j[1].id);
const root = new URL('..', import.meta.url).pathname;
const runPy = () => new Promise((res, rej) => { import('node:child_process').then(cp => cp.execFile('python3', [root + 'tools/feeds.py'], { env: Object.assign({}, process.env, { WORKER_URL: 'http://127.0.0.1:' + port, FEED_KEY: 'f'.repeat(30) }), maxBuffer: 1 << 26 }, (e, out, err) => e ? rej(err || e) : res(out))); });
const count = () => DB.sq.prepare('SELECT COUNT(*) n FROM store_items WHERE sid = ?').get(j[1].id).n;
const fts = () => DB.sq.prepare('SELECT COUNT(*) n FROM store_fts2 WHERE sid = ?').get(j[1].id).n;
const writes = () => (DB.sq.prepare("SELECT n FROM usage WHERE who = 'feedw'").get() || { n: 0 }).n;
const days = []; let t0 = Date.now();
// day after day (the write budget resets each day) until the whole feed is in
FEED = mkFeed(N);
for (let dday = 1; dday <= 8; dday++) {
  const out = await runPy(); days.push({ day: dday, items: count(), writes: writes(), last: out.trim().split('\n').slice(-1)[0].slice(0, 90) });
  DB.sq.prepare("DELETE FROM usage WHERE who = 'feedw'").run();   // a new day
  if (count() >= N && /done/.test(out)) break;
}
const firstMs = Date.now() - t0;
// next day: the feed changed: 10% fewer products, 5% new prices -> only changes are written, the missing are removed
FEED = mkFeed(Math.floor(N * 0.9), 0, 100);
FEED = FEED.replace(/<g:price>1(\d\d) ILS<\/g:price>(<link>https:\/\/www\.bigfeed\.co\.il\/p\/\d*05<\/link>)/g, '<g:price>2$1 ILS</g:price>$2');
const out2 = await runPy();
const after = { items: count(), fts: fts(), writes: writes(), out: out2.trim().split('\n').slice(-1)[0].slice(0, 120) };
const okAll = days[days.length - 1].items === N && after.items === Math.floor(N * 0.9) && after.fts === after.items && days.every(d => d.writes <= 40000 + 200);
console.log(JSON.stringify({ N, days, firstImportMs: firstMs, nextDay: after }, null, 0));
console.log((okAll ? 'PASS' : 'FAIL') + ' feeds: ' + N + ' products in ' + days.length + ' day(s) within the daily write share; next day only changes written, missing products removed, search index in step');
srv.close(); process.exit(okAll ? 0 : 1);
