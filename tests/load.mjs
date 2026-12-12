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

// ===== Round 15: load and abuse at scale on the real worker code (paid providers are mocked, so nothing is charged) =====
// Run: cp worker/worker.js /tmp/w.mjs && WORKER_MJS=/tmp/w.mjs node tests/load.mjs
const T = async (name, fn) => { const t0 = Date.now(); const r = await fn(); console.log('  time ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); return r; };
// A. 10,000 AI questions at once from 10,000 phones and 2,000 networks: the day's AI money must stay under $0.75
await T('A', async () => { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const R = await Promise.all(Array.from({ length: 10000 }, (_, i) => call('/assist', { device: dev(100000 + i), msgs: [{ role: 'user', content: 'q' + i }] }, '11.' + (i % 2000 >> 8) + '.' + (i % 256) + '.' + (i % 7))));
  const st = {}; R.forEach(r => st[r[0]] = (st[r[0]] || 0) + 1);
  ok('A. 10,000 parallel AI questions: day spend ≤ $0.75', n(DB, day, 'spend') <= 750000, 'spend $' + (n(DB, day, 'spend') / 1e6).toFixed(3) + ', AI calls ' + AI.calls + ', statuses ' + JSON.stringify(st)); });
// B. One abuser: 5,000 questions from one phone and one network
await T('B', async () => { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const R = await Promise.all(Array.from({ length: 5000 }, (_, i) => call('/assist', { device: dev(7), msgs: [{ role: 'user', content: 'x' + i }] }, '66.6.6.6')));
  const okN = R.filter(r => r[0] === 200).length;
  ok('B. one abuser, 5,000 requests: only a handful answered, the rest refused', okN <= 60 && AI.calls <= 60, 'answered ' + okN + ', AI calls ' + AI.calls + ', spend $' + (n(DB, day, 'spend') / 1e6).toFixed(4)); });
// C. 20,000 parallel free requests (deals) with no paid service: all answered, nothing spent
await T('C', async () => { reset(); const DB = mk(); const env = { DB }; const call = mkCall(env);
  const R = await Promise.all(Array.from({ length: 20000 }, (_, i) => call('/deals', {}, '12.' + (i >> 16 & 255) + '.' + (i >> 8 & 255) + '.' + (i & 255))));
  const st = {}; R.forEach(r => st[r[0]] = (st[r[0]] || 0) + 1);
  ok('C. 20,000 parallel free requests: none fail with a server error, nothing spent', !Object.keys(st).some(s => +s >= 500) && n(DB, day, 'spend') === 0 && AI.calls === 0, JSON.stringify(st)); });
// D. The month: 31 days of full abuse never pass the month's cap ($20 = under 100 ILS with VAT, fees and a 4.0 dollar)
await T('D', async () => { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  DB.sq.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))");
  DB.sq.prepare("INSERT OR REPLACE INTO usage VALUES (?, 'spend', ?)").run(month, 19900000);
  await Promise.all(Array.from({ length: 3000 }, (_, i) => call('/assist', { device: dev(200000 + i), msgs: [{ role: 'user', content: 'm' + i }] }, '13.0.' + (i >> 8) + '.' + (i & 255))));
  ok('D. month nearly used ($19.90): parallel load cannot pass $20', n(DB, month, 'spend') <= 20000000, 'month $' + (n(DB, month, 'spend') / 1e6).toFixed(3) + ', AI calls ' + AI.calls); });
// E. No AI key at all (the owner deleted unused keys): free features still answer, AI answers 'off'
await T('E', async () => { reset(); const DB = mk(); const env = { DB }; const call = mkCall(env);
  const d = await call('/deals', {}, '14.0.0.1'), f = await call('/fx', {}, '14.0.0.2'), a = await call('/assist', { device: dev(9), msgs: [{ role: 'user', content: 'hi' }] }, '14.0.0.3'), fg = await call('/forget', { device: dev(9) }, '14.0.0.4');
  ok('E. without an AI key: deals, rates and the right to be forgotten still work; AI says off', d[0] === 200 && !(f[1] && f[1].error === 'server key missing') && fg[0] < 500 && a[0] === 503 && AI.calls === 0, `deals ${d[0]} fx ${f[0]} forget ${fg[0]} assist ${a[0]}`); });
// F. Bots with a new internet address for every request, on the endpoints that write: how many rows can they add in a day?
await T('F', async () => { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  DB.sq.exec("CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)"); DB.sq.prepare("INSERT OR REPLACE INTO flags VALUES ('on:portal','1')").run();
  const N = 3000, ip = i => '30.' + (i >> 16 & 255) + '.' + (i >> 8 & 255) + '.' + (i & 255);
  await Promise.all(Array.from({ length: N }, (_, i) => call('/store', { action: 'join', site: 'https://www.bot' + i + '.co.il', name: 'Bot ' + i, email: 'b@bot' + i + '.co.il' }, ip(i))));
  await Promise.all(Array.from({ length: N }, (_, i) => call('/notice', { kind: 'other', text: 'spam message ' + i, ms: 9000 }, ip(i + N))));
  await Promise.all(Array.from({ length: N }, (_, i) => call('/feedback', { device: dev(300000 + i), text: 'spam ' + i }, ip(i + 2 * N))));
  await Promise.all(Array.from({ length: N }, (_, i) => call('/flag', { r: 'price', q: 'spam product ' + i, device: 'bot' + String(i).padStart(10, '0') }, ip(i + 3 * N))));
  await Promise.all(Array.from({ length: N }, (_, i) => call('/watch', { device: dev(400000 + i), q: 'spam ' + i, name: 'spam ' + i, urls: [{ url: 'https://shop.co.il/p/' + i, store: 'S', host: 'shop.co.il', price: 10 }] }, ip(i + 4 * N))));
  const cnt = t => { try { return DB.sq.prepare('SELECT COUNT(*) n FROM ' + t).get().n; } catch { return 0; } };
  const R = { stores: cnt('stores'), notices: cnt('notices'), feedback: cnt('feedback'), reports: cnt('user_reports'), watches: cnt('watches') };
  ok('F. 3,000 bots with 3,000 addresses each: stores, notices and feedback stay under a daily ceiling', R.stores <= 100 && R.notices <= 300 && R.feedback <= 500 && R.reports <= 2000 && R.watches <= 2000, JSON.stringify(R)); });
// H. Round 17: one bot network (a /16, 3,000 addresses, 3,000 phones) tries to take the whole day's shared pools; real users from other networks must still get through
await T('H', async () => { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const bip = i => '77.7.' + (i >> 8 & 255) + '.' + (i & 255);
  const bot = await Promise.all(Array.from({ length: 3000 }, (_, i) => call('/assist', { device: dev(300000 + i), msgs: [{ role: 'user', content: 'b' + i }] }, bip(i))));
  const botOk = bot.filter(r => r[0] === 200).length;
  const users = await Promise.all(Array.from({ length: 300 }, (_, i) => call('/assist', { device: dev(400000 + i), msgs: [{ role: 'user', content: 'u' + i }] }, (20 + (i % 150)) + '.' + (i % 200) + '.1.' + (i % 9 + 1))));
  const userOk = users.filter(r => r[0] === 200).length;
  const fl = []; for (let i = 0; i < 700; i++) fl.push((await call('/flag', { device: dev(500000 + i), r: 'price', q: 'x' + i, url: 'https://a.co.il/' + i }, bip(i)))[0]);
  const flOk = fl.filter(x => x === 200).length;
  const userFl = (await call('/flag', { device: dev(600001), r: 'price', q: 'y', url: 'https://a.co.il/y' }, '31.1.1.1'))[0];
  for (let i = 0; i < 400; i++) await call('/notice', { device: dev(700000 + i), kind: 'other', text: 'spam notice number ' + i + ' with some words', ms: 9000 }, (100 + (i % 100)) + '.' + i % 250 + '.9.9');
  const legal = (await call('/notice', { device: dev(700999), kind: 'rights', text: 'this page uses my photo without permission', ms: 9000 }, '45.1.1.1'))[0];
  if (legal !== 200) { ok('H2. a rights notice still gets through after 400 spam notices from many networks', false, String(legal)); }
  else ok('H2. a rights notice still gets through after 400 spam notices from many networks', true, 'rights notice ' + legal);
  ok('H. one bot network cannot take the shared AI pool or the report pool; other users still answered', botOk <= 500 && userOk >= 240 && flOk <= 500 && userFl === 200,
    JSON.stringify({ botAnswered: botOk, usersAnswered: userOk + '/300', botReports: flOk, userReport: userFl, spend: (n(DB, day, 'spend') / 1e6).toFixed(3) })); });
// H3. Round 18: 1,000 real established users behind ONE mobile carrier address block (CGNAT) are not blocked by the network
//     share; a bot farm registering 2,500 new phones from one network gets 500 of them marked 'bulk' (never trusted later).
await T('H3', async () => { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const yday = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  await call('/assist', { device: dev(1), msgs: [{ role: 'user', content: 'warm' }] }, '9.9.9.9');
  const codes = await Promise.all(Array.from({ length: 1000 }, (_, i) => WMOD.__test.devCode(env, dev(800000 + i))));
  const ins = DB.sq.prepare('INSERT OR IGNORE INTO devices (device, first) VALUES (?, ?)'); codes.forEach(c => ins.run(c, yday));
  const cg = i => '31.154.' + (i >> 8 & 255) + '.' + (i & 255);
  const users = await Promise.all(Array.from({ length: 1000 }, (_, i) => call('/assist', { device: dev(800000 + i), msgs: [{ role: 'user', content: 'q' + i }] }, cg(i))));
  const okU = users.filter(r => r[0] === 200).length, why = {}; users.filter(r => r[0] !== 200).forEach(r => { const k = r[0] + ':' + (r[1] && (r[1].why || r[1].error)); why[k] = (why[k] || 0) + 1; });
  for (let i = 0; i < 2500; i++) await WMOD.__test.seen(env, dev(900000 + i), '77.8.' + (i >> 8 & 255) + '.' + (i & 255));
  const bulk = DB.sq.prepare("SELECT COUNT(*) n FROM devices WHERE first LIKE 'b%'").get().n;
  ok('H3. 1,000 established users behind one carrier block all get answers (within the day budget); 2,500 new phones from one network: 500 marked bulk', okU >= 950 && bulk === 500,
    JSON.stringify({ answered: okU + '/1000', refused: why, bulk, spend: (n(DB, day, 'spend') / 1e6).toFixed(3) })); });
// H4. Round 19: 1,000 NEW users (first day) behind ONE carrier block, one question each: each gets an answer until the
//     new-phones pool (750 a day) is used; before round 19 only 375 did. The day's money cap still holds.
await T('H4', async () => { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const cg = i => '31.155.' + (i >> 8 & 255) + '.' + (i & 255);
  const users = await Promise.all(Array.from({ length: 1000 }, (_, i) => call('/assist', { device: dev(950000 + i), msgs: [{ role: 'user', content: 'n' + i }] }, cg(i))));
  const okU = users.filter(r => r[0] === 200).length;
  const spend = n(DB, day, 'spend') / 1e6;
  ok('H4. 1,000 new users behind one carrier block: get 500 answers (two thirds of the new-phones pool; 375 before round 19); spend within $0.75', okU === 500 && spend <= 0.75, JSON.stringify({ answered: okU + '/1000', spend: spend.toFixed(3) })); });
// G. CPU time per request (Cloudflare free plan: 10 ms of CPU per request). Measured in Node, so only an approximation of the real server.
await T('G', async () => { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  DB.sq.exec("CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)"); DB.sq.prepare("INSERT OR REPLACE INTO flags VALUES ('on:portal','1')").run();
  const cpu = async (fn, n = 20) => { await fn(0); const c0 = process.cpuUsage(); for (let i = 1; i <= n; i++) await fn(i); const c = process.cpuUsage(c0); return Math.round((c.user + c.system) / n / 100) / 10; };
  CACHE.clear();
  const deals = await cpu(async () => { CACHE.clear(); await call('/deals', {}, '40.0.0.1'); });
  const dealsCached = await cpu(async () => { await call('/deals', {}, '40.0.0.2'); });
  const j = await call('/store', { action: 'join', site: 'https://www.cpu.co.il', name: 'Cpu', email: 'o@cpu.co.il' }, '40.0.0.3'); globalThis.VERIFY = j[1].token;
  await call('/store', { action: 'verify', id: j[1].id, key: j[1].key }, '40.0.0.3');
  const csv = 'name,price,url,sku\n' + Array.from({ length: 5000 }, (_, i) => 'מוצר בדיקה ' + i + ',' + (10 + i % 90) + ',https://www.cpu.co.il/p/' + i + ',S' + i).join('\n');
  const c0 = process.cpuUsage(); const up = await call('/store', { action: 'upload', id: j[1].id, key: j[1].key, csv }, '40.0.0.3'); const cu = process.cpuUsage(c0); const upload = Math.round((cu.user + cu.system) / 100) / 10;
  const sizes = {};
  for (const n of [50, 200, 1000]) { const jj = await call('/store', { action: 'join', site: 'https://www.cpu' + n + '.co.il', name: 'Cpu' + n, email: 'o@cpu' + n + '.co.il' }, '40.0.2.' + (n % 250)); globalThis.VERIFY = jj[1].token; await call('/store', { action: 'verify', id: jj[1].id, key: jj[1].key }, '40.0.2.' + (n % 250));
    const cs = 'name,price,url,sku\n' + Array.from({ length: n }, (_, i) => 'מוצר בדיקה ' + i + ',' + (10 + i % 90) + ',https://www.cpu' + n + '.co.il/p/' + i + ',S' + i).join('\n');
    const q0 = process.cpuUsage(); await call('/store', { action: 'upload', id: jj[1].id, key: jj[1].key, csv: cs }, '40.0.2.' + (n % 250)); const qu = process.cpuUsage(q0); sizes[n] = Math.round((qu.user + qu.system) / 100) / 10; }
  console.log('  upload CPU ms by catalog size (Node, includes the in-memory database): ' + JSON.stringify(sizes));
  const forget = await cpu(async i => { await call('/forget', { device: dev(500000 + i) }, '40.0.1.' + i); });
  console.log('  CPU ms per request (Node): deals uncached ' + deals + ', deals cached ' + dealsCached + ', forget ' + forget + ', catalog upload of 5,000 rows ' + upload + ' (' + (up[1] && up[1].report && up[1].report.ok) + ' rows)');
  ok('G. CPU measured; everyday requests well under 10 ms', dealsCached < 10 && forget < 10, 'deals ' + deals + ' / cached ' + dealsCached + ' / forget ' + forget + ' / upload ' + upload); });
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
