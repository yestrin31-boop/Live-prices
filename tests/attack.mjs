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


// ===== Round 17: extended attack tests on the real worker code (only this test environment; no outside site is touched) =====
// Run: cp worker/worker.js /tmp/w.mjs && WORKER_MJS=/tmp/w.mjs node tests/attack.mjs
const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20) }; const call = mkCall(env);
await call('/admin', { action: 'flag', feature: 'portal', off: false }, '50.0.0.1', { 'x-admin-key': 'k'.repeat(20) });
const join = async (host, ip) => { const j = await call('/store', { action: 'join', site: 'https://www.' + host, name: host, email: 'o@' + host }, ip); globalThis.VERIFY = j[1].token; await call('/store', { action: 'verify', id: j[1].id, key: j[1].key }, ip); return j[1]; };
const A = await join('shopa.co.il', '50.1.0.1'), Bs = await join('shopb.co.il', '50.2.0.1');
const row = (host, i, o = {}) => Object.assign({ name: 'מוצר ' + i, price: 100 + i, url: 'https://www.' + host + '/p/' + i, sku: 'S' + i }, o);

// 1. Store A's key on store B's account
const x1 = await call('/store', { action: 'upload', id: Bs.id, key: A.key, kind: 'manual', rows: [row('shopb.co.il', 1)] }, '50.1.0.1');
const x2 = await call('/store', { action: 'status', id: Bs.id, key: A.key }, '50.1.0.1');
ok('1. one store\'s key cannot upload to or read another store', x1[0] === 401 && x2[0] === 401, JSON.stringify([x1[0], x2[0]]));

// 2. Dangerous rows: links to other sites, http, javascript:, data:, a look-alike domain, a negative / zero / absurd price, script in the name
const bad = [row('shopa.co.il', 1, { url: 'javascript:alert(1)' }), row('shopa.co.il', 2, { url: 'http://www.shopa.co.il/p/2' }), row('shopa.co.il', 3, { url: 'https://shopa.co.il.evil.com/p' }),
  row('shopa.co.il', 4, { url: 'data:text/html,<script>alert(1)</script>' }), row('shopa.co.il', 5, { url: 'https://evilshopa.co.il/p' }), row('shopa.co.il', 6, { price: -5 }), row('shopa.co.il', 7, { price: 0 }),
  row('shopa.co.il', 8, { price: 9e9 }), row('shopa.co.il', 9, { name: '<img src=x onerror=alert(1)>' }), row('shopa.co.il', 10, { name: '=HYPERLINK("https://evil.com","x")' }), row('shopa.co.il', 11)];
const u2 = await call('/store', { action: 'upload', id: A.id, key: A.key, kind: 'manual', rows: bad }, '50.1.0.1');
const st = DB.sq.prepare('SELECT name, url, price FROM store_items WHERE sid = ?').all(A.id);
const urlsOk = st.every(r => /^https:\/\/(www\.)?shopa\.co\.il\//.test(r.url)), pricesOk = st.every(r => r.price > 0 && r.price < 500000);
ok('2. only https links on the store\'s own domain and sane prices are kept (javascript:, data:, http, look-alike domains, bad prices dropped)', u2[0] === 200 && urlsOk && pricesOk && st.length === 3, JSON.stringify({ kept: st.length, dropped: u2[1].report.dropped }));
// script in a name is stored as text; the app escapes it (tested in the browser in round 16, xss16). A name starting with "=" is checked on export below.
const fx = st.find(r => r.name.startsWith('=') || r.name.startsWith('+') || r.name.startsWith('-') || r.name.startsWith('@'));
ok('2b. a spreadsheet formula at the start of a product name is defused (the leading = + - @ signs are removed)', !fx, JSON.stringify(st.map(r => r.name)));

// 3. Size: a body over 5 MB, a body with no length header, 6,000 rows
const big = 'x'.repeat(5_100_000);
const b1 = await call('/store', { action: 'upload', id: A.id, key: A.key, csv: big }, '50.1.0.1');
const chunked = await WMOD.default.fetch(new Request('https://x/store', { method: 'POST', headers: { Origin: O, 'content-type': 'application/json', 'CF-Connecting-IP': '50.1.0.1' }, body: new ReadableStream({ start(c) { for (let i = 0; i < 60; i++) c.enqueue(new TextEncoder().encode('y'.repeat(100_000))); c.close(); } }), duplex: 'half' }), env, { waitUntil() {} });
const rows6k = Array.from({ length: 6000 }, (_, i) => row('shopa.co.il', 100 + i));
const b3 = await call('/store', { action: 'upload', id: A.id, key: A.key, kind: 'manual', rows: rows6k }, '50.1.0.1');
const cnt = DB.sq.prepare('SELECT COUNT(*) n FROM store_items WHERE sid = ?').get(A.id).n;
ok('3. too big: over 5 MB refused (also without a length header); a catalog is cut at 5,000 rows', b1[0] === 413 && chunked.status === 413 && cnt <= 5000, JSON.stringify([b1[0], chunked.status, b3[0], cnt]));

// 4. XML: an entity bomb ("billion laughs") and an external entity are not expanded and finish fast
const bomb = '<?xml version="1.0"?><!DOCTYPE l [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;"><!ENTITY x SYSTEM "file:///etc/passwd">]><rss><item><title>&c; &x;</title><price>10</price><link>https://www.shopa.co.il/p/x</link></item></rss>';
const t0 = Date.now(); const x4 = await call('/store', { action: 'upload', id: Bs.id, key: Bs.key, xml: bomb }, '50.2.0.1'); const ms4 = Date.now() - t0;
const nm = (DB.sq.prepare('SELECT name FROM store_items WHERE sid = ?').get(Bs.id) || {}).name || '';
ok('4. XML entity bomb and external entity: not expanded, no file read, fast', ms4 < 1000 && !/root:|aaaaaaaaaaaaaaaaaaaa/.test(nm), JSON.stringify({ status: x4[0], ms: ms4, name: nm.slice(0, 40) }));

// 5. SQL injection in search, reports and store fields: the database is untouched
const before = DB.sq.prepare("SELECT COUNT(*) n FROM sqlite_master").get().n;
for (const q of ["'; DROP TABLE stores; --", "x' OR '1'='1", 'Robert"); DELETE FROM store_items; --']) {
  await call('/live', { device: dev(1), q }, '50.3.0.1'); await call('/flag', { device: dev(2), r: 'price', q, url: 'https://a.co.il/' + q }, '50.3.0.2');
  await call('/store', { action: 'join', site: 'https://www.inj' + q.length + '.co.il', name: q, email: 'o@inj.co.il' }, '50.3.0.3'); }
const after = DB.sq.prepare("SELECT COUNT(*) n FROM sqlite_master").get().n, items = DB.sq.prepare('SELECT COUNT(*) n FROM store_items').get().n;
ok('5. SQL injection attempts change nothing (all queries use bound values)', after >= before && items > 0 && DB.sq.prepare('SELECT COUNT(*) n FROM stores').get().n >= 2, JSON.stringify({ tables: [before, after], items }));

// 6. Admin: guessing the key is blocked after 10 tries a day; a backup key cannot do anything but download the backup
const g = []; for (let i = 0; i < 12; i++) g.push((await call('/admin', {}, '50.4.0.1', { 'x-admin-key': 'guess' + i + 'x'.repeat(16) }))[0]);
const right = await call('/admin', {}, '50.4.0.1', { 'x-admin-key': 'k'.repeat(20) });
const envB = Object.assign({}, env, { BACKUP_KEY: 'b'.repeat(30) }); const callB = mkCall(envB);
const bk = await callB('/admin', { action: 'backup' }, '50.5.0.1', { 'x-admin-key': 'b'.repeat(30) });
const bkFlag = await callB('/admin', { action: 'flag', feature: 'all', off: false }, '50.5.0.2', { 'x-admin-key': 'b'.repeat(30) });
ok('6. admin: 10 wrong keys then blocked for the day (even the right key from that network); the backup key only downloads', g.slice(0, 10).every(c => c === 401) && g[10] === 429 && right[0] === 429 && bk[0] === 200 && bkFlag[0] === 401, JSON.stringify({ g, right: right[0], backup: bk[0], backupKeyFlag: bkFlag[0] }));

// 7. Backup contains no internet addresses and can be read back (restore is a separate owner step: tools/restore.py)
const bj = JSON.stringify(bk[1] || {});
ok('7. backup has the tables and no raw internet addresses', !!(bk[1] && bk[1].tables && Object.keys(bk[1].tables).length) && !/50\.\d+\.\d+\.\d+/.test(bj), Object.keys((bk[1] || {}).tables || {}).join(','));

// 8. API abuse: wrong method, foreign origin, huge JSON to a small endpoint
const m1 = await WMOD.default.fetch(new Request('https://x/assist', { method: 'PUT', headers: { Origin: O } }), env, { waitUntil() {} });
const m2 = await WMOD.default.fetch(new Request('https://x/assist', { method: 'POST', headers: { Origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' }), env, { waitUntil() {} });
const m3 = await call('/flag', { device: dev(3), r: 'price', q: 'q'.repeat(200000), url: 'https://a.co.il/x' }, '50.6.0.1');
const longQ = (DB.sq.prepare("SELECT MAX(LENGTH(q)) n FROM user_reports").get() || {}).n || 0;
ok('8. wrong method 405, a foreign site refused, a 200 KB field is cut short', m1.status === 405 && m2.status === 403 && longQ <= 300, JSON.stringify([m1.status, m2.status, m3[0], longQ]));

// 9. Restore drill: the backup goes through tools/restore.py into an empty database; every table comes back with the same rows,
//    a store can log in again with its old key, and its products are found again by search
{ const fs = await import('node:fs'), cp = await import('node:child_process'), path = await import('node:path');
  const full = await callB('/admin', { action: 'backup' }, '50.5.0.9', { 'x-admin-key': 'b'.repeat(30) });
  const tmp = '/tmp/chipi-restore-drill.json'; fs.writeFileSync(tmp, JSON.stringify(full[1]));
  const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
  const sql = cp.execFileSync('python3', [root + '/tools/restore.py', tmp], { encoding: 'utf-8', maxBuffer: 1 << 28 });
  const DB2 = mk(); DB2.sq.exec(sql);
  const want = Object.fromEntries(Object.entries(full[1].tables).map(([k, v]) => [k, v.length]));
  const got = {}; for (const k of Object.keys(want)) { const t = k === 'usage_months' ? null : k; try { got[k] = t ? DB2.sq.prepare('SELECT COUNT(*) n FROM ' + t).get().n : want[k]; } catch { got[k] = 0; } }
  const cnt2 = k => { try { return DB2.sq.prepare('SELECT COUNT(*) n FROM ' + k).get().n; } catch { return 0; } };
  const same = Object.keys(want).every(k => got[k] === want[k]);
  const env2 = { DB: DB2, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20) }; const call2 = mkCall(env2);
  const st2 = await call2('/store', { action: 'status', id: A.id, key: A.key }, '50.7.0.1');
  DB2.sq.prepare("UPDATE stores SET status = 'live' WHERE id = ?").run(A.id);
  const found = await call2('/live', { device: dev(9), q: 'מוצר 11', full: true }, '50.7.0.2');
  const hit = ((found[1] || {}).verified || []).some(x => x.how === 'store-feed');
  const pre = Object.fromEntries(Object.keys(want).filter(k => k !== 'usage_months').map(k => [k, cnt2(k)]));
  const twice = cp.execFileSync('python3', [root + '/tools/restore.py', tmp], { encoding: 'utf-8', maxBuffer: 1 << 28 }); DB2.sq.exec(twice);
    const post = Object.fromEntries(Object.keys(pre).map(k => [k, cnt2(k)])); const again = Object.keys(pre).filter(k => pre[k] !== post[k]);
  ok('9. restore drill: all tables back with the same row counts, a store logs in with its old key, its products are found, running restore twice adds nothing', same && st2[0] === 200 && hit && !again.length, JSON.stringify({ want, got, login: st2[0], found: hit, again })); }

// 10. Big catalogue in parts (round 17): 1,000 products in 7 parts of up to 150; then 900 in 6 parts removes the missing 100;
//     parts out of order or too big are refused; the parts count as one upload of the day; CPU per part measured (Node, approximate)
{ const C = await join('bigcat.co.il', '50.8.0.1');
  const mkRows = (k, n0 = 0) => Array.from({ length: k }, (_, i) => ({ name: 'מברגה נטענת ' + (n0 + i) + ' 18V', price: 200 + i, url: 'https://www.bigcat.co.il/p/' + (n0 + i), sku: 'B' + (n0 + i) }));
  const send = async (rows, batch) => { const of = Math.ceil(rows.length / 150), out = [], cpu = []; for (let n = 0; n < of; n++) { const c0 = process.cpuUsage(); out.push(await call('/store', { action: 'upload', id: C.id, key: C.key, rows: rows.slice(n * 150, n * 150 + 150), part: { batch, n, of } }, '50.8.0.1')); const c = process.cpuUsage(c0); cpu.push((c.user + c.system) / 1000); } return [out, cpu]; };
  const [r1, cpu1] = await send(mkRows(1000), 'batchone1');
  const n1 = DB.sq.prepare('SELECT COUNT(*) n FROM store_items WHERE sid = ?').get(C.id).n;
  const [r2] = await send(mkRows(900), 'batchtwo22');
  const n2 = DB.sq.prepare('SELECT COUNT(*) n FROM store_items WHERE sid = ?').get(C.id).n, last = r2[r2.length - 1][1].report;
  const fts = DB.sq.prepare("SELECT COUNT(*) n FROM store_fts2 WHERE sid = ?").get(C.id).n;
  const skip = await call('/store', { action: 'upload', id: C.id, key: C.key, rows: mkRows(10), part: { batch: 'batchthree3', n: 1, of: 3 } }, '50.8.0.1');
  const huge = await call('/store', { action: 'upload', id: C.id, key: C.key, rows: mkRows(151), part: { batch: 'batchfour44', n: 0, of: 2 } }, '50.8.0.1');
  const ups = DB.sq.prepare("SELECT n FROM usage WHERE who = ?").get('sup:' + C.id).n;
  const st = JSON.parse(DB.sq.prepare('SELECT report FROM stores WHERE id = ?').get(C.id).report);
  ok('10. a 1,000-product catalogue in 7 parts is saved whole; a later 900-product upload removes the other 100 (index kept in step); wrong order and over-size parts refused; counted as uploads, not parts',
    r1.every(x => x[0] === 200) && n1 === 1000 && n2 === 900 && last.removed === 100 && fts === 900 && st.ok === 900 && skip[0] === 400 && huge[0] === 400 && ups <= 4,
    JSON.stringify({ n1, n2, removed: last.removed, fts, skip: skip[1].why, huge: huge[1].why, uploadsCounted: ups, cpuPerPartMs: cpu1.map(x => +x.toFixed(1)) })); }

// 11. Auto-approval guard rails and the 3-day re-check (round 17). Test pages always show price 100.
{ const H = { 'x-admin-key': 'k'.repeat(20) }; await call('/admin', { action: 'portal_auto', on: true }, '50.9.0.1', H);
  await call('/admin', { action: 'flag', feature: 'portal_auto', off: false }, '50.9.0.1', H);
  DB.sq.prepare("INSERT INTO flags (k, v) VALUES ('portal_auto', '1') ON CONFLICT(k) DO UPDATE SET v = '1'").run();
  const G1 = await join('goodprice.co.il', '50.9.1.1'), G2 = await join('riskygoods.co.il', '50.9.2.1');
  const rows = (host, extra = []) => Array.from({ length: 6 }, (_, i) => ({ name: 'מוצר בדיקה ' + i, price: 100, url: 'https://www.' + host + '/p/' + i, sku: 'G' + i })).concat(extra);
  await call('/store', { action: 'upload', id: G1.id, key: G1.key, kind: 'manual', rows: rows('goodprice.co.il') }, '50.9.1.1');
  await call('/store', { action: 'upload', id: G2.id, key: G2.key, kind: 'manual', rows: rows('riskygoods.co.il', [{ name: 'סיגריות אלקטרוניות טעם מנטה', price: 100, url: 'https://www.riskygoods.co.il/p/v', sku: 'V' }, { name: 'תרסיס גז מדמיע pepper spray', price: 100, url: 'https://www.riskygoods.co.il/p/w', sku: 'W' }]) }, '50.9.2.1');
  const st = id => DB.sq.prepare('SELECT status FROM stores WHERE id = ?').get(id).status;
  const a1 = st(G1.id), a2 = st(G2.id);
  TG = [];
  const envT = Object.assign({}, env, { TG_TOKEN: 't', TG_CHAT: 'c' });
  const ok1 = await WMOD.__test.portalRecheck(envT);
  DB.sq.prepare("UPDATE store_items SET price = 250 WHERE sid = ?").run(G1.id); DB.sq.prepare("UPDATE stores SET rechk = 0 WHERE id = ?").run(G1.id);
  const p1 = await WMOD.__test.portalRecheck(envT);
  ok('11. auto-approval: a store whose site prices match goes live, one selling tobacco / pepper spray waits for the owner; the 3-day re-check pauses a store whose site no longer matches, and tells the owner',
    a1 === 'live' && a2 === 'pending' && ok1 && ok1.ok === G1.id && p1 && p1.paused === G1.id && st(G1.id) === 'paused' && TG.some(x => /הושהתה/.test(x)), JSON.stringify({ a1, a2, first: ok1, second: p1, tg: TG.length })); }

// 12. Backup watchdog (round 18): no backup for 36 hours -> one Telegram message a day; after a backup, quiet.
{ const DBw = mk(); TG = []; const envW = { DB: DBw, TG_TOKEN: 't', TG_CHAT: 'c', BACKUP_KEY: 'b'.repeat(30), ADMIN_KEY: 'k'.repeat(20) };
  const w1 = await WMOD.__test.backupWatch(envW, true), w2 = await WMOD.__test.backupWatch(envW, true);
  await mkCall(envW)('/admin', { action: 'backup' }, '51.0.0.1', { 'x-admin-key': 'b'.repeat(30) });
  const w3 = await WMOD.__test.backupWatch(envW, true);
  ok('12. backup watchdog: alerts once when no backup in 36 h, stays quiet after a backup', w1.alerted && w2.already && w3.ok && TG.filter(x => /גיבוי/.test(x)).length === 1, JSON.stringify({ w1, w2, w3, tg: TG.length })); }

// 13. Round 20: a store sees how many times its page in Chipi was opened (a plain count); the admin page counts returning phones
{ const S = DB.sq.prepare("SELECT id, slug FROM stores WHERE slug IS NOT NULL LIMIT 1").get(); DB.sq.prepare("UPDATE stores SET status = 'live' WHERE id = ?").run(S.id);
  for (let i = 0; i < 3; i++) await WMOD.default.fetch(new Request('https://x/s/' + S.slug), env, { waitUntil() {} });
  const key = DB.sq.prepare('SELECT * FROM stores WHERE id = ?').get(S.id);
  const yday = new Date(Date.now() - 86400e3).toISOString().slice(0, 10), td = new Date().toISOString().slice(0, 10);
  DB.sq.exec("CREATE TABLE IF NOT EXISTS active (day TEXT NOT NULL, device TEXT NOT NULL, PRIMARY KEY (day, device))");
  DB.sq.prepare('INSERT OR IGNORE INTO devices (device, first) VALUES (?, ?)').run('dret1', yday); DB.sq.prepare('INSERT OR IGNORE INTO devices (device, first) VALUES (?, ?)').run('dnew1', td);
  DB.sq.prepare('INSERT OR IGNORE INTO active (day, device) VALUES (?, ?)').run(td, 'dret1'); DB.sq.prepare('INSERT OR IGNORE INTO active (day, device) VALUES (?, ?)').run(td, 'dnew1');
  const adm = await call('/admin', {}, '50.20.0.1', { 'x-admin-key': 'k'.repeat(20) });
  const views = (DB.sq.prepare("SELECT SUM(n) n FROM usage WHERE who = ?").get('sv:' + S.id) || {}).n;
  ok('13. store page views counted (no visitor details); returning phones counted for the pilot', views === 3 && adm[1].users && adm[1].users.returning_today >= 1, JSON.stringify({ views, users: adm[1].users })); }

// 14. Round 21: pilot questions are anonymous monthly counts, off until the owner turns them on; store page views now last 30 days
{ globalThis.CHIPI_SOURCES_ON = false; WMOD.__test.resetFlags(); const cfg0 = await call('/pulse', { q: 'cfg' }, '50.21.0.1');
  const off0 = await call('/pulse', { q: 'found', a: 'yes' }, '50.21.0.1');
  await call('/admin', { action: 'flag', feature: 'pulse', off: false }, '50.20.0.1', { 'x-admin-key': 'k'.repeat(20) }); WMOD.__test.resetFlags();
  const cfg1 = await call('/pulse', { q: 'cfg' }, '50.21.0.1');
  const a1 = await call('/pulse', { q: 'found', a: 'yes' }, '50.21.0.1'), a2 = await call('/pulse', { q: 'pay', a: 'maybe' }, '50.21.0.2');
  const bad = await call('/pulse', { q: 'found', a: '<script>' }, '50.21.0.1'), bad2 = await call('/pulse', { q: 'email', a: 'x@y.z' }, '50.21.0.1');
  const rows = DB.sq.prepare("SELECT day, who, n FROM usage WHERE who LIKE 'pulse:%'").all(); globalThis.CHIPI_SOURCES_ON = true;
  const adm = await call('/admin', {}, '50.20.0.1', { 'x-admin-key': 'k'.repeat(20) });
  const d3 = new Date(Date.now() - 3 * 86400e3).toISOString().slice(0, 10), d40 = new Date(Date.now() - 40 * 86400e3).toISOString().slice(0, 10);
  DB.sq.prepare('INSERT OR REPLACE INTO usage (day, who, n) VALUES (?, ?, 1)').run(d3, 'sv:999'); DB.sq.prepare('INSERT OR REPLACE INTO usage (day, who, n) VALUES (?, ?, 1)').run(d40, 'sv:998');
  DB.sq.prepare('INSERT OR REPLACE INTO usage (day, who, n) VALUES (?, ?, 1)').run(d3, 'fb:1.2.3.4');
  await WMOD.__test.cleanup(env);
  const left = DB.sq.prepare("SELECT who FROM usage WHERE who IN ('sv:999','sv:998','fb:1.2.3.4')").all().map(r => r.who).sort().join(',');
  const good = cfg0[1].on === false && off0[0] === 403 && cfg1[1].on === true && a1[0] === 200 && a2[0] === 200 && bad[0] === 400 && bad2[0] === 400
    && rows.length === 2 && rows.every(r => r.day.length === 7) && adm[1].users.pulse['found:yes'] === 1 && left === 'sv:999';
  ok('14. pilot questions: off by default, anonymous monthly counts only, bad answers refused; store views kept 30 days, address counters still 2 days', good, JSON.stringify({ cfg0, off0, cfg1, a1, bad, rows, pulse: adm[1].users.pulse, left })); }

console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
