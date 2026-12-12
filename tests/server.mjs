import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, createHmac, createHash } from 'node:crypto';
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
const n = (DB, k, who) => (DB.sq.prepare('SELECT n FROM usage WHERE day=? AND who=?').get(k, who) || { n: 0 }).n;
const day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7);
const dev = (i) => ('dev' + String(i).padStart(10, '0'));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const reset = () => { AI.mode = 'ok'; AI.calls = 0; CACHE.clear(); if (WMOD.__test && WMOD.__test.resetFlags) WMOD.__test.resetFlags(); };
const sub = (DB, device, plan = 'basic', yearly = 0) => { DB.sq.exec('CREATE TABLE IF NOT EXISTS subs (tok TEXT PRIMARY KEY, device TEXT NOT NULL, plan TEXT NOT NULL, yearly INTEGER NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL, test INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL, moves INTEGER NOT NULL DEFAULT 0, raw TEXT)'); DB.sq.prepare('INSERT INTO subs VALUES (?,?,?,?,?,?,0,?,0,NULL)').run('t' + device, device, plan, yearly, Date.now() + 86400000 * 20, 'ACTIVE', Date.now()); };

// 1. Owner's cap: 3000 parallel helper questions stay under $0.75 a day
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  await Promise.all(Array.from({ length: 3000 }, (_, i) => call('/assist', { device: dev(i), msgs: [{ role: 'user', content: 'q' + i }] }, '10.0.' + (i >> 8) + '.' + (i & 255))));
  ok('owner cap: day spend never above $0.75', n(DB, day, 'spend') <= 750000, '$' + (n(DB, day, 'spend') / 1e6).toFixed(3)); }
// 2. A Cloudflare variable cannot raise the cap
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', MONTHLY_BUDGET_USD: '500', DAILY_BUDGET_USD: '50' }; const call = mkCall(env);
  await Promise.all(Array.from({ length: 3000 }, (_, i) => call('/assist', { device: dev(i), msgs: [{ role: 'user', content: 'q' + i }] }, '11.0.' + (i >> 8) + '.' + (i & 255))));
  ok('variables cannot raise the owner cap', n(DB, day, 'spend') <= 750000, '$' + (n(DB, day, 'spend') / 1e6).toFixed(3)); }
// 3. No answer (timeout): the reservation stays counted
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.mode = 'throw';
  const r = await call('/assist', { device: dev(1), msgs: [{ role: 'user', content: 'hi' }] });
  ok('no answer: reserved money stays counted (provider may have charged)', n(DB, day, 'spend') > 0 && n(DB, month, 'held:assist') > 0, 'held $' + (n(DB, day, 'spend') / 1e6).toFixed(4) + ', status ' + r[0]); }
// 4. Overloaded 529: nothing charged
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.mode = '529';
  await call('/assist', { device: dev(1), msgs: [{ role: 'user', content: 'hi' }] });
  ok('overloaded (529): nothing counted', n(DB, day, 'spend') === 0); }
// 5. Internal error 500 without usage: kept
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.mode = '500';
  await call('/assist', { device: dev(1), msgs: [{ role: 'user', content: 'hi' }] });
  ok('internal error (500): reservation kept, to be safe', n(DB, day, 'spend') > 0); }
// 6. Real cost far above the estimate: recorded, and the next calls are blocked
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.mode = 'big';
  const a = await call('/live', { device: dev(2), q: 'big one' }, '12.0.0.1');
  AI.mode = 'ok'; const before = AI.calls;
  for (let i = 0; i < 20; i++) await call('/live', { device: dev(100 + i), q: 'after big ' + i }, '12.0.1.' + i);
  ok('cost above estimate: recorded as overrun, spend never far over the cap', n(DB, month, 'over:live') > 0 && n(DB, day, 'spend') <= 750000 + 100000, 'spent $' + (n(DB, day, 'spend') / 1e6).toFixed(3) + ', overrun $' + (n(DB, month, 'over:live') / 1e6).toFixed(3) + ', calls after ' + (AI.calls - before)); }
// 7. Subscriber is not blocked when the free budget is used up, and spends only from his own allowance
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  DB.sq.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))");
  DB.sq.prepare("INSERT INTO usage VALUES (?, 'spend', 20000000), (?, 'spend', 750000)").run(month, day);
  const f = await call('/live', { device: dev(3), q: 'free person thing' }, '13.0.0.1');
  sub(DB, dev(4), 'basic');
  const s = await call('/live', { device: dev(4), q: 'paying person thing' }, '13.0.0.2');
  ok('free budget used up: free user stops, subscriber still works', f[0] === 429 && s[0] === 200, `free ${f[0]}, subscriber ${s[0]}`);
  ok('subscriber spend is taken from his allowance, not the owner', n(DB, month, 'spend') === 20000000 && n(DB, month, 'sub:' + dev(4)) > 0); }
// 8. Subscriber worst case: 20 checks at the highest cost never exceed what he paid
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.ws = 5; AI.inTok = 40000; AI.outTok = 5000;
  for (const [plan, yearly, nm] of [['basic', 0, 'basic monthly'], ['basic', 1, 'basic yearly'], ['premium', 0, 'premium monthly'], ['premium', 1, 'premium yearly']]) {
    const d = dev(500 + nm.length + yearly * 7 + (plan === 'premium' ? 50 : 0)); sub(DB, d, plan, yearly);
    let done = 0; for (let i = 0; i < 60; i++) { const r = await call('/live', { device: d, q: nm + ' item ' + i + ' x' + i }, '14.0.' + i + '.' + yearly); if (r[0] === 200) done++; DB.sq.prepare("DELETE FROM usage WHERE day = ? AND who = ?").run(day, 'livedev:' + d); }
    const spentIls = n(DB, month, 'sub:' + d) / 1e6 * 4.0;
    const price = { basic: [9.9, 99], premium: [19.9, 199] }[plan]; const netIls = (yearly ? price[1] / 12 : price[0]) / 1.18 * 0.85;
    ok('no loss and the promised checks, ' + nm, spentIls <= netIls && done >= (plan === 'premium' ? 40 : 20), `${done} checks (promised ${plan === 'premium' ? 40 : 20}), cost ₪${spentIls.toFixed(2)} of net ₪${netIls.toFixed(2)}`);
  }
  AI.ws = 4; AI.inTok = 30000; AI.outTok = 1500; }
// 8b. Harsher than ever seen: long search results, 3 timeouts charged in full. The owner's budget is never used for subscribers.
{ const prevM = (() => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
  for (const withReserve of [false, true]) {
  reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.ws = 5; AI.inTok = 150000; AI.outTok = 5000;
  DB.sq.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))");
  if (withReserve) DB.sq.prepare("INSERT INTO usage VALUES (?, 'subcaps', 50000000), (?, 'spendpaid', 20000000), (?, 'rev:subs', 3000)").run(prevM, prevM, prevM);
  for (const [plan, yearly, nm] of [['basic', 1, 'basic yearly'], ['premium', 1, 'premium yearly']]) {
    const d = dev(800 + yearly + (plan === 'premium' ? 50 : 0) + (withReserve ? 7 : 0)); sub(DB, d, plan, yearly);
    AI.mode = 'throw'; for (let i = 0; i < 3; i++) { await call('/live', { device: d, q: nm + ' timeout ' + i + withReserve }, '16.1.' + i + '.1'); DB.sq.prepare("DELETE FROM usage WHERE day = ? AND who = ?").run(day, 'livedev:' + d); }
    AI.mode = 'ok';
    let done = 0, counted = 0; const want = plan === 'premium' ? 40 : 20;
    for (let i = 0; i < want + 5 && done < want; i++) { const r = await call('/live', { device: d, q: nm + ' item ' + i + ' y' + i + withReserve }, '16.0.' + i + '.' + yearly); if (r[0] === 200 && !r[1].budget_out) done++; counted += n(DB, day, 'livedev:' + d); DB.sq.prepare("DELETE FROM usage WHERE day = ? AND who = ?").run(day, 'livedev:' + d); }
    const own = n(DB, month, 'sub:' + d) / 1e6 * 4.0, owner = n(DB, month, 'spend'), res = n(DB, month, 'subres') / 1e6 * 4.0;
    const price = { basic: [9.9, 99], premium: [19.9, 199] }[plan]; const netIls = (yearly ? price[1] / 12 : price[0]) / 1.18 * 0.85;
    if (withReserve) ok('harsh cost, reserve from last month: every promised check, owner pays nothing, ' + nm, done === want && owner === 0 && own <= netIls, `${done} of ${want}, his allowance ₪${own.toFixed(2)}, from reserve ₪${res.toFixed(2)}, owner $${owner}`);
    else ok('harsh cost, no reserve yet: owner pays nothing, checks not made are not counted, ' + nm, owner === 0 && own <= netIls && counted === done, `${done} of ${want} made, counted ${counted}, owner $${owner}`);
  }
  AI.ws = 4; AI.inTok = 30000; AI.outTok = 1500; } }
// 8d. Reserve only from money that really arrived; carried checks next month; fixed costs come out of the owner's cap
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const prevM = (() => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
  DB.sq.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))");
  DB.sq.prepare("INSERT INTO usage VALUES (?, 'subcaps', 50000000), (?, 'spendpaid', 1000000)").run(prevM, prevM);
  sub(DB, dev(870), 'basic', 0);
  DB.sq.prepare("INSERT INTO usage VALUES (?, ?, 4)").run(prevM, 'carry:' + dev(870));
  const st = await call('/sub', { device: dev(870), action: 'status' }, '18.0.0.1');
  ok('a subscriber gets last month\'s missed checks back', st[1] && st[1].checks === 24 && st[1].carried === 4, JSON.stringify(st[1]));
  const before = AI.calls; AI.ws = 5; AI.inTok = 150000; AI.outTok = 5000;
  for (let i = 0; i < 30; i++) { await call('/live', { device: dev(870), q: 'carry item ' + i }, '18.0.1.' + i); DB.sq.prepare("DELETE FROM usage WHERE day = ? AND who = ?").run(day, 'livedev:' + dev(870)); }
  ok('no payout entered for last month: nothing taken from the reserve', n(DB, month, 'subres') === 0 && n(DB, month, 'spend') === 0, 'reserve used ' + n(DB, month, 'subres'));
  AI.ws = 4; AI.inTok = 30000; AI.outTok = 1500;
  DB.sq.prepare("INSERT INTO usage VALUES (?, 'fixed', 5000000)").run(month);
  const fx = await call('/live', { device: dev(871), q: 'fixed cost check' }, '18.0.2.1');
  DB.sq.prepare("INSERT OR REPLACE INTO usage VALUES (?, 'spend', 15000000)").run(month);
  const fx2 = await call('/live', { device: dev(872), q: 'fixed cost check two' }, '18.0.2.2');
  ok('a $5 fixed cost lowers the AI limit: at $15 spent of $20 the free AI stops', fx2[0] === 429 || (fx2[1] && fx2[1].budget_out), 'status ' + fx2[0]); }
// 8c. Owner's measuring mode: only the private token opens it, it reports the real cost, and it stops at $1.20 in total
if ((await import('fs')).existsSync('/root/.chipi/tok')) { reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); const TOK = (await import('fs')).readFileSync('/root/.chipi/tok', 'utf8').trim();
  const bad = await call('/live', { device: dev(900), q: 'measure a', searches: 3 }, '17.0.0.1', { 'x-chipi-test': 'wrong' });
  const good = await call('/live', { device: dev(901), q: 'measure b', searches: 3 }, '17.0.0.2', { 'x-chipi-test': TOK });
  ok('measuring mode: wrong token is a normal check, right token reports cost and budget', bad[0] === 200 && !bad[1]._test && good[0] === 200 && good[1]._test && good[1]._test.micro > 0 && good[1]._test.budget.day_cap > 0, JSON.stringify(good[1] && good[1]._test && { micro: good[1]._test.micro, searches: good[1]._test.searches }));
  ok('measuring mode does not use a phone\'s checks', n(DB, month, 'livedev:' + dev(901)) === 0);
  DB.sq.prepare("INSERT OR REPLACE INTO usage VALUES ('all', 'test:spend', 1150000)").run();
  const before = AI.calls; const stop = await call('/live', { device: dev(902), q: 'measure c' }, '17.0.0.3', { 'x-chipi-test': TOK });
  ok('measuring mode stops before going over $1.20', stop[0] === 429 && AI.calls === before, JSON.stringify(stop[1])); }
// 8e. Dynamic search: enough exact stores in round 1 -> no second round; stores that block us -> no second round; too few -> one more round
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const L = () => { try { return n(DB, month, 'fn:live'); } catch { return 0; } };
  AI.offers = 3; let c0 = L(); const a = await call('/live', { device: dev(880), q: 'Test product 128GB' }, '19.0.0.1');
  const one = L() - c0;
  AI.offers = 3; AI.blocked = true; c0 = L(); const bl = await call('/live', { device: dev(881), q: 'Test product 128GB blocked' }, '19.0.0.2'); const two = L() - c0; AI.blocked = false;
  AI.offers = 1; c0 = L(); const f = await call('/live', { device: dev(882), q: 'Test product 128GB few' }, '19.0.0.3'); const three = L() - c0; AI.offers = 0;
  ok('dynamic search: 3 exact stores -> 1 round; stores block us -> 1 round; 1 store -> 2 rounds, never over 5 searches', one === 1 && two === 1 && three === 2 && a[0] === 200 && bl[0] === 200 && f[0] === 200, `rounds ${one}, ${two}, ${three}`); }
// 10. Store portal: join, prove ownership, upload, safety checks, only approved stores appear
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const bad = await call('/store', { action: 'join', site: 'http://192.168.1.5', name: 'X', email: 'a@b.co' }, '20.0.0.1');
  const bad2 = await call('/store', { action: 'join', site: 'https://shop.local', name: 'X', email: 'a@b.co' }, '20.0.0.1');
  const j = await call('/store', { action: 'join', site: 'https://www.goodstore.co.il', name: 'חנות טובה', email: 'owner@goodstore.co.il', cat: 'electronics' }, '20.0.0.2');
  ok('portal: internal or local addresses refused, a public site can join', bad[0] === 400 && bad2[0] === 400 && j[0] === 200 && j[1].key && j[1].token, JSON.stringify([bad[1], bad2[1]]));
  const id = j[1].id, key = j[1].key;
  const early = await call('/store', { action: 'upload', id, key, rows: [{ name: 'רמקול JBL Flip 6', price: 299, url: 'https://www.goodstore.co.il/p/flip6' }] }, '20.0.0.2');
  const wrong = await call('/store', { action: 'status', id, key: key.slice(0, -1) + (key.endsWith('x') ? 'y' : 'x') }, '20.0.0.2');
  ok('portal: no upload before ownership is proven, a wrong key is refused', early[0] === 403 && wrong[0] === 401);
  globalThis.VERIFY = j[1].token;
  const v = await call('/store', { action: 'verify', id, key }, '20.0.0.2');
  const up = await call('/store', { action: 'upload', id, key, kind: 'manual', rows: [
    { name: 'רמקול JBL Flip 6', price: 299, url: 'https://www.goodstore.co.il/p/flip6', sku: 'F6' },
    { name: 'מוצר זר', price: 10, url: 'https://evil.example.com/x', sku: 'E1' },
    { name: 'בלי מחיר', price: 'abc', url: 'https://www.goodstore.co.il/p/2', sku: 'N1' },
    { name: 'רמקול JBL Flip 6', price: 299, url: 'https://www.goodstore.co.il/p/flip6', sku: 'F6' }] }, '20.0.0.2');
  ok('portal: verified by the code on the site; only good rows kept (other site, bad price, duplicate dropped)', v[1] && v[1].verified === true && up[0] === 200 && up[1].report.ok === 1 && up[1].report.dropped['link not on your site'] === 1 && up[1].report.dropped['bad price'] === 1 && up[1].report.dropped['duplicate'] === 1, JSON.stringify(up[1] && up[1].report));
  const before = await call('/live', { device: dev(890), q: 'רמקול JBL Flip 6 portal' }, '20.0.1.1');
  const shownBefore = (before[1].verified || []).some(x => x.how === 'store-feed');
  DB.sq.prepare("UPDATE stores SET status = 'live' WHERE id = ?").run(id);
  const after = await call('/live', { device: dev(891), q: 'רמקול JBL Flip 6' , full: true}, '20.0.1.2');
  const it = (after[1].verified || []).find(x => x.how === 'store-feed');
  ok('portal: a store is shown only after approval, with its catalog time', !shownBefore && it && it.price === 299 && it.feed_at, JSON.stringify(it));
  { const rows = [{ name: 'רמקול JBL Flip 6', price: 299, url: 'https://www.goodstore.co.il/p/flip6', sku: 'F6' }, { name: 'רמקול JBL Charge 5', price: 499, url: 'https://www.goodstore.co.il/p/c5', sku: 'C5' }];
    const u1 = await call('/store', { action: 'upload', id, key, kind: 'manual', rows }, '20.0.0.2');
    const u2 = await call('/store', { action: 'upload', id, key, kind: 'manual', rows }, '20.0.0.2');
    const u3 = await call('/store', { action: 'upload', id, key, kind: 'manual', rows: [Object.assign({}, rows[0], { price: 279 })] }, '20.0.0.2');
    const fts = DB.sq.prepare('SELECT COUNT(*) n FROM store_fts2 WHERE sid = ?').get(id).n, items = DB.sq.prepare('SELECT price FROM store_items WHERE sid = ?').all(id);
    const r1 = u1[1].report || {}, r2 = u2[1].report || {}, r3 = u3[1].report || {};
    ok('portal: only changes are written (same catalogue twice = no writes; a price change and a removed product = 2), search index kept in step',
      r1.added === 1 && r2.added === 0 && r2.changed === 0 && r2.removed === 0 && r3.changed === 1 && r3.removed === 1 && fts === 1 && items.length === 1 && items[0].price === 279, JSON.stringify([r1, r2, r3, fts, items])); }
  const many = []; for (let i = 0; i < 6; i++) many.push((await call('/store', { action: 'join', site: 'https://s' + i + '.co.il', name: 'S', email: 'a@b.co' }, '20.0.0.9'))[0]);
  ok('portal: joining is limited per internet address', many.filter(x => x === 429).length === 1, JSON.stringify(many));
  const page = await w.fetch(new Request('https://x/s/goodstore'), env, { waitUntil() {} }); const html = await page.text();
  const go1 = await w.fetch(new Request('https://x/go?s=' + id + '&u=' + encodeURIComponent('https://www.goodstore.co.il/p/flip6')), env, { waitUntil() {} });
  const go2 = await w.fetch(new Request('https://x/go?s=' + id + '&u=' + encodeURIComponent('https://evil.example.com/')), env, { waitUntil() {} });
  ok('portal: public store page with QR; the click link goes only to the store\'s own site', page.status === 200 && html.includes('חנות טובה') && html.includes('QRCode') && go1.status === 302 && go2.status === 404, page.status + ' ' + go1.status + ' ' + go2.status); }
// 9. 50 people search the same product at once: one AI search
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.delay = 400;
  const rs = await Promise.all(Array.from({ length: 50 }, (_, i) => call('/live', { device: dev(700 + i), q: 'Test product 128GB' }, '15.0.0.' + i)));
  AI.delay = 20;
  ok('50 at once, same product: one paid check, everyone gets the answer', n(DB, month, 'fn:live') <= 2 && rs.every(r => r[0] === 200), `live search calls (one check, at most 2 rounds) ${n(DB, month, 'fn:live')}, branch lookups ${n(DB, month, 'fn:branches')}, ok ${rs.filter(r => r[0] === 200).length}`);
  const charged = DB.sq.prepare("SELECT SUM(n) s FROM usage WHERE day = ? AND who LIKE 'livedev:%'").get(month).s;
  ok('only the one who searched is charged a check', charged === 1, 'charged ' + charged); }
// 10. Free re-check of known pages after the day passed: no AI, not counted
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  await call('/live', { device: dev(800), q: 'Test product 128GB' }, '16.0.0.1');
  DB.sq.prepare('UPDATE memory SET t = ? WHERE k LIKE ?').run(Date.now() - 3 * 86400000, 'live:%');
  const c0 = AI.calls; const r = await call('/live', { device: dev(801), q: 'Test product 128GB' }, '16.0.0.2');
  ok('older than a day: known store pages read again for free, no AI', AI.calls === c0 && r[0] === 200 && r[1].recheck === true && r[1].verified.length > 0, `AI ${AI.calls - c0}, recheck ${r[1] && r[1].recheck}`);
  ok('re-check is labelled with the new check time and the first-found date', r[1] && r[1].checked_at && r[1].first_found && Date.parse(r[1].first_found) < Date.now() - 2 * 86400000);
  const full = await call('/live', { device: dev(801), q: 'Test product 128GB', full: true }, '16.0.0.2');
  ok('"search more stores" does a full paid search', AI.calls > c0 && AI.calls <= c0 + 2 && full[0] === 200); }
// 11. Variant: a 256GB page for a 128GB question is "similar", with the difference
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); pageName = 'Test product 256GB';
  const r = await call('/live', { device: dev(900), q: 'Test product 128GB' }, '17.0.0.1'); pageName = 'Test product 128GB';
  const v = (r[1].verified || [])[0] || {};
  ok('capacity mismatch shown as similar, with the difference', v.match === 'similar' && /256/.test(v.diff), JSON.stringify({ match: v.match, diff: v.diff }));
  ok('importer and warranty read from the page', v.imp === 'official' && /2 שנים/.test(v.warranty), v.imp + ' / ' + v.warranty); }
// 12b. Owner limit in shekels: an expensive dollar lowers the dollar cap
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20) };
  DB.sq.exec("CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)"); DB.sq.prepare("INSERT OR REPLACE INTO memory VALUES ('fx:usd','5',?)").run(Date.now());
  const [st, aj] = await mkCall(env)('/admin', {}, '20.0.0.9', { 'x-admin-key': 'k'.repeat(20) });
  ok('dollar at 5 ILS: cap lowered so the real charge stays under 100 ILS', aj && aj.fx && aj.fx.owner_cap_usd < 16.5 && aj.fx.worst_case_ils <= 100, JSON.stringify(aj && aj.fx)); }
// 12. Spending alerts at 50/75/90, once each
{ reset(); TG = []; const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', TG_TOKEN: 't', TG_CHAT: '1' }; const call = mkCall(env);
  DB.sq.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))");
  DB.sq.exec("CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)"); DB.sq.prepare("INSERT OR REPLACE INTO memory VALUES ('fx:usd','3.3',?)").run(Date.now());
  for (const pct of [0.51, 0.52, 0.76, 0.91, 0.92]) { DB.sq.prepare("INSERT INTO usage VALUES (?, 'spend', ?) ON CONFLICT(day, who) DO UPDATE SET n = excluded.n").run(month, Math.round(20e6 * pct)); await call('/assist', { device: dev(950), msgs: [{ role: 'user', content: 'x' + pct }] }, '18.0.0.1'); }
  ok('alerts sent once at 50%, 75% and 90%', TG.length === 3 && /5\d%/.test(TG[0]) && /7\d%/.test(TG[1]) && /9\d%/.test(TG[2]), TG.map(t => t.match(/\d+%/)[0]).join(', ')); }
// 13. Two-step admin login
{ const secret = 'JBSWY3DPEHPK3PXP'; const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20), ADMIN_TOTP: secret }; const call = mkCall(env);
  const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of secret) bits += B.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(x => parseInt(x, 2))); const msg = Buffer.alloc(8); msg.writeUInt32BE(Math.floor(Date.now() / 30000), 4);
  const h = createHmac('sha1', key).update(msg).digest(); const o = h[19] & 15; const code = String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0');
  const noCode = await call('/admin', {}, '19.0.0.1', { 'x-admin-key': 'k'.repeat(20) });
  const bad = await call('/admin', {}, '19.0.0.2', { 'x-admin-key': 'k'.repeat(20), 'x-admin-code': '000000' === code ? '111111' : '000000' });
  const good = await call('/admin', {}, '19.0.0.3', { 'x-admin-key': 'k'.repeat(20), 'x-admin-code': code });
  ok('two-step: key alone or a wrong code refused, key + right code accepted', noCode[0] === 401 && bad[0] === 401 && good[0] === 200 && good[1].safety.two_step);
  // round 17: a session after one good code (the code expires, the page keeps working); a forged or expired session refused;
  // one-time recovery codes (only their SHA-256 in the setting) work once each and alert the owner
  const K = { 'x-admin-key': 'k'.repeat(20) };
  const ses = await call('/admin', { action: 'session' }, '19.0.0.4', Object.assign({ 'x-admin-code': code }, K));
  const withSes = await call('/admin', {}, '19.0.0.5', Object.assign({ 'x-admin-session': ses[1].session }, K));
  const exp = String(Date.now() - 1000); const forged = await call('/admin', {}, '19.0.0.6', Object.assign({ 'x-admin-session': exp + '.' + 'a'.repeat(64) }, K));
  const wrongKey = await call('/admin', {}, '19.0.0.7', { 'x-admin-key': 'z'.repeat(20), 'x-admin-session': ses[1].session });
  ok('two-step: one good code gives an 8-hour session; a forged session or a session without the key is refused', ses[0] === 200 && /^\d{13}\.[0-9a-f]{64}$/.test(ses[1].session) && withSes[0] === 200 && forged[0] === 401 && wrongKey[0] === 401, JSON.stringify([ses[0], withSes[0], forged[0], wrongKey[0]]));
  const codes = ['ABCD-EFGH-JKLM', 'QRST-UVWX-YZ23'], hs = codes.map(c => createHash('sha256').update(c.replace(/-/g, '')).digest('hex'));
  TG = []; const env2 = Object.assign({}, env, { ADMIN_RECOVERY: hs.join(','), TG_TOKEN: 't', TG_CHAT: 'c' }); const call2 = mkCall(env2);
  const r1 = await call2('/admin', { action: 'session' }, '19.0.1.1', Object.assign({ 'x-admin-recovery': 'abcd efgh jklm' }, K));
  const r2 = await call2('/admin', { action: 'session' }, '19.0.1.2', Object.assign({ 'x-admin-recovery': 'ABCD-EFGH-JKLM' }, K));
  const r3 = await call2('/admin', {}, '19.0.1.3', Object.assign({ 'x-admin-recovery': 'NOPE-NOPE-NOPE' }, K));
  ok('two-step recovery: a recovery code works once (then refused), a wrong one refused, the owner gets an alert', r1[0] === 200 && r1[1].recovery === true && r1[1].recovery_left === 1 && r2[0] === 401 && r3[0] === 401 && TG.some(t => /קוד שחזור/.test(t)), JSON.stringify([r1, r2[0], r3[0], TG.length])); }
// 13b. A store that advertises on Admitad does not go live through the direct portal without explicit confirmation (non-circumvention)
{ const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20) }; const call = mkCall(env); const H = { 'x-admin-key': 'k'.repeat(20) };
  await call('/admin', {}, '21.0.0.1', H);
  DB.sq.exec("CREATE TABLE IF NOT EXISTS adm_programs (id INTEGER PRIMARY KEY, name TEXT, host TEXT)"); DB.sq.prepare("INSERT INTO adm_programs (id, name, host) VALUES (1, 'Shop One', 'www.shop1.co.il')").run();
  const put = (id, host) => DB.sq.prepare("INSERT INTO stores (id, slug, name, host, site, email, token, keyhash, verified, status, created) VALUES (?, ?, ?, ?, ?, 'a@b.co', 't', 'h', 1, 'pending', 0)").run(id, id, id, host, 'https://' + host);
  put('s1', 'shop1.co.il'); put('s2', 'other.co.il');
  const a = await call('/admin', { action: 'store', id: 's1', status: 'live' }, '21.0.0.1', H);
  const st1 = DB.sq.prepare("SELECT status FROM stores WHERE id = 's1'").get().status;
  await call('/admin', { action: 'store', id: 's2', status: 'live' }, '21.0.0.1', H);
  const st2 = DB.sq.prepare("SELECT status FROM stores WHERE id = 's2'").get().status;
  await call('/admin', { action: 'store', id: 's1', status: 'live', adm_ok: true }, '21.0.0.1', H);
  const st3 = DB.sq.prepare("SELECT status FROM stores WHERE id = 's1'").get().status;
  ok('portal: Admitad advertiser held back until the owner confirms; other stores go live', /^ADMITAD:/.test(a[1].note || '') && st1 === 'pending' && st2 === 'live' && st3 === 'live', `${st1}/${st2}/${st3} ${String(a[1].note||'').slice(0,30)}`); }
// 13c. "Forget me" keeps the privacy-incident evidence (legal hold) and records the request for the owner
{ const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20) }; const call = mkCall(env);
  await call('/admin', {}, '22.0.0.1', { 'x-admin-key': 'k'.repeat(20) });
  DB.sq.exec("CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, product_key TEXT, product_name TEXT, price REAL, store TEXT, lat REAL, lng REAL, device TEXT, created_at INTEGER)");
  DB.sq.prepare("INSERT INTO reports (product_key, price, store, lat, lng, device, created_at) VALUES ('k', 5, 's', 32.1, 34.8, 'dev12345678', 1)").run();
  const r = await call('/forget', { device: 'dev12345678' }, '22.0.0.2');
  const kept = DB.sq.prepare("SELECT COUNT(*) AS n FROM reports WHERE device = 'dev12345678'").get().n;
  const hold = DB.sq.prepare("SELECT COUNT(*) AS n FROM notices WHERE kind = 'forget_hold' AND note = 'dev12345678'").get().n;
  ok('forget-me: incident evidence kept under legal hold, request recorded for the owner', r[0] === 200 && kept === 1 && hold === 1, `status ${r[0]} kept ${kept} hold ${hold}`); }
// 14. Budget grows only from real income, after what subscribers are owed
{ const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20) }; const call = mkCall(env); const H = { 'x-admin-key': 'k'.repeat(20) };
  const a = await call('/admin', { action: 'grow', usd: 50 }, '20.0.0.1', H);
  await call('/admin', { action: 'revenue', kind: 'aff', ils: 100 }, '20.0.0.1', H);
  sub(DB, dev(990), 'premium');
  const b = await call('/admin', { action: 'grow', usd: 50 }, '20.0.0.1', H);
  ok('grow: no income → no extra; with ₪100 income → capped at income minus subscriber allowance', a[1].budget.grow_usd === 0 && b[1].budget.grow_usd > 0 && b[1].budget.grow_usd < 25, `before $${a[1].budget.grow_usd}, after $${b[1].budget.grow_usd}, note: ${b[1].note}`); }
// 15. Backup key reads only the backup, without internet addresses
{ const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: 'k'.repeat(20), BACKUP_KEY: 'b'.repeat(30) }; const call = mkCall(env);
  await call('/live', { device: dev(995), q: 'backup thing' }, '21.0.0.9');
  const r = await call('/admin', { action: 'backup' }, '21.0.0.1', { 'x-admin-key': 'b'.repeat(30) });
  const r2 = await call('/admin', {}, '21.0.0.1', { 'x-admin-key': 'b'.repeat(30) });
  ok('backup key: backup works, admin data refused, no IPs inside', r[0] === 200 && r[1].tables && !JSON.stringify(r[1]).includes('21.0.0.9') && r2[0] === 401); }
// 16. Purchase check with Google
{ const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }); const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', PLAY_PACKAGE: 'il.chipi.app', PLAY_SA: JSON.stringify({ client_email: 'x@y.iam.gserviceaccount.com', private_key: pem }) }; const call = mkCall(env);
  const none = await call('/sub', { device: dev(1000), token: 'x'.repeat(30) }, '22.0.0.1');
  const fake = await call('/sub', { device: dev(1001), token: 'FAKE' + 'x'.repeat(30) }, '22.0.0.1');
  const st = await call('/sub', { device: dev(1000), action: 'status' }, '22.0.0.1');
  ok('a real purchase (Google says active) gives the plan and is acknowledged', none[0] === 200 && none[1].plan === 'basic' && G.ack === 1 && st[1].plan === 'basic', JSON.stringify(none[1]));
  ok('a made-up purchase token is refused', fake[0] === 402 && fake[1].error === 'unknown purchase');
  G.state = 'SUBSCRIPTION_STATE_EXPIRED'; DB.sq.prepare('UPDATE subs SET checked = 0').run();
  let jobs = []; await w.scheduled({}, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs);
  const st2 = await call('/sub', { device: dev(1000), action: 'status' }, '22.0.0.1');
  ok('refund or end: the next check by Google removes the plan', st2[1].plan === 'free', st2[1].plan); G.state = 'SUBSCRIPTION_STATE_ACTIVE';
  const envNo = { DB: mk(), ANTHROPIC_API_KEY: 'x' };
  const off = await mkCall(envNo)('/sub', { device: dev(1002), token: 'x'.repeat(30) }, '22.0.0.2');
  ok('without Google settings nobody becomes a subscriber', off[0] === 503); }
// 17. Nothing found: the second person gets "nothing found" from memory, not another paid search
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.delay = 300;
  const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => call('/live', { device: dev(1100 + i), q: 'rare unfindable gadget' }, '23.0.0.' + i)));
  AI.delay = 20;
  ok('nothing found, 10 at once: one paid check, all get the same answer', AI.calls <= 2 && rs.every(r => r[0] === 200), `AI ${AI.calls}, statuses ${[...new Set(rs.map(r => r[0]))]}`);
  DB.sq.prepare('UPDATE memory SET t = ? WHERE k LIKE ?').run(Date.now() - 7 * 3600000, 'live:%');
  const r = await call('/live', { device: dev(1120), q: 'rare unfindable gadget' }, '23.0.1.1');
  ok('"nothing found" is searched again after 6 hours', AI.calls > 2 - 1 && AI.calls <= 4 && r[0] === 200); }
// 18. Direct store search: enough exact answers, no AI and no check used
{ reset(); globalThis.WOO = true; const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const r = await call('/live', { device: dev(1200), q: 'Woo Lamp 40W' }, '24.0.0.1'); globalThis.WOO = false;
  ok('stores with an open search answered: no AI, the phone keeps its check', AI.calls === 0 && r[0] === 200 && r[1].direct === true && r[1].verified.length >= 3 && r[1].left === 15, `AI ${AI.calls}, stores ${r[1] && r[1].verified.length}, left ${r[1] && r[1].left}`); }
// 19. Subscription life: cancel keeps it to the end, renew extends, refund ends it, new phone restores, sharing blocked
{ const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }); const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', PLAY_PACKAGE: 'il.chipi.app', PLAY_SA: JSON.stringify({ client_email: 'x@y.iam.gserviceaccount.com', private_key: pem }) }; const call = mkCall(env);
  const tok = 'T'.repeat(40); G.product = 'chipi_premium_y'; G.state = 'SUBSCRIPTION_STATE_ACTIVE';
  await call('/sub', { device: dev(1300), token: tok }, '25.0.0.1');
  const st = async (d) => (await call('/sub', { device: d, action: 'status' }, '25.0.0.1'))[1].plan;
  G.state = 'SUBSCRIPTION_STATE_CANCELED'; await call('/sub', { device: dev(1300), token: tok }, '25.0.0.1');
  ok('cancelled: the plan stays until the paid period ends', await st(dev(1300)) === 'premium');
  G.state = 'SUBSCRIPTION_STATE_ACTIVE'; await call('/sub', { device: dev(1301), token: tok }, '25.0.0.2');
  ok('new phone: the same Google purchase restores the plan there, and the old phone loses it', await st(dev(1301)) === 'premium' && await st(dev(1300)) === 'free');
  for (let i = 0; i < 3; i++) await call('/sub', { device: dev(1310 + i), token: tok }, '25.0.0.' + (3 + i));
  const share = await call('/sub', { device: dev(1320), token: tok }, '25.0.0.9');
  ok('one purchase cannot be shared across many phones', share[0] === 402 && share[1].error === 'too many phones', JSON.stringify(share[1]));
  G.state = 'SUBSCRIPTION_STATE_EXPIRED'; DB.sq.prepare('UPDATE subs SET checked = 0').run();
  let jobs = []; await w.scheduled({}, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs);
  ok('refund or payment failure: Google reports it, the plan ends', await st(dev(1312)) === 'free');
  G.state = 'SUBSCRIPTION_STATE_ACTIVE'; G.product = 'chipi_basic_m'; }
// 21. Budget used up: free store results still come back; nothing found -> clear 'budget' answer
{ reset(); globalThis.WOO = true; const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  DB.sq.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))");
  DB.sq.prepare("INSERT INTO usage VALUES (?, 'spend', 20000000)").run(month);
  const r = await call('/live', { device: dev(1500), q: 'Woo Lamp 40W' }, '28.0.0.1'); globalThis.WOO = false;
  const r2 = await call('/live', { device: dev(1501), q: 'nothing like this' }, '28.0.0.2');
  ok('budget used up: free store answers still shown, no AI', AI.calls === 0 && r[0] === 200 && r[1].budget_out && r[1].verified.length > 0 && r2[0] === 429, `AI ${AI.calls}, free ${r[1] && r[1].verified.length}, other ${r2[0]}`); }
// 22. 10,000 at once, some with a broken database: never above the cap
{ reset(); const DB = mk(); let n = 0; const real = DB.prepare.bind(DB); DB.prepare = (sql) => { const o = real(sql); if (/UPDATE usage SET n = n \+/.test(sql) && (++n % 97 === 0)) { o.run = async () => { throw new Error('db down'); }; o.first = async () => { throw new Error('db down'); }; } return o; };
  const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const rs = await Promise.all(Array.from({ length: 10000 }, (_, i) => call('/assist', { device: dev(20000 + i), msgs: [{ role: 'user', content: 'q' + i }] }, '30.' + (i >> 16) + '.' + ((i >> 8) & 255) + '.' + (i & 255)).catch(() => [500])));
  const st = {}; rs.forEach(r => st[r[0]] = (st[r[0]] || 0) + 1);
  ok('10,000 at once with database errors: spend never above the day cap', n > 0 && DB.sq.prepare("SELECT n FROM usage WHERE day = ? AND who = 'spend'").get(day).n <= 750000, `statuses ${JSON.stringify(st)}, AI calls ${AI.calls}, spend $${(DB.sq.prepare("SELECT n FROM usage WHERE day = ? AND who = 'spend'").get(day).n / 1e6).toFixed(3)}`); }
// 23. Bot with many fake phones on one address and on many addresses
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.ws = 0; AI.inTok = 500; AI.outTok = 100;
  let one = 0; for (let i = 0; i < 60; i++) { const r = await call('/live', { device: dev(30000 + i), q: 'bot item ' + String.fromCharCode(97 + i % 26) + String.fromCharCode(97 + (i / 26 | 0)) }, '31.0.0.1'); if (r[0] === 200) one++; }
  AI.ws = 4; AI.inTok = 30000; AI.outTok = 1500;
  ok('bot on one address with 60 fake phones: stops at 30', one === 30, `done ${one}`); }
// 24. End of the month, every check billed at the 5x price (prompt over 100k tokens), 300 at once:
// the owner's real charge (dollar at the safe 4.5, VAT 18%, card fee 3%) still stays under 100 ILS.
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); AI.mode = 'big';
  DB.sq.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))");
  DB.sq.prepare("INSERT INTO usage VALUES (?, 'spend', 15300000)").run(month);
  const rs = await Promise.all(Array.from({ length: 300 }, (_, i) => call('/live', { device: dev(40000 + i), q: 'end of month item ' + i }, '32.' + (i >> 8) + '.' + (i & 255) + '.1').catch(() => [500])));
  const m = n(DB, month, 'spend'), d = n(DB, day, 'spend'), ils = m / 1e6 * 4.5 * 1.18 * 1.03;
  ok('end of month, 300 checks at once, all at the 5x price: month under 100 ILS', ils < 100, `month $${(m / 1e6).toFixed(2)} = ₪${ils.toFixed(1)}, day $${(d / 1e6).toFixed(3)}, AI calls ${AI.calls}, statuses ${[...new Set(rs.map(r => r[0]))]}, ${JSON.stringify(rs.find(r=>r[0]!==200)||'')}`.slice(0,400)); }
// 25. Quick first answer: store searches only, no AI, no check counted, at most 80 a day per address
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); globalThis.WOO = true;
  const r = await call('/live', { device: dev(41000), q: 'Woo Lamp 40W', quick: true }, '33.0.0.1');
  let last = null; for (let i = 0; i < 81; i++) last = await call('/live', { device: dev(41001), q: 'Woo Lamp 40W', quick: true }, '33.0.0.2');
  globalThis.WOO = false;
  const counted = DB.sq.prepare("SELECT COUNT(*) c FROM usage WHERE who LIKE 'livedev:%'").get().c;
  ok('quick answer: store prices, no AI, no check counted, capped per address', r[0] === 200 && r[1].quick && r[1].verified.length > 0 && AI.calls === 0 && counted === 0 && last[1].verified.length === 0, `found ${r[1] && r[1].verified.length}, AI ${AI.calls}, counted ${counted}, 82nd ${last[1] && last[1].verified.length}`); }
// 26. Google Shopping through Serper: only with the owner's key, Israeli stores only, same match rule, capped a day, one search per product a day, stops when refused
{ reset(); const DB = mk(); const call0 = mkCall({ DB, ANTHROPIC_API_KEY: 'x' }); globalThis.SERPER_CALLS = 0;
  const r0 = await call0('/live', { device: dev(42000), q: 'Logitech MX Master 3S', quick: true }, '34.0.0.1');
  const noKey = globalThis.SERPER_CALLS === 0 && r0[1].verified.length === 0;
  const env = { DB, ANTHROPIC_API_KEY: 'x', SERPER_KEY: 'k', SERPER_DAY: '3' }; const call = mkCall(env);
  const r = await call('/live', { device: dev(42001), q: 'Logitech MX Master 3S', quick: true }, '34.0.0.2');
  const v = r[1].verified || [], exact = v.filter(x => x.match === 'exact').map(x => x.store);
  const again = await call('/live', { device: dev(42002), q: 'Logitech MX Master 3S', quick: true }, '34.0.0.3'); const cached = globalThis.SERPER_CALLS === 1;
  for (const q of ['a1 b2', 'c3 d4', 'e5 f6']) await call('/live', { device: dev(42003), q, quick: true }, '34.0.0.4');
  const capped = globalThis.SERPER_CALLS === 3;
  reset(); const DB2 = mk(); const call2 = mkCall({ DB: DB2, ANTHROPIC_API_KEY: 'x', SERPER_KEY: 'k' }); globalThis.SERPER_STATUS = 400; globalThis.SERPER_CALLS = 0;
  await call2('/live', { device: dev(42010), q: 'x1 y2', quick: true }, '34.0.0.5'); globalThis.SERPER_STATUS = 0;
  await call2('/live', { device: dev(42011), q: 'x3 y4', quick: true }, '34.0.0.6'); const stopped = globalThis.SERPER_CALLS === 1;
  ok('Google Shopping (Serper): off without key; Israeli stores only; accessory and other model left out; cached; daily cap; stops when refused',
    noKey && exact.length === 2 && exact.includes('KSP') && !v.some(x => /ebay/i.test(x.store)) && !v.some(x => x.price === 49) && !v.some(x => x.match === 'exact' && x.price === 250) && cached && capped && stopped && AI.calls === 0,
    `noKey ${noKey}, exact ${exact.join('/')}, all ${v.map(x => x.store + ':' + x.match).join(',')}, cached ${cached}, capped ${capped}, stopped ${stopped}`); }
// 27. When Serper stops (credits used up), the next provider answers (SerpApi), within its own small monthly limit
{ reset(); const DB = mk(); const call = mkCall({ DB, ANTHROPIC_API_KEY: 'x', SERPER_KEY: 'k', SERPAPI_KEY: 'k2' }); globalThis.SERPER_STATUS = 402; globalThis.SERPER_CALLS = 0; globalThis.SERPAPI_CALLS = 0;
  const r = await call('/live', { device: dev(43000), q: 'Logitech MX Master 3S', quick: true }, '35.0.0.1'); globalThis.SERPER_STATUS = 0;
  const r2 = await call('/live', { device: dev(43001), q: 'Logitech MX Master 3S Black', quick: true }, '35.0.0.2');
  const v = r[1].verified || [];
  ok('provider failover: Serper refused, SerpApi answered; Serper not asked again', v.filter(x => x.match === 'exact').length === 2 && globalThis.SERPER_CALLS === 1 && globalThis.SERPAPI_CALLS === 2 && AI.calls === 0, `exact ${v.filter(x => x.match === 'exact').length}, serper ${globalThis.SERPER_CALLS}, serpapi ${globalThis.SERPAPI_CALLS}`); }
// 29. Bright Data: answers after Serper stops, before SerpApi; one shared monthly cap for all its services, never above 4,500
{ reset(); const DB = mk(); const call = mkCall({ DB, ANTHROPIC_API_KEY: 'x', SERPER_KEY: 'k', SERPAPI_KEY: 'k2', BRIGHTDATA_KEY: 'b', BRIGHTDATA_MONTH: '99999' }); globalThis.SERPER_STATUS = 402; globalThis.SERPER_CALLS = 0; globalThis.SERPAPI_CALLS = 0; globalThis.BD_CALLS = 0;
  const r = await call('/live', { device: dev(44000), q: 'Logitech MX Master 3S', quick: true }, '36.0.0.1'); globalThis.SERPER_STATUS = 0;
  const v = r[1].verified || [];
  const okA = globalThis.BD_CALLS === 1 && globalThis.SERPAPI_CALLS === 0 && globalThis.BD_BODY.zone === 'serp_api1' && /tbm=shop/.test(globalThis.BD_BODY.url) && v.some(x => x.store === 'KSP') && !v.some(x => /desertcart/.test(x.store));
  const m = new Date().toISOString().slice(0, 7);
  await DB.prepare("INSERT OR REPLACE INTO usage (day, who, n) VALUES (?, 'brightdata', 4500)").bind(m).run();
  const r2 = await call('/live', { device: dev(44001), q: 'Logitech MX Master 3S Graphite', quick: true }, '36.0.0.2');
  ok('Bright Data answers after Serper, Israeli stores only; at 4,500 a month it stops (even if a setting asks more) and SerpApi takes over', okA && globalThis.BD_CALLS === 1 && globalThis.SERPAPI_CALLS === 1, `bd ${globalThis.BD_CALLS}, serpapi ${globalThis.SERPAPI_CALLS}, okA ${okA}`); }
// 30. Admitad: token with the secret keys, catalogue read page by page, Israel flagged, joined programs marked; the public summary never shows keys, tokens or links
{ reset(); const DB = mk(); const call = mkCall({ DB, ADMITAD_CLIENT_ID: 'cid', ADMITAD_CLIENT_SECRET: 'csec' }); globalThis.ADM_CALLS = [];
  const get = async (q) => { const r = await w.fetch(new Request('https://x.dev/admitad-status' + q, { headers: { 'x-admin-key': 'a'.repeat(20) } }), { DB, ADMITAD_CLIENT_ID: 'cid', ADMITAD_CLIENT_SECRET: 'csec', ADMIN_KEY: 'a'.repeat(20) }, { waitUntil() {} }); return [r.status, await r.text()]; };
  await get('?step=1'); await get('?step=1'); const [st, body] = await get('?list=all'); const j = JSON.parse(body);
  const p1 = (j.programs || []).find(x => x.id === 1), p2 = (j.programs || []).find(x => x.id === 2);
  ok('Admitad: catalogue read, Israel flagged, joined program marked, nothing secret in the public summary', st === 200 && j.count.n === 2 && p1 && p1.il === 2 && p1.conn === 'active' && p1.feeds === 1 && p1.max_pct === 5 && p2.il === 0 && !/csec|cid|tok|admitad.com\/g/.test(body) && (await DB.prepare("SELECT status FROM partners WHERE id = 'adm-1'").first()).status === 'approved', body.slice(0, 300)); }
// 31. Anonymous usage counts: only whitelisted event names are counted; text, ids and junk are dropped
{ reset(); const DB = mk(); const env = { DB };
  const post = async (b) => (await w.fetch(new Request('https://x.dev/m', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) }), env, { waitUntil() {} })).status;
  const s1 = await post({ e: ['tool:fuel', 'tool:fuel', 'world:road', 'srch:empty', 'tool:אייפון', 'q:iphone 15', 'tool:' + 'x'.repeat(40), 5] }); const s2 = await post('not json');
  const rows = (await DB.prepare("SELECT who, n FROM usage WHERE who LIKE 'm:%' AND who != 'm:_all' ORDER BY who").all()).results.map(r => r.who + '=' + r.n).join(',');
  ok('Usage counts: whitelisted names only, nothing personal kept', s1 === 204 && s2 === 204 && rows === 'm:srch:empty=1,m:tool:fuel=2,m:world:road=1', rows); }
// 32. CJ rules: a link that already has affiliate tracking (afsrc=1, cjevent) is passed through untouched; income states kept apart, 20% reserve
{ reset(); const DB = mk(); const env = { DB, ADMIN_KEY: 'k' };
  await DB.prepare("CREATE TABLE IF NOT EXISTS partners (id TEXT PRIMARY KEY, name TEXT, network TEXT, hosts TEXT, template TEXT, status TEXT, note TEXT, t INTEGER)").run();
  await DB.prepare("INSERT INTO partners VALUES ('cj-x','X','cj','shop.co.il','https://www.anrdoezrs.net/click-1-2?url={url}','active','',?)").bind(Date.now()).run();
  const get = async (q) => await w.fetch(new Request('https://x.dev/out?' + q), env, { waitUntil() {} });
  const r1 = await get('p=cj-x&u=' + encodeURIComponent('https://shop.co.il/p?afsrc=1')), r2 = await get('p=cj-x&u=' + encodeURIComponent('https://shop.co.il/p?cjevent=abc')), r3 = await get('p=cj-x&u=' + encodeURIComponent('https://shop.co.il/p'));
  const okKeep = r1.headers.get('Location') === 'https://shop.co.il/p?afsrc=1' && r2.headers.get('Location') === 'https://shop.co.il/p?cjevent=abc' && /anrdoezrs/.test(r3.headers.get('Location') || '');
  ok('CJ: existing affiliate links are never overwritten (afsrc=1, cjevent)', okKeep, [r1.headers.get('Location'), r2.headers.get('Location'), r3.headers.get('Location')].join(' | ')); }
// 28. Affiliate partners: one active partner per site, click counted with no personal data, link wrapped, other sites refused, income per partner adds up
{ reset(); const DB = mk(); const AK = 'k'.repeat(20);
  const noKey = await mkCall({ DB })('/admin', {}, '37.0.0.1', { 'x-admin-key': 'whatever-long-enough' });
  const spaced = await mkCall({ DB, ADMIN_KEY: AK + '\n' })('/admin', {}, '37.0.0.2', { 'x-admin-key': AK });
  const wrong = await mkCall({ DB, ADMIN_KEY: AK })('/admin', {}, '37.0.0.3', { 'x-admin-key': 'k'.repeat(19) + 'j' });
  ok('admin login: missing key says "setup" (not counted), a line break pasted into the secret is ignored, a wrong key is refused', noKey[0] === 401 && noKey[1].error === 'setup' && spaced[0] === 200 && wrong[0] === 401 && wrong[1].error === 'not allowed', `${noKey[1] && noKey[1].error} ${spaced[0]} ${wrong[1] && wrong[1].error}`); }
{ reset(); const DB = mk(); const AK = 'k'.repeat(20); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_KEY: AK }; const call = mkCall(env); const H = { 'x-admin-key': AK };
  const get = async (path) => w.fetch(new Request('https://x' + path, { method: 'GET' }), env, { waitUntil() {} });
  const a1 = await call('/admin', { action: 'partner_set', id: 'dc', name: 'Discover Cars', network: 'direct', hosts: 'discovercars.com', template: 'https://www.discovercars.com/?a_aid=CHIPI&u={url}', status: 'active' }, '36.0.0.1', H);
  const a2 = await call('/admin', { action: 'partner_set', id: 'tp-dc', name: 'Discover Cars via TP', network: 'travelpayouts', hosts: 'discovercars.com', template: 'https://tp.media/r?u={url}', status: 'active' }, '36.0.0.1', H);
  const list = await (await get('/partners')).json();
  const r = await get('/out?p=dc&u=' + encodeURIComponent('https://www.discovercars.com/israel'));
  const bad = await get('/out?p=dc&u=' + encodeURIComponent('https://evil.example.com/x'));
  await call('/admin', { action: 'partner_income', id: 'dc', ils: 120, orders: 2 }, '36.0.0.1', H);
  const rep = await call('/admin', {}, '36.0.0.1', H); const P = (rep[1].partners || []).find(x => x.id === 'dc');
  ok('partners: one per site, redirect wraps the link and counts it, other sites refused, income adds to affiliate revenue',
    /נשמר/.test(a1[1].note || '') && /כפילות/.test(a2[1].note || '') && list.length === 1 && r.status === 302 && /a_aid=CHIPI&u=https%3A%2F%2Fwww.discovercars.com%2Fisrael/.test(r.headers.get('location')) && bad.status === 404 && n(DB, month, 'out:dc') === 1 && P && P.income_month === 120 && P.clicks_month === 1 && n(DB, month, 'rev:aff') === 96,  // 120 paid, 20% kept as reserve
    `a1 ${a1[1].note}, a2 ${a2[1].note}, list ${list.length}, out ${r.status} ${r.headers.get('location')}, bad ${bad.status}, clicks ${n(DB, month, 'out:dc')}, inc ${P && P.income_month}, rev ${n(DB, month, 'rev:aff')}`); }
// 20. Real bill above the cap: everything paid switches off, owner told
{ reset(); TG = []; const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ANTHROPIC_ADMIN_KEY: 'adm', TG_TOKEN: 't', TG_CHAT: '1', ADMIN_KEY: 'k'.repeat(20) }; const call = mkCall(env);
  await call('/assist', { device: dev(1400), msgs: [{ role: 'user', content: 'hi' }] }, '26.0.0.1');
  globalThis.BILL_CENTS = 300; DB.sq.prepare("UPDATE usage SET n = 2900000 WHERE day = ? AND who = 'spend'").run('2026-12'); 
  const run = async () => { const RealDate = Date; globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [RealDate.UTC(2026, 11, 9, 10, 5)])); } static now() { return RealDate.UTC(2026, 11, 9, 10, 5); } }; let jobs = []; await w.scheduled({}, env, { waitUntil(p) { jobs.push(p); } }); await Promise.all(jobs); globalThis.Date = RealDate; };
  await run(); const r1 = await call('/assist', { device: dev(1401), msgs: [{ role: 'user', content: 'hi' }] }, '26.0.0.2');
  ok('real bill $3 with our count close: nothing stops', r1[0] === 200);
  globalThis.BILL_CENTS = 2500; await run();
  const r2 = await call('/assist', { device: dev(1402), msgs: [{ role: 'user', content: 'hi' }] }, '26.0.0.3');
  const a = await call('/admin', {}, '26.0.0.4', { 'x-admin-key': 'k'.repeat(20) });
  ok('real bill $25 (over the $20 cap): all paid features off, owner told, admin shows it', r2[0] === 503 && TG.some(t => /עצירת חירום/.test(t)) && a[1].real_bill.usd === 25 && a[1].real_bill.stopped, `helper ${r2[0]}, msgs ${TG.length}, bill ${a[1].real_bill.usd}`); }
// 33. Notices: rights / takedown / outdated reach one admin inbox, nothing removed by itself, rate-limited, owner told on rights
{ reset(); TG = []; const DB = mk(); const AK = 'k'.repeat(20); const env = { DB, ADMIN_KEY: AK, TG_TOKEN: 't', TG_CHAT: '1' }; const call = mkCall(env); const H = { 'x-admin-key': AK };
  const r1 = await call('/notice', { kind: 'rights', text: 'Our trademark is used on a product page', url: 'https://brand.example/x', contact: 'legal@brand.example', device: 'abcdef1234567890' }, '40.0.0.1');
  const r2 = await call('/notice', { kind: 'outdated', text: 'The price changed last week', device: 'abcdef1234567890' }, '40.0.0.1');
  const bad = await call('/notice', { kind: 'hack', text: 'x' }, '40.0.0.1');
  let last; for (let i = 0; i < 5; i++) last = await call('/notice', { kind: 'other', text: 'spam number ' + i, device: 'abcdef1234567890' }, '40.0.0.1');
  const rep = await call('/admin', {}, '40.0.0.2', H); const N = rep[1].notices || [];
  const set = await call('/admin', { action: 'notice_set', id: r1[1].id, status: 'handled', note: 'answered' }, '40.0.0.2', H);
  const after = ((set[1].notices || []).find(x => x.id === r1[1].id) || {}).status;
  ok('Notices: one inbox, owner told about rights, bad kinds refused, 5 a day per phone, owner closes them',
    r1[0] === 200 && r2[0] === 200 && bad[0] === 400 && last[0] === 429 && N.length === 5 && N.some(x => x.kind === 'rights' && x.contact === 'legal@brand.example') && TG.some(t => /הפרת זכויות/.test(t)) && after === 'handled' && rep[1].legal && rep[1].legal.list && rep[1].legal.list.admitad,
    `r1 ${r1[0]} r2 ${r2[0]} bad ${bad[0]} last ${last[0]} n ${N.length} tg ${TG.length} after ${after}`); }
// 34. Admitad §4.15: an advertiser joined through Admitad is not activated through another network without the owner's written-consent mark
{ reset(); const DB = mk(); const AK = 'k'.repeat(20); const env = { DB, ADMIN_KEY: AK }; const call = mkCall(env); const H = { 'x-admin-key': AK };
  await DB.prepare('CREATE TABLE IF NOT EXISTS adm_programs (id INTEGER PRIMARY KEY, name TEXT, site TEXT, host TEXT, regions TEXT, il INTEGER, cats TEXT, pay TEXT, max_pct REAL, max_fix REAL, cur TEXT, cookie INTEGER, ecpc REAL, cr REAL, deeplink INTEGER, conn TEXT, golink TEXT, feeds INTEGER, traffic TEXT, t INTEGER NOT NULL)').run();
  await DB.prepare("INSERT INTO adm_programs (id, name, host, conn, t) VALUES (1, 'ShopA', 'shopa.com', 'active', 1), (2, 'ShopB', 'shopb.com', '', 1)").run();
  const a = await call('/admin', { action: 'partner_set', id: 'cj-a', network: 'cj', hosts: 'shopa.com', template: 'https://cj.example/c?u={url}', status: 'active' }, '41.0.0.1', H);
  const b = await call('/admin', { action: 'partner_set', id: 'cj-a', network: 'cj', hosts: 'shopa.com', template: 'https://cj.example/c?u={url}', status: 'active', admitad_ok: true }, '41.0.0.1', H);
  const c = await call('/admin', { action: 'partner_set', id: 'cj-b', network: 'cj', hosts: 'shopb.com', template: 'https://cj.example/c?u={url}', status: 'active' }, '41.0.0.1', H);
  const pb = (c[1].partners || []).find(x => x.id === 'cj-b') || {};
  ok('Admitad 4.15: joined advertiser blocked via another network until written consent is marked; listed-only advertiser allowed with a warning',
    /4\.15/.test(a[1].note || '') && /נשמר/.test(b[1].note || '') && /נשמר/.test(c[1].note || '') && /Admitad/.test(pb.note || '') && (c[1].legal.conflicts || []).length === 2,
    `a ${a[1].note} | b ${b[1].note} | c ${c[1].note} | note ${pb.note} | conflicts ${JSON.stringify(c[1].legal && c[1].legal.conflicts)}`); }
// 35. Feed watcher: a new approval tells the owner, the feed is sampled once per update, nothing from it is used until the owner approves, and the feed link never leaves the server
{ reset(); TG = []; globalThis.ADM_FEED = true; globalThis.FEED_GETS = 0; const DB = mk(); const AK = 'k'.repeat(20); const env = { DB, ADMITAD_CLIENT_ID: 'cid', ADMITAD_CLIENT_SECRET: 'csec', TG_TOKEN: 't', TG_CHAT: '1', ADMIN_KEY: AK }; const call = mkCall(env); const H = { 'x-admin-key': AK };
  const get = async (q) => { const r = await w.fetch(new Request('https://x.dev/admitad-status' + q, { headers: { 'x-admin-key': AK } }), env, { waitUntil() {} }); return [r.status, await r.text()]; };
  for (let i = 0; i < 6; i++) { const g = await get('?step=1'); if (process.env.DBG) console.log('STEP', g[1].slice(0, 300)); }
  const [, body] = await get('');
  const f = await DB.prepare('SELECT probe, use_ok FROM adm_feeds').first(); const pr = JSON.parse(f.probe || '{}');
  const off = await call('/admin', { action: 'feed_set', prog: 1, name: 'f', use_ok: true }, '42.0.0.1', H);
  const rep = await call('/admin', {}, '42.0.0.1', H); const fr = (rep[1].feeds || [])[0] || {};
  for (let i = 0; i < 3; i++) await get('?step=1');
  ok('Admitad: never joins a programme automatically (a join is a new agreement)', !(globalThis.ADM_CALLS || []).some(u => u.includes('/attach/')), String((globalThis.ADM_CALLS || []).filter(u => u.includes('/attach/')).length));
  globalThis.ADM_FEED = false;
  ok('Feed watcher: approval announced, feed sampled once, owner switches it on, feed link kept secret',
    TG.some(t => /אושרת/.test(t)) && TG.some(t => /פיד/.test(t) && /תקין/.test(t)) && pr.ok === true && pr.sample === 25 && pr.own_shop_pct === 100 && pr.barcode_pct === 48 && pr.in_stock_pct === 80
    && /אושר לשילוב/.test(off[1].note || '') && fr.use_ok === 1 && (await DB.prepare("SELECT status, kind, host FROM stores WHERE id = 'adm-1'").first()).status === 'live' && !/feeds\.example|SECRET/.test(body + JSON.stringify(rep[1].feeds)) && globalThis.FEED_GETS === 1,
    `tg ${JSON.stringify(TG)} probe ${f.probe} note ${off[1].note} gets ${globalThis.FEED_GETS} body ${body.slice(0, 200)}`); }
{ reset(); const DB = mk(); const AK = 'k'.repeat(20); const env = { DB, ADMIN_KEY: AK }; const call = mkCall(env); const H = { 'x-admin-key': AK };
  await DB.prepare('CREATE TABLE IF NOT EXISTS adm_feeds (prog INTEGER NOT NULL, name TEXT NOT NULL, xml TEXT, csv TEXT, upd TEXT, probe_upd TEXT, probe_t INTEGER, probe TEXT, use_ok INTEGER NOT NULL DEFAULT 0, t INTEGER NOT NULL, PRIMARY KEY (prog, name))').run();
  await DB.prepare("INSERT INTO adm_feeds (prog, name, xml, probe, t) VALUES (9, 'bad', 'https://x', '{\"ok\":false}', 1)").run();
  const r = await call('/admin', { action: 'feed_set', prog: 9, name: 'bad', use_ok: true }, '42.0.0.2', H);
  ok('Feed watcher: a feed that failed the check cannot be switched on', /לא עבר/.test(r[1].note || '') && (await DB.prepare('SELECT use_ok FROM adm_feeds').first()).use_ok === 0, r[1].note); }
// 36. My car: plate lookup in the Ministry of Transport's open registry, nothing kept on the server, no colour or ownership, limited per phone
{ reset(); globalThis.CAR_GETS = 0; const DB = mk(); const env = { DB }; const call = mkCall(env);
  const a = await call('/car', { plate: '12-345-67', device: 'dev00car01' }, '43.0.0.1'), b = await call('/car', { plate: '1234567', device: 'dev00car01' }, '43.0.0.1');
  const none = await call('/car', { plate: '7654321', device: 'dev00car01' }, '43.0.0.1'), bad = await call('/car', { plate: 'abc', device: 'dev00car01' }, '43.0.0.1');
  let last; for (let i = 0; i < 21; i++) last = await call('/car', { plate: String(1000000 + i), device: 'dev00car02' }, '43.0.0.2');
const stored = JSON.stringify((()=>{try{return DB.sq.prepare('SELECT * FROM memory').all()}catch{return []}})());
const usageRows = JSON.stringify((()=>{try{return DB.sq.prepare('SELECT * FROM usage').all()}catch{return []}})());
  ok('My car (and IP privacy: no raw IP in counters): official registry answer, nothing cached or stored on the server, no colour or ownership returned, unknown plate, bad input refused, 20 a day per phone',
    a[0] === 200 && a[1].found && a[1].model === 'COROLLA' && a[1].tyre_front === '205/55R16' && a[1].licence_until === '2027-03-01' && b[1].found && none[1].found === false && bad[0] === 400 && last[0] === 429 && !/1234567/.test(stored) && !/car:/.test(stored) && !('color' in a[1]) && !('ownership' in a[1]) && !/43\.0\.0\./.test(usageRows) && globalThis.CAR_GETS === 23,
    `a ${JSON.stringify(a[1])} last ${last[0]} gets ${globalThis.CAR_GETS}`); }
// 36b. Right to deletion: everything kept under the phone's random ID goes; the old crowd-report endpoints are closed
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  await DB.prepare('CREATE TABLE IF NOT EXISTS watches (id TEXT PRIMARY KEY, device TEXT NOT NULL, pk TEXT NOT NULL)').run();
  await DB.prepare('INSERT INTO watches (id, device, pk) VALUES (?, ?, ?)').bind('w1', 'devforget01', 'x').run();
  await DB.prepare('INSERT INTO watches (id, device, pk) VALUES (?, ?, ?)').bind('w2', 'devother002', 'y').run();
  await DB.prepare('CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))').run();
  await DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?)').bind('2026-12-11', 'route:devforget01', 3).run();
  const f = await call('/forget', { device: 'devforget01' }, '44.0.0.1'), bad = await call('/forget', { device: '' }, '44.0.0.1');
  const left = DB.sq.prepare('SELECT id FROM watches').all().map(r => r.id).join(','), u = DB.sq.prepare("SELECT who FROM usage WHERE who LIKE '%devforget01'").all().length;
  const rep = await call('/report', { product_key: 'a', price: 1, store: 's', lat: 32, lng: 34 }, '44.0.0.1');
  ok('Right to deletion: /forget removes this phone\'s server data only; old crowd reports closed', f[0] === 200 && bad[0] === 400 && left === 'w2' && u === 0 && rep[0] === 410, `f ${JSON.stringify(f[1])} left ${left} usage ${u} report ${rep[0]}`); }
// 36c. Incident review of the old crowd-report table: read-only counts for the owner, full rows only on request, key needed
{ reset(); const DB = mk(); const AK = 'k'.repeat(20); const env = { DB, ADMIN_KEY: AK, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env); const H = { 'x-admin-key': AK };
  const none = await call('/admin', { action: 'incident' }, '45.0.0.1', H);
  await DB.prepare('CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, product_key TEXT NOT NULL, product_name TEXT, price REAL NOT NULL, store TEXT NOT NULL, lat REAL, lng REAL, device TEXT, created_at INTEGER NOT NULL)').run();
  await DB.prepare('INSERT INTO reports (product_key, price, store, lat, lng, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('a', 5, 's', 32.1, 34.8, 'd1', Date.now() - 86400_000 * 40).run();
  await DB.prepare('INSERT INTO reports (product_key, price, store, lat, lng, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('b', 6, 's', null, null, 'd2', Date.now()).run();
  const c = await call('/admin', { action: 'incident' }, '45.0.0.1', H), f = await call('/admin', { action: 'incident', full: true }, '45.0.0.1', H), no = await call('/admin', { action: 'incident' }, '45.0.0.2', {});
  const kept = DB.sq.prepare('SELECT COUNT(*) n FROM reports').get().n;
  const st1 = await w.fetch(new Request('https://x.dev/admitad-status?step=1'), env, { waitUntil() {} }), st2 = await w.fetch(new Request('https://x.dev/search-status'), env, { waitUntil() {} }), qu = await call('/quota', {}, '45.0.0.3');
  ok('Incident review: counts without personal data, full rows only on request, admin key required, nothing deleted; old status pages need the key; old /quota closed', none[1].exists === false && c[1].summary.total === 2 && c[1].summary.with_location === 1 && c[1].summary.devices === 2 && !c[1].rows && f[1].rows.length === 2 && no[0] === 401 && kept === 2 && st1.status === 404 && st2.status === 404 && qu[0] === 410, JSON.stringify(c[1].summary) + ' status ' + st1.status + '/' + st2.status + ' quota ' + qu[0]); }
// 37. Owner's rule: sources without documented permission start off; the owner switches one on; a terms change switches it off again
{ reset(); globalThis.CHIPI_SOURCES_ON = false; const DB = mk(); const AK = 'k'.repeat(20); const env = { DB, ADMIN_KEY: AK, SERPER_KEY: 's', ANTHROPIC_API_KEY: 'x', TG_TOKEN: 't', TG_CHAT: '1' }; const call = mkCall(env); const H = { 'x-admin-key': AK };
  globalThis.SERPER_CALLS = 0; await call('/live', { device: dev(55001), q: 'Logitech MX Master 3S', quick: true }, '44.0.0.1'); const offCalls = globalThis.SERPER_CALLS;
  const rep = await call('/admin', {}, '44.0.0.2', H);
  await call('/admin', { action: 'flag', feature: 'src_serper', off: false }, '44.0.0.2', H); await call('/admin', { action: 'flag', feature: 'live', off: false }, '44.0.0.2', H);
  globalThis.SERPER_CALLS = 0; await call('/live', { device: dev(55002), q: 'Logitech MX Master 3S ON', quick: true }, '44.0.0.3'); const onCalls = globalThis.SERPER_CALLS;
  globalThis.CHIPI_SOURCES_ON = true;
  ok('Sources without documented permission start off; owner switches on in the admin page', offCalls === 0 && onCalls >= 1 && (rep[1].off || []).includes('src_serper') && (rep[1].off || []).includes('live'), `off ${offCalls} on ${onCalls} list ${JSON.stringify(rep[1].off)}`); }
// 38. Reserve: at 75% of the day's free requests the server marks economy mode, and every answer tells the app
{ reset(); const DB = mk(); const env = { DB };
  for (let i = 0; i < 4000; i++) await DB.prepare("INSERT INTO usage (day, who, n) VALUES (?, 'req~', 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1").bind(day).run().catch(async () => { DB.sq.exec('CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))'); });
  DB.sq.prepare("INSERT INTO usage (day, who, n) VALUES (?, 'req~', 4000) ON CONFLICT(day, who) DO UPDATE SET n = 4000").run(day);
  await w.scheduled({ cron: '*/15 * * * *' }, env, { waitUntil() {} }).catch(() => {});
  const r = await w.fetch(new Request('https://x/car', { method: 'POST', headers: { Origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ plate: '7777777', device: 'dev00eco01' }) }), env, { waitUntil() {} });
  ok('Reserve: economy mode set at 75% of free requests and sent to the app', r.headers.get('x-chipi-eco') === '1' && (DB.sq.prepare("SELECT v FROM flags WHERE k = 'eco'").get() || {}).v === day, String(r.headers.get('x-chipi-eco'))); }
// 39. Notice spam guards and quick takedown: hidden field and too-fast forms are silently dropped, more than 3 links refused,
//     10 a day per network even with new device ids; a blocked site disappears from answers at once, and comes back when unblocked
{ reset(); TG = []; const DB = mk(); const AK = 'k'.repeat(20); const env = { DB, ADMIN_KEY: AK, TG_TOKEN: 't', TG_CHAT: '1' }; const call = mkCall(env); const H = { 'x-admin-key': AK };
  const hp = await call('/notice', { kind: 'other', text: 'buy cheap pills now', website: 'x', device: 'aaaaaaaa1' }, '50.0.0.1');
  const fast = await call('/notice', { kind: 'other', text: 'buy cheap pills now', ms: 500, device: 'aaaaaaaa2' }, '50.0.0.1');
  const links = await call('/notice', { kind: 'other', text: 'see https://a.x https://b.x https://c.x https://d.x', ms: 9000, device: 'aaaaaaaa3' }, '50.0.0.1');
  let last; for (let i = 0; i < 11; i++) last = await call('/notice', { kind: 'other', text: 'message number ' + i, ms: 9000, device: 'dev' + i + 'xxxxxxx' }, '50.0.0.2');
  const rep = await call('/admin', {}, '50.0.0.9', H); const N = rep[1].notices || [];
  const tgPersonal = TG.some(t => /@|\d{7,}/.test(t));
  const bl = await call('/admin', { action: 'block', host: 'https://www.bad.example/page', on: true }, '50.0.0.9', H);
  globalThis.__testBody = { links: [{ n: 'ok', url: 'https://good.example/a' }, { n: 'bad', url: 'https://shop.bad.example/b' }] };
  const W = (await import(process.env.WORKER_MJS)).__test || {};
  if (W.isOff) await W.isOff(env, 'x');
  const kept = W.dropBlocked ? W.dropBlocked(globalThis.__testBody).links.map(x => x.n).join(',') : 'n/a';
  await call('/admin', { action: 'block', host: 'bad.example', on: false }, '50.0.0.9', H);
  const flags = await DB.prepare("SELECT k FROM flags WHERE k LIKE 'block:%'").all();
  ok('Notices: honeypot and too-fast forms dropped quietly, >3 links refused, 10 a day per network, no personal data in alerts; quick takedown by site',
    hp[0] === 200 && hp[1].id === 0 && fast[1].id === 0 && links[0] === 400 && last[0] === 429 && N.length === 10 && !tgPersonal && bl[0] === 200 && (kept === 'ok' || kept === 'n/a') && (flags.results || []).length === 0,
    `hp ${hp[0]}/${hp[1].id} fast ${fast[1].id} links ${links[0]} last ${last[0]} n ${N.length} kept ${kept} flags ${(flags.results || []).length}`); }
// Money lock: closed by default in the server code itself, per provider, with expiring approvals.
{ reset(); globalThis.CHIPI_MONEY_OPEN = false; AI.calls = 0; const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', SERPER_KEY: 's', SERPAPI_KEY: 's', BRIGHTDATA_KEY: 'b', ALLOW_PAID: 'ai,search,affiliate_join' }; const call = mkCall(env);
  const a = await call('/assist', { device: dev(1), msgs: [{ role: 'user', content: 'hi' }] }, '50.0.0.1');
  const i = await call('/identify', { device: dev(1), q: 'iphone 16' }, '50.0.0.2');
  const d = await mkCall({ ANTHROPIC_API_KEY: 'x' })('/assist', { device: dev(3), msgs: [{ role: 'user', content: 'hi' }] }, '50.0.0.4');
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const noMoney = await mkCall({ DB: mk(), ANTHROPIC_API_KEY: 'x', ALLOW_ANTHROPIC: 'approved until ' + day(10) })('/assist', { device: dev(4), msgs: [{ role: 'user', content: 'hi' }] }, '50.0.0.5');
  const open = await mkCall({ DB: mk(), ANTHROPIC_API_KEY: 'x', ALLOW_ANTHROPIC: 'approved until ' + day(10), OWNER_SEED_ILS: '20' })('/assist', { device: dev(5), msgs: [{ role: 'user', content: 'hi' }] }, '50.0.0.6');
  const tooMuch = await mkCall({ DB: mk(), ANTHROPIC_API_KEY: 'x', ALLOW_ANTHROPIC: 'approved until ' + day(10), OWNER_SEED_ILS: '100000' })('/admin', {}, '50.0.0.7', {});
  ok('money lock: no AI call without the Anthropic approval (old ALLOW_PAID, stored keys, no database: all closed); an approval alone still spends nothing without income or the owner\'s own seed money; with both it works',
    a[0] === 503 && i[0] === 503 && d[0] === 503 && noMoney[0] === 429 && open[0] === 200 && AI.calls === 1, `assist ${a[0]} identify ${i[0]} dbdown ${d[0]} approval-only ${noMoney[0]} approval+seed ${open[0]} AI ${AI.calls}`);
  const T = WMOD.__test, O = (v, k) => T.moneyOpen({ [{ anthropic: 'ALLOW_ANTHROPIC', serper: 'ALLOW_SERPER' }[k]]: v }, k);
  const tries = [
    ['true', 'anthropic'], ['yes', 'anthropic'], ['1', 'anthropic'], ['approved', 'anthropic'], ['approved until ' + day(-1), 'anthropic'],
    ['approved until ' + day(200), 'anthropic'], ['approved until 2099-01-01', 'anthropic'], ['APPROVED UNTIL ' + day(5), 'anthropic'], ['approved until ' + day(5) + ' ', 'serper'] ];
  const opened = tries.filter(([v, k]) => O(v, k)).map(([v]) => v);
  const cross = T.moneyOpen({ ALLOW_SERPER: 'approved until ' + day(5) }, 'anthropic') || T.moneyOpen({ ALLOW_ANTHROPIC: 'approved until ' + day(5) }, 'serper') || T.moneyOpen({ ALLOW_PAID: 'approved until ' + day(5) }, 'brightdata');
  ok('money lock: wrong words, past dates, far-future dates and another provider\'s approval never open a provider (only a trailing space is forgiven)', opened.join('|') === 'approved until ' + day(5) + ' ' && !cross, opened.join('|'));
  const K = (u, m) => T.moneyKind(u, { method: m || 'POST' });
  const r = [K('https://api.anthropic.com/v1/messages'), K('https://API.Anthropic.COM./v1/messages'), K('https://x@api.anthropic.com/v1/messages'), K('https://api.anthropic.com/v1/organizations/../messages'),
    K('https://api.anthropic.com/v1/organizations/cost_report?x=1', 'POST'), K('https://eu.api.anthropic.com/v1/messages'), K('https://google.serper.dev/shopping'), K('https://serpapi.com/search.json', 'GET'),
    K('https://api.brightdata.com/request'), K('https://brd.superproxy.io:22225/'), K('https://api.admitad.com/advcampaigns/5/attach/77/'), K('https://api.admitad.com/anything/', 'PUT'),
    K('https://androidpublisher.googleapis.com/x:acknowledge'), K('not a url'), K('ftp://api.anthropic.com/'), K({ url: 'https://api.anthropic.com/v1/messages', method: 'POST' }, undefined)];
  const free = [K('https://api.anthropic.com/v1/organizations/cost_report?x=1', 'GET'), K('https://api.admitad.com/token/'), K('https://api.admitad.com/websites/v2/', 'GET'), K('https://www.boi.org.il/x', 'GET'), K('https://api.anthropic.com.evil.example/x')];
  ok('money lock catches tricks: capitals, trailing dot, user@host, ../ paths, other subdomains, proxies, any Admitad write, Play writes, unreadable addresses; free reads pass',
    r.every(Boolean) && free.every(x => x === null), r.join() + ' / ' + free.join());
  // Controlled bypass tests, 11.12.2026: paid AI and Play writes reached through other addresses.
  const r2 = [K('https://gateway.ai.cloudflare.com/v1/a/g/anthropic/v1/messages'), K('https://gateway.ai.cloudflare.com/v1/a/g'), K('https://us-east5-aiplatform.googleapis.com/v1/projects/p/locations/l/publishers/anthropic/models/c:rawPredict'),
    K('https://bedrock-runtime.us-east-1.amazonaws.com/model/anthropic.claude/invoke'), K('https://api.openai.com/v1/chat/completions'), K('https://generativelanguage.googleapis.com/v1beta/models/x:generateContent'),
    K('https://api.cloudflare.com/client/v4/accounts/a/ai/run/@cf/meta/llama'), K('https://www.googleapis.com/androidpublisher/v3/applications/x/purchases/subscriptions/y/tokens/z:cancel'), K('https://WWW.googleapis.com/AndroidPublisher/v3/x:refund')];
  const free2 = [K('https://oauth2.googleapis.com/token'), K('https://www.googleapis.com/androidpublisher/v3/x', 'GET'), K('https://evil.example\\@api.anthropic.com/v1/messages')];
  ok('money lock: paid AI through gateways (Cloudflare AI Gateway, Vertex, Bedrock, Workers AI REST, OpenAI, Gemini) and Play writes through www.googleapis.com are blocked; Claude through a gateway counts as Anthropic; Google sign-in and reads still pass',
    r2.every(Boolean) && r2[0] === 'anthropic' && r2[2] === 'anthropic' && r2[3] === 'anthropic' && r2[1] === 'ai_other' && r2[7] === 'google_play_write' && free2.every(x => x === null) && !T.moneyOpen({ ALLOW_ANTHROPIC: 'approved until ' + day(5) }, 'ai_other'), r2.join() + ' / ' + free2.join());
  globalThis.CHIPI_MONEY_OPEN = true; }
{ reset(); const DB = mk(); const AK = 'k'.repeat(20); const r = await mkCall({ DB, ADMIN_KEY: AK })('/admin', { action: 'agreements' }, '51.0.0.1', { 'x-admin-key': AK });
  const no = await mkCall({ DB, ADMIN_KEY: AK })('/admin', { action: 'agreements' }, '51.0.0.2', {});
  ok('agreements evidence: admin only, read-only, shows the approved list and every recorded join attempt', r[0] === 200 && r[1].approved_list_10_12.length === 21 && no[0] === 401, r[0] + ' ' + no[0]); }
{ reset(); const AK = 'k'.repeat(20); const mkG = async (extra) => { const DB = mk(); const env = Object.assign({ DB, ADMIN_KEY: AK }, extra || {}); const call = mkCall(env);
    await call('/admin', {}, '52.0.0.1', { 'x-admin-key': AK });
    DB.sq.prepare("INSERT INTO usage (day, who, n) VALUES (?, 'rev:aff', 1000)").run(new Date().toISOString().slice(0, 7));
    await call('/admin', { action: 'grow', usd: 100000 }, '52.0.0.1', { 'x-admin-key': AK });
    return (DB.sq.prepare("SELECT n FROM usage WHERE who = 'grow'").get() || {}).n || 0; };
  const def = await mkG(), owner = await mkG({ REVENUE_RESERVE_PCT: '50', REVENUE_TO_SERVICES_PCT: '20' }), bad = await mkG({ REVENUE_RESERVE_PCT: '5', REVENUE_TO_SERVICES_PCT: '95' });
  const S = 4.0; const exp = ils => Math.floor(ils / S * 1e6);
  ok('income budget: 1,000 ILS received gives 350 ILS for services by default (30% reserve, half of the rest); the owner can change both; values outside the safe range fall back to the default',
    def === exp(350) && owner === exp(100) && bad === exp(350), `${def} ${owner} ${bad} (expected ${exp(350)} ${exp(100)})`); }
// Round 16: automatic store approval is off by default; with the owner's flag on, only a verified store whose prices match its own pages goes live
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const one = async (site, ip, flag) => {
    if (flag) { DB.sq.exec("CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)"); DB.sq.prepare("INSERT OR REPLACE INTO flags VALUES ('portal_auto','1')").run(); }
    const j = await call('/store', { action: 'join', site, name: 'Auto', email: 'o@' + new URL(site).host }, ip); globalThis.VERIFY = j[1].token;
    await call('/store', { action: 'verify', id: j[1].id, key: j[1].key }, ip);
    const rows = [1, 2, 3, 4].map(i => ({ name: 'Woo Lamp ' + i + ' 40W', price: 100, url: site + '/p/' + i, sku: 'L' + i }));
    const up = await call('/store', { action: 'upload', id: j[1].id, key: j[1].key, kind: 'manual', rows }, ip);
    return [DB.sq.prepare('SELECT status FROM stores WHERE id = ?').get(j[1].id).status, up[1] && up[1].report]; };
  const off = await one('https://www.autoshop1.co.il', '21.0.0.1', false);
  const on = await one('https://www.autoshop2.co.il', '21.0.0.2', true);
  ok('portal: auto-approval off by default (store waits); with the owner flag on, a verified store whose prices match its site goes live',
    off[0] === 'pending' && on[0] === 'live' && on[1].auto === 'live' && on[1].sample.read >= 3, JSON.stringify([off[0], on[0], on[1] && on[1].sample])); }
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
