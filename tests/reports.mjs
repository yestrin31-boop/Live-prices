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
  if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
  if (url.endsWith('/chipi-verify.txt')) return globalThis.VERIFY ? new Response(globalThis.VERIFY) : new Response('', { status: 404 });
  if (url.includes('/wp-json/wc/store/v1/products')) { if (!globalThis.WOO) return new Response('<html>no</html>', { headers: { 'content-type': 'text/html' } });
    return new Response(JSON.stringify([{ name: 'Woo Lamp 40W', permalink: url.split('/wp-json')[0] + '/p/lamp', is_in_stock: true, is_purchasable: true, prices: { price: String(Math.round(5000 + Math.random() * 3000)), currency_code: 'ILS', currency_minor_unit: 2 } }]), { headers: { 'content-type': 'application/json' } }); }
  if (url.includes('blk.co.il')) return new Response('Forbidden', { status: 403 });
  PAGES++;
  return new Response(`<html><head><title>T</title><script type="application/ld+json">{"@type":"Product","name":"${pageName}","offers":{"price":"100","priceCurrency":"ILS","availability":"https://schema.org/InStock"}}</script></head><body>₪100 יבואן רשמי אחריות 2 שנים</body></html>`, { status: 200, headers: { 'content-type': 'text/html' } });
};
const w = (await import(process.env.WORKER_MJS || '/tmp/wt3/w.mjs')).default;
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

let PG={mode:'same',price:989,name:'סמסונג גלקסי A18 128 גיגה Samsung Galaxy A18'};
const F0=globalThis.fetch;
globalThis.fetch=async(url,init)=>{url=String(url);
  if(url.includes('shopx.co.il')){ if(url.endsWith('robots.txt'))return new Response('',{status:404});
    if(PG.mode==='gone')return new Response('',{status:404}); if(PG.mode==='block')return new Response('no',{status:403});
    const name=PG.mode==='other'?'כיסוי לטלפון Spigen':PG.name;
    return new Response(`<html><head><title>${name}</title><script type="application/ld+json">{"@type":"Product","name":"${name}","offers":{"@type":"Offer","price":"${PG.price}","priceCurrency":"ILS","availability":"https://schema.org/InStock"}}</script></head><body><h1>${name}</h1></body></html>`,{headers:{'content-type':'text/html'}});}
  return F0(url,init)};
const q='Samsung Galaxy A18 128GB';
const env={DB:mk(),ANTHROPIC_API_KEY:'x',ADMIN_KEY:'k'.repeat(20)};const call=mkCall(env);
env.DB.sq.exec("CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)");
const rep=(d,ip,kind='price')=>mkCall(env)('/flag',{q,r:kind,store:'ShopX',url:'https://www.shopx.co.il/p/a18',price:989,device:dev(d)},ip);
let [s0,j0]=await rep(1,'5.5.5.1');const pk=env.DB.sq.prepare('SELECT pk FROM user_reports LIMIT 1').get().pk;
const put=()=>env.DB.sq.prepare('INSERT OR REPLACE INTO memory (k,v,t) VALUES (?,?,?)').run('live:128gb a18 galaxy',JSON.stringify({verified:[{store:'ShopX',host:'shopx.co.il',url:'https://www.shopx.co.il/p/a18',price:989,match:'exact'},{store:'KSP',host:'ksp.co.il',url:'https://ksp.co.il/x',price:999,match:'exact'}],unverified:[]}),Date.now());
const mem=()=>JSON.parse(env.DB.sq.prepare('SELECT v FROM memory WHERE k=?').get('live:128gb a18 galaxy').v);
put();PG.mode='same';let [,a]=await rep(2,'5.5.5.2');ok('page still shows the price: kept, confirmed',a.outcome&&a.outcome.startsWith('confirmed')&&mem().verified.length===2,JSON.stringify(a));
PG.mode='same';PG.price=1049;let [,b]=await rep(3,'6.6.6.1');ok('page shows a new price: memory corrected',b.outcome&&b.outcome.startsWith('updated')&&mem().verified[0].price===1049,JSON.stringify(b));
PG.price=1049;PG.mode='other';let [,c]=await rep(4,'7.7.7.1','link');ok('page is another product: removed',c.removed&&mem().verified.length===1,JSON.stringify(c));
put();PG.mode='gone';let [,d]=await rep(5,'8.8.8.1','no_stock');ok('page gone: removed',d.removed&&mem().verified.length===1,JSON.stringify(d));
put();PG.mode='block';let [,e1]=await rep(6,'9.9.9.1');let [,e2]=await rep(7,'9.9.9.2');ok('blocked page, 2 phones same network: kept',!e2.removed&&mem().verified.length===2,JSON.stringify(e2));
let [,e3]=await rep(8,'10.1.1.1');ok('blocked page, 2 networks: marked needs-checking, kept',!e3.removed&&mem().verified.length===2&&mem().verified[0].flagged===true,JSON.stringify(e3));
const [ast,aj]=await mkCall(env)('/admin',{},'20.0.0.9',{'x-admin-key':'k'.repeat(20)});ok('admin shows outcome',aj&&aj.flags&&aj.flags.some(f=>f.outcome),'st '+ast);
console.log("pass",pass,"fail",fail); if (fail) process.exit(1);
