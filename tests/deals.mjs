import { DatabaseSync } from 'node:sqlite';
globalThis.CHIPI_SOURCES_ON = true; globalThis.CHIPI_MONEY_OPEN = true;   // tests exercise components that start switched off (portal sign-up, sources)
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
      usage: { input_tokens: body.tools ? (big ? 900000 : AI.inTok) : 2000, output_tokens: body.tools ? AI.outTok : 300, server_tool_use: { web_search_requests: body.tools ? Math.min(AI.ws, body.tools[0].max_uses) : 0 } } }), { status: 200 });
  }
  if (url.startsWith('https://api.telegram.org')) { TG.push(JSON.parse(init.body).text); return new Response('{"ok":true}'); }
  if (url.startsWith('https://oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'gtok', expires_in: 3600 }));
  if (url.includes('androidpublisher')) {
    if (url.includes(':acknowledge')) { G.ack++; return new Response('{}'); }
    if (url.includes('FAKE')) return new Response('{"error":{}}', { status: 404 });
    return new Response(JSON.stringify({ subscriptionState: G.state, acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', lineItems: [{ productId: G.product, expiryTime: new Date(Date.now() + 30 * 86400000).toISOString() }] }));
  }
  if (url.includes('boi.org.il/PublicApi/GetExchangeRates')) { if (globalThis.BOI_DOWN) throw new Error('down'); return new Response(JSON.stringify({ exchangeRates: ['USD:3.287:1', 'EUR:3.5733:1', 'GBP:4.2846:1', 'JPY:2.0381:100', 'CHF:4.1:1', 'CAD:2.3:1'].map(x => { const [key, r, u] = x.split(':'); return { key, currentExchangeRate: +r, unit: +u, lastUpdate: '2026-12-09T13:21:08Z' }; }) })); }
  if (url.includes('nominatim.openstreetmap.org/search')) { globalThis.NOM = (globalThis.NOM || 0) + 1; return new Response(JSON.stringify([{ lat: '31.0', lon: '35.0' }])); }
  if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
  if (url.endsWith('/chipi-verify.txt')) return globalThis.VERIFY ? new Response(globalThis.VERIFY) : new Response('', { status: 404 });
  if (url.includes('/wp-json/wc/store/v1/products')) { if (!globalThis.WOO) return new Response('<html>no</html>', { headers: { 'content-type': 'text/html' } });
    return new Response(JSON.stringify([{ name: 'Woo Lamp 40W', permalink: url.split('/wp-json')[0] + '/p/lamp', is_in_stock: true, is_purchasable: true, prices: { price: String(Math.round(5000 + Math.random() * 3000)), currency_code: 'ILS', currency_minor_unit: 2 } }]), { headers: { 'content-type': 'application/json' } }); }
  if (url.includes('blk.co.il')) return new Response('Forbidden', { status: 403 });
  PAGES++;
  return new Response(`<html><head><title>T</title><script type="application/ld+json">{"@type":"Product","name":"${pageName}","offers":{"price":"100","priceCurrency":"ILS","availability":"https://schema.org/InStock"}}</script></head><body>₪100 יבואן רשמי אחריות 2 שנים</body></html>`, { status: 200, headers: { 'content-type': 'text/html' } });
};
const WM = await import(process.env.WORKER_MJS || '/tmp/wt3/w.mjs'); const w = WM.default;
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
const reset = () => { AI.mode = 'ok'; AI.calls = 0; CACHE.clear(); };
const sub = (DB, device, plan = 'basic', yearly = 0) => { DB.sq.exec('CREATE TABLE IF NOT EXISTS subs (tok TEXT PRIMARY KEY, device TEXT NOT NULL, plan TEXT NOT NULL, yearly INTEGER NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL, test INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL, moves INTEGER NOT NULL DEFAULT 0, raw TEXT)'); DB.sq.prepare('INSERT INTO subs VALUES (?,?,?,?,?,?,0,?,0,NULL)').run('t' + device, device, plan, yearly, Date.now() + 86400000 * 20, 'ACTIVE', Date.now()); };

// Deals near me: only verified + approved businesses, only while running, with terms and an end date
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const j = await call('/store', { action: 'join', site: 'https://www.goodstore.co.il', name: 'חנות טובה', email: 'owner@goodstore.co.il', cat: 'food' }, '30.0.0.1');
  const id = j[1].id, key = j[1].key; globalThis.VERIFY = j[1].token;
  const in2 = new Date(Date.now() + 2 * 86400_000).toISOString();
  const d0 = await call('/store', { action: 'deal_add', id, key, kind: 'food', title: 'עסקית 49 ₪', terms: 'בימים א-ה 12:00-16:00, במקום בלבד', after: 49, before: 69, city: 'תל אביב', ends: in2 }, '30.0.0.1');
  ok('deals: not before the business is verified and approved', d0[0] === 403);
  await call('/store', { action: 'verify', id, key }, '30.0.0.1'); DB.sq.prepare("UPDATE stores SET status = 'live' WHERE id = ?").run(id);
  const bad1 = await call('/store', { action: 'deal_add', id, key, kind: 'food', title: 'x', terms: 'short', city: 'תל אביב', ends: in2 }, '30.0.0.1');
  const bad2 = await call('/store', { action: 'deal_add', id, key, kind: 'food', title: 'עסקית', terms: 'תנאים מלאים כאן', city: 'תל אביב', ends: new Date(Date.now() + 90 * 86400_000).toISOString() }, '30.0.0.1');
  const bad3 = await call('/store', { action: 'deal_add', id, key, kind: 'deal', title: 'מבצע', terms: 'תנאים מלאים כאן', before: 50, after: 60, city: 'תל אביב', ends: in2 }, '30.0.0.1');
  const bad4 = await call('/store', { action: 'deal_add', id, key, kind: 'deal', title: 'מבצע', terms: 'תנאים מלאים כאן', city: 'תל אביב', ends: in2, url: 'https://evil.example.com/x' }, '30.0.0.1');
  ok('deals: refused without terms, past 60 days, a "deal" price above the regular one, or a link off the business site', bad1[0] === 400 && bad2[0] === 400 && bad3[0] === 400 && bad4[0] === 400, [bad1[0], bad2[0], bad3[0], bad4[0]].join(','));
  const d1 = await call('/store', { action: 'deal_add', id, key, kind: 'food', title: 'עסקית 49 ₪', terms: 'בימים א-ה 12:00-16:00, במקום בלבד', after: 49, before: 69, city: 'תל אביב', ends: in2, code: 'CHIPI10' }, '30.0.0.1');
  const later = await call('/store', { action: 'deal_add', id, key, kind: 'surplus', title: 'מאפים בחצי מחיר', terms: 'מ־20:00 עד גמר המלאי', city: 'תל אביב', starts: new Date(Date.now() + 86400_000).toISOString(), ends: in2 }, '30.0.0.1');
  const pub = await call('/deals', {}, '30.0.0.9');
  ok('deals: a running deal is public with its terms, end and code; a future one is not shown yet', d1[0] === 200 && later[0] === 200 && pub[1].deals.length === 1 && pub[1].deals[0].terms && pub[1].deals[0].ends && pub[1].deals[0].code === 'CHIPI10', JSON.stringify(pub[1]).slice(0, 200));
  const go = await w.fetch(new Request('https://x/dgo?d=' + d1[1].id), env, { waitUntil() {} });
  const lst = await call('/store', { action: 'deal_list', id, key }, '30.0.0.1');
  ok('deals: a click goes to the business site and is counted for it', go.status === 302 && lst[1].deals.find(x => x.id === d1[1].id).clicks30 === 1);
  await call('/store', { action: 'deal_end', id, key, deal: d1[1].id }, '30.0.0.1');
  CACHE.clear(); const pub2 = await call('/deals', {}, '30.0.0.9');
  DB.sq.prepare("UPDATE stores SET status = 'paused' WHERE id = ?").run(id);
  ok('deals: an ended deal disappears; a paused business shows nothing', pub2[1].deals.length === 0);
}

// Deal reliability: big discounts wait for review, user reports from 2 phones on 2 networks hide a deal, admin decides
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x', ADMIN_TOKEN: 'adm' }; const call = mkCall(env);
  const j = await call('/store', { action: 'join', site: 'https://www.goodstore.co.il', name: 'חנות טובה', email: 'owner@goodstore.co.il', cat: 'food' }, '31.0.0.1');
  const id = j[1].id, key = j[1].key; globalThis.VERIFY = j[1].token;
  await call('/store', { action: 'verify', id, key }, '31.0.0.1'); DB.sq.prepare("UPDATE stores SET status = 'live' WHERE id = ?").run(id);
  const in2 = new Date(Date.now() + 2 * 86400_000).toISOString();
  const big = await call('/store', { action: 'deal_add', id, key, kind: 'deal', title: 'ענק', terms: 'תנאים מלאים כאן', before: 500, after: 99, city: 'תל אביב', ends: in2 }, '31.0.0.1');
  const fair = await call('/store', { action: 'deal_add', id, key, kind: 'food', title: 'עסקית', terms: 'תנאים מלאים כאן', before: 69, after: 49, city: 'תל אביב', ends: in2 }, '31.0.0.1');
  CACHE.clear(); const pub = await call('/deals', {}, '31.0.0.9');
  ok('deals: an over-60% discount waits for a check; a normal one is shown', big[1].state === 'review' && pub[1].deals.length === 1 && pub[1].deals[0].id === fair[1].id);
  // phones seen for the first time 5 days ago; one brand new phone
  DB.sq.exec('CREATE TABLE IF NOT EXISTS devices (device TEXT PRIMARY KEY, first TEXT NOT NULL)');
  for (const i of [1, 2, 3, 4, 5]) DB.sq.prepare('INSERT OR IGNORE INTO devices (device, first) VALUES (?, ?)').run(await WM.__test.devCode(env, dev(i)), new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10));
  const r1 = await call('/deal_flag', { d: fair[1].id, device: dev(1), why: 'not_honored' }, '40.1.1.1');
  const r1b = await call('/deal_flag', { d: fair[1].id, device: dev(2), why: 'not_honored' }, '40.1.1.2');
  const rNew = await call('/deal_flag', { d: fair[1].id, device: dev(99), why: 'price' }, '42.2.2.2');
  const r2 = await call('/deal_flag', { d: fair[1].id, device: dev(3), why: 'price' }, '41.2.2.2');
  ok('deals: same network, or a brand-new phone ID, does not count; 2 networks are not enough', r1b[1].hidden === false && rNew[1].hidden === false && r2[1].hidden === false, JSON.stringify([r1b[1], rNew[1], r2[1]]));
  const spam = []; for (let i = 0; i < 4; i++) spam.push((await call('/deal_flag', { d: 'x' + i, device: dev(4), why: 'price' }, '44.4.4.4'))[0]);
  ok('deals: one network can report at most 3 deals a day', spam[3] === 429, spam.join(','));
  const r3 = await call('/deal_flag', { d: fair[1].id, device: dev(5), why: 'price' }, '43.3.3.3');
  CACHE.clear(); const pub2 = await call('/deals', {}, '31.0.0.9');
  ok('deals: 3 phones in use for 2+ days on 3 networks put the deal aside', r3[1].hidden === true && pub2[1].deals.length === 0, JSON.stringify(r3[1]));
  const cf = await call('/store', { action: 'deal_confirm', id, key, deal: fair[1].id }, '31.0.0.1');
  CACHE.clear(); const pub3 = await call('/deals', {}, '31.0.0.9');
  ok('deals: the business can confirm the deal is valid and it shows again', cf[1].ok && pub3[1].deals.length === 1, JSON.stringify(cf[1]));
  const third = await call('/store', { action: 'deal_add', id, key, kind: 'food', title: 'עוד', terms: 'תנאים מלאים כאן', city: 'תל אביב', ends: in2 }, '31.0.0.1');
  ok('deals: (one hidden deal is not yet enough to put the business under review)', third[1].state === 'ok');
}

// One-time personal codes: one per phone, works once, only at that business, clicks count once per network
{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const mkS = async (site, ip) => { const j = await call('/store', { action: 'join', site, name: 'עסק', email: 'a@' + new URL(site).hostname, cat: 'food' }, ip); globalThis.VERIFY = j[1].token; await call('/store', { action: 'verify', id: j[1].id, key: j[1].key }, ip); DB.sq.prepare("UPDATE stores SET status = 'live' WHERE id = ?").run(j[1].id); return j[1]; };
  const A = await mkS('https://www.goodstore.co.il', '32.0.0.1'), B = await mkS('https://www.other.co.il', '32.0.0.2');
  const in2 = new Date(Date.now() + 2 * 86400_000).toISOString();
  const d = await call('/store', { action: 'deal_add', id: A.id, key: A.key, kind: 'coupon', title: '10% לחברי צ׳יפי', terms: 'קוד אישי, פעם אחת', city: 'תל אביב', ends: in2, unique: true }, '32.0.0.1');
  const c1 = await call('/deal_code', { d: d[1].id, device: dev(5) }, '50.0.0.1');
  const c1b = await call('/deal_code', { d: d[1].id, device: dev(5) }, '50.0.0.1');
  ok('codes: a phone gets one personal code (asking again returns the same one)', c1[0] === 200 && /^[A-Z0-9]{8}$/.test(c1[1].code) && c1b[1].code === c1[1].code);
  const other = await call('/store', { action: 'redeem', id: B.id, key: B.key, code: c1[1].code }, '32.0.0.2');
  const r1 = await call('/store', { action: 'redeem', id: A.id, key: A.key, code: c1[1].code.toLowerCase() }, '32.0.0.1');
  const r2 = await call('/store', { action: 'redeem', id: A.id, key: A.key, code: c1[1].code }, '32.0.0.1');
  const fake = await call('/store', { action: 'redeem', id: A.id, key: A.key, code: 'ABCDEFGH' }, '32.0.0.1');
  ok('codes: another business cannot redeem it; it works once; a made-up code is unknown', other[1].result === 'unknown' && r1[1].result === 'redeemed' && r2[1].result === 'used' && fake[1].result === 'unknown', JSON.stringify([other[1], r1[1], r2[1], fake[1]]));
  const many = []; for (let i = 0; i < 7; i++) many.push((await call('/deal_code', { d: d[1].id, device: dev(100 + i) }, '60.0.0.' + (i + 1)))[0]);
  ok('codes: many phones on one network are limited (5 a day)', many.filter(x => x === 429).length === 2, many.join(','));
  for (let i = 0; i < 3; i++) await w.fetch(new Request('https://x/dgo?d=' + d[1].id, { headers: { 'cf-connecting-ip': '70.0.0.9' } }), env, { waitUntil() {} });
  await w.fetch(new Request('https://x/dgo?d=' + d[1].id, { headers: { 'cf-connecting-ip': '71.0.0.9' } }), env, { waitUntil() {} });
  const L = await call('/store', { action: 'deal_list', id: A.id, key: A.key }, '32.0.0.1'); const x = L[1].deals[0];
  ok('codes: clicks count once per network per day; the business sees codes given and redeemed', x.clicks30 === 2 && x.codes === 6 && x.redeemed === 1, JSON.stringify(x).slice(0, 300));
}

{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const j = await call('/store', { action: 'join', site: 'https://www.goodstore.co.il', name: 'חנות טובה', email: 'owner@goodstore.co.il', cat: 'food' }, '33.0.0.1');
  globalThis.VERIFY = j[1].token; await call('/store', { action: 'verify', id: j[1].id, key: j[1].key }, '33.0.0.1'); DB.sq.prepare("UPDATE stores SET status = 'live' WHERE id = ?").run(j[1].id);
  await call('/store', { action: 'deal_add', id: j[1].id, key: j[1].key, kind: 'food', title: 'עסקית 49', terms: 'בימים א-ה בצהריים', after: 49, city: 'תל אביב', ends: new Date(Date.now() + 86400_000).toISOString() }, '33.0.0.1');
  const page = await w.fetch(new Request('https://x/s/goodstore'), env, { waitUntil() {} }); const h = await page.text();
  ok('business page: founding badge and running deals with terms and end date', h.includes('עסק מייסד') && h.includes('עסקית 49') && h.includes('בתוקף עד'));
}

{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' };
  await w.fetch(new Request('https://x/history', { method: 'POST', body: '{}' }), env, { waitUntil() {} }).catch(() => {});
  try { DB.sq.exec('CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)'); } catch {}
  CACHE.clear(); globalThis.BOI_DOWN = 0;
  const call = mkCall(env); const a = (await call('/fx', {}))[1];
  ok('fx: official Bank of Israel rates, per one unit (yen per 1, not per 100)', a.rates && a.rates.USD === 3.287 && Math.abs(a.rates.JPY - 0.020381) < 1e-9 && a.date === '2026-12-09' && a.src === 'בנק ישראל', JSON.stringify(a).slice(0, 200));
  CACHE.clear(); globalThis.BOI_DOWN = 1;
  const b = (await call('/fx', {}))[1];
  ok('fx: when the bank is down, the last saved rates are shown and marked as not fresh', b.rates && b.rates.EUR === 3.5733 && b.stale === 1, JSON.stringify(b).slice(0, 200));
  globalThis.BOI_DOWN = 0; }

{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  try { DB.sq.exec('CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)'); } catch {}
  globalThis.NOM = 0;
  const a = (await call('/geo', { q: 'מצפה רמון' }, '80.0.0.1'))[1];
  const b = (await call('/geo', { q: 'מצפה רמון' }, '80.0.0.2'))[1];
  const c = (await call('/geo', { q: 'ירוחם' }, '80.0.0.3'))[1];
  ok('geo: a place is asked from Nominatim once and then kept; a second new lookup within a second waits (app-wide limit)', a.ll && b.ll && a.ll[0] === 31 && globalThis.NOM === 1 && c.busy === 1, JSON.stringify([a, b, c, globalThis.NOM]));
}

{ reset(); const DB = mk(); const env = { DB, ANTHROPIC_API_KEY: 'x' }; const call = mkCall(env);
  const j = await call('/store', { action: 'join', site: 'https://www.delstore.co.il', name: 'חנות למחיקה', email: 'owner@delstore.co.il', cat: 'food' }, '81.0.0.1');
  globalThis.VERIFY = j[1].token; await call('/store', { action: 'verify', id: j[1].id, key: j[1].key }, '81.0.0.1'); DB.sq.prepare("UPDATE stores SET status = 'live' WHERE id = ?").run(j[1].id);
  await call('/store', { action: 'deal_add', id: j[1].id, key: j[1].key, kind: 'food', title: 'עסקית 39', terms: 'בימים א-ה בצהריים', after: 39, city: 'תל אביב', ends: Date.now() + 5 * 864e5 }, '81.0.0.1');
  const no = await call('/store', { action: 'delete_me', id: j[1].id, key: j[1].key }, '81.0.0.1');
  const yes = await call('/store', { action: 'delete_me', id: j[1].id, key: j[1].key, confirm: 'DELETE' }, '81.0.0.1');
  const left = DB.sq.prepare('SELECT (SELECT COUNT(*) FROM stores WHERE id = ?) + (SELECT COUNT(*) FROM store_deals WHERE sid = ?) AS n').get(j[1].id, j[1].id).n;
  const after = await call('/store', { action: 'status', id: j[1].id, key: j[1].key }, '81.0.0.1');
  ok('business can delete its account and all it published; needs explicit confirm; key stops working', no[0] === 400 && yes[1].deleted && left === 0 && after[0] === 401, JSON.stringify([no[0], yes[1], left, after[0]]));
}
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);
