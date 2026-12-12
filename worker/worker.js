// Live Prices – product recognition proxy (Cloudflare Worker)
// Keeps the Anthropic API key secret. The key is stored as the
// Worker secret ANTHROPIC_API_KEY and never appears in this code.

const ALLOWED_ORIGINS = [
  'https://yestrin31-boop.github.io',
  'https://live-prices.chipiapp1.workers.dev', // the app served by this same worker
];
// ===== MONEY LOCK (owner's standing rule, 11.12.2026): no spending, no agreement, no commitment without the owner's
// explicit prior approval, enforced in the server code for EVERY outside request this worker makes: this module-level
// `fetch` hides the global one, so no code path can reach a paid or agreement-making address without moneyKind().
// Closed by default and fails closed: it reads nothing from the database, so a database error, a new version or a
// restart cannot open it; an address that cannot be read is blocked too.
// Each provider has its own Cloudflare variable; one variable never opens another provider:
//   ALLOW_ANTHROPIC, ALLOW_SERPER, ALLOW_SERPAPI, ALLOW_BRIGHTDATA, ALLOW_ADMITAD_JOIN, ALLOW_GOOGLE_PLAY_WRITE
// The value must be exactly "approved until YYYY-MM-DD", a date from today up to 92 days ahead. Any other value, a
// past date or a date too far ahead keeps it closed, so an old approval expires by itself.
const MONEY_VARS = { anthropic: 'ALLOW_ANTHROPIC', serper: 'ALLOW_SERPER', serpapi: 'ALLOW_SERPAPI', brightdata: 'ALLOW_BRIGHTDATA', admitad_join: 'ALLOW_ADMITAD_JOIN', google_play_write: 'ALLOW_GOOGLE_PLAY_WRITE', ai_other: 'ALLOW_AI_OTHER' };
function moneyKind(url, init) {
  let u; try { u = new URL(typeof url === 'string' ? url : (url && url.url) || String(url)); } catch { return 'unreadable'; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'unreadable';
  const h = u.hostname.toLowerCase().replace(/\.+$/, ''), method = String((init && init.method) || (url && url.method) || 'GET').toUpperCase();
  const is = d => h === d || h.endsWith('.' + d);
  // Paid AI reached through someone else's address (found by a controlled bypass test, 11.12.2026): Cloudflare AI Gateway,
  // Google Vertex, AWS Bedrock, Workers AI over REST, OpenAI, Gemini. Claude through any of them counts as Anthropic.
  const p = u.pathname.toLowerCase();
  if (h === 'gateway.ai.cloudflare.com' || h.endsWith('aiplatform.googleapis.com') || /^bedrock(-runtime|-agent-runtime)?[.-]/.test(h) && is('amazonaws.com')
    || h === 'api.cloudflare.com' && /\/ai\//.test(p) || is('openai.com') || h === 'generativelanguage.googleapis.com')
    return /anthropic|claude/.test(p) ? 'anthropic' : 'ai_other';
  if (is('anthropic.com') || is('claude.ai')) return h === 'api.anthropic.com' && u.pathname.startsWith('/v1/organizations/') && method === 'GET' ? null : 'anthropic';
  if (is('serper.dev')) return 'serper';
  if (is('serpapi.com')) return 'serpapi';
  if (is('brightdata.com') || is('superproxy.io') || is('luminati.io') || is('lum-superproxy.io')) return 'brightdata';
  if (is('admitad.com') && method !== 'GET' && !/^\/token\/?$/.test(u.pathname)) return 'admitad_join';
  if ((h === 'androidpublisher.googleapis.com' || is('googleapis.com') && p.startsWith('/androidpublisher')) && method !== 'GET') return 'google_play_write';
  return null;
}
function moneyOpen(env, kind) {
  if (globalThis.CHIPI_MONEY_OPEN === true) return true;   // only the local test runner sets this; nothing outside can
  const v = MONEY_VARS[kind] && env ? String(env[MONEY_VARS[kind]] || '').trim() : '';
  const m = /^approved until (\d{4}-\d{2}-\d{2})$/.exec(v); if (!m) return false;
  const until = Date.parse(m[1] + 'T23:59:59Z'); if (!until) return false;
  return until >= Date.now() && until <= Date.now() + 92 * 86400_000;
}
function moneyState(env) { const o = {}; for (const k of Object.keys(MONEY_VARS)) o[k] = moneyOpen(env, k); return o; }
let MONEY_ENV = null;   // the env of the current request or cron run, set at the door
const fetch = async (url, init) => {
  const kind = moneyKind(url, init);
  if (kind && !moneyOpen(MONEY_ENV, kind)) {
    try { if (MONEY_ENV && MONEY_ENV.DB) { await MONEY_ENV.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1').bind(new Date().toISOString().slice(0, 10), 'lock:' + kind).run(); } } catch {}
    return new Response(JSON.stringify({ error: 'money_lock', kind }), { status: 403, headers: { 'content-type': 'application/json' } });
  }
  return globalThis.fetch(url, init);
};
const MODEL = 'claude-haiku-5-5';
const MAX_IMAGE_BYTES = 4_000_000; // ~3 MB image after base64
const PRICE_CACHE_SECONDS = 6 * 60 * 60; // reuse a price answer for 6 hours to save money

const PROMPT = `You identify retail products from a single photo taken in a store or at home in Israel.
Answer with ONLY one JSON object and nothing else. No comments, no markdown.
Keys:
found: true if any product or object is visible, false only if the photo is empty or completely unclear.
name_he: short product name in Hebrew.
name_en: short product name in English.
brand: brand name, or "" if unknown.
model: model, size or volume if visible, or "".
category: one of electronics, appliance, perfume, cosmetics, food, drink, clothing, shoes, home, toys, other.
confidence: number from 0 to 1.
search_query: best query to search this product's price online.
Read any visible text, logos and labels. If you are not sure of the exact product, still give your best guess with a lower confidence. Do not invent a model number you cannot see.`;

// Pull the first JSON object out of the model's answer, tolerating code fences and comments.
function readJson(text) {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const body = text.slice(start, end + 1);
  try { return JSON.parse(body); } catch {}
  try { return JSON.parse(body.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1')); } catch {}
  // Hebrew abbreviations such as ש"ח or ק"ג put a plain " inside a value and break the JSON: use the Hebrew ״ instead.
  const heb = body.replace(/([\u0590-\u05FF])"(?=[\u0590-\u05FF])/g, '$1״');
  try { return JSON.parse(heb); } catch {}
  try { return JSON.parse(heb.replace(/,\s*([}\]])/g, '$1')); } catch {}
  // A drawing with unescaped quotes can break the JSON: drop the drawing and keep the answer.
  const noIcon = heb.replace(/"icon"\s*:\s*"<svg[\s\S]*?<\/svg>"\s*,?/i, '');
  try { return JSON.parse(noIcon.replace(/,\s*([}\]])/g, '$1')); } catch {}
  return null;
}

const PRICE_PROMPT = (q) => `Find where to buy this product in Israel right now and at what price: "${q}".
Search Israeli price comparison sites (such as zap.co.il) and Israeli online stores (such as ksp.co.il, ivory.co.il, bug.co.il, lastprice.co.il, shufersal.co.il, super-pharm.co.il). Try a Hebrew search query as well as an English one. Prices must be in Israeli shekels (ILS) and for the same product, or the closest matching model if the exact one is not sold in Israel (say so in the note).
Then answer with ONLY one JSON object, no comments, no markdown:
{"product": "the product name you priced", "offers": [{"store": "store name", "price": 123.9, "url": "https://...", "note": "up to 6 words, or empty"}], "summary_he": "one short Hebrew sentence about the cheapest option"}
Never put the " character inside a value: write ש״ח, not ש"ח. Do not add any text before or after the JSON.
List up to 5 offers, cheapest first. Use only prices you actually saw in the search results, never estimate. If you found no reliable price, return an empty offers list.`;

// Every AI call goes through here. Before the call, money is reserved against the daily and monthly caps
// (an upper estimate, in one atomic step), so many calls arriving at once still cannot pass the cap.
// After the call, the reservation is corrected to the real cost. No database, or a switch off: no AI at all.
async function callClaude(env, body, opt) {
  const o = opt || {};
  if (!env.ANTHROPIC_API_KEY) return { ok: false, status: 503, data: null, text: 'ai not set up', budget: true, locked: true };
  const feature = o.feature || body.__f || 'other';
  delete body.__f;
  // Money lock: no AI call at all unless the owner opened 'ai' (checked before any reservation, so nothing is counted).
  if (!moneyOpen(env, 'anthropic')) return { ok: false, status: 503, data: null, text: 'ai paused by the owner', budget: true, locked: true };
  const res0 = await reserveSpend(env, estimateMicro(body), feature, o.assist === true, o.sub);
  if (!res0.ok) return { ok: false, status: 429, data: null, text: res0.why, budget: true };
  let res, text = '', data = null;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
    text = await res.text();
    try { data = JSON.parse(text); } catch {}
  } catch (e) {
    // No answer (timeout or a dropped line): the provider may still have done the work and charged for it,
    // so the reserved amount stays counted as spent.
    await settleSpend(env, res0, null, feature, true, true);
    return { ok: false, status: 599, data: null, text: String(e && e.message || e) };
  }
  // An error reply with no usage: refused before any work (bad request, rate limit, overloaded) costs nothing;
  // an internal error or a timeout on their side might have cost, so the reservation is kept.
  const hold = !res.ok && !(data && data.usage) && !NOT_BILLED.includes(res.status);
  await settleSpend(env, res0, data && data.usage, feature, !res.ok, hold);
  return { ok: res.ok, status: res.status, data, text };
}
const AI_TIMEOUT_MS = 90_000;
const TEST_HASH = '79317c1bb365abfde85fe7a81a078a464ff3ac90dfecbdf9c453fa58722040b4';
const TEST_CAP_MICRO = 1_200_000;   // the owner approved at most $1.20 for measuring runs, ever
async function isTest(request) {
  const t = request.headers.get('x-chipi-test') || '';
  if (!t || t.length > 100) return false;
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
  return sameText(h, TEST_HASH);
}
const MAX_CALL_MICRO = 120_000;      // no single AI call may be estimated above 12 cents
const NOT_BILLED = [400, 401, 402, 403, 404, 413, 429, 529];

// ---------- Money: what each AI call costs, and hard daily and monthly caps ----------
// Prices of claude-haiku-5-5: $0.10 per million input tokens, $0.50 per million output tokens, web search $10 per 1,000.
// Kept in micro-dollars (1,000,000 = $1).
// MONTHLY_BUDGET_USD: the most the owner pays from his own money in a month. 20 dollars is about 73 ILS today.
// Even with 18% VAT added, a dollar at 4.0 ILS and a 3% card fee it stays under 100 ILS (20 x 1.18 x 4.0 x 1.03 = 97).
// DAILY_BUDGET_USD spreads it over the month. GROW: extra budget the owner moved in from income really received (admin page),
// never more than that income minus what subscribers are owed.
// Subscribers have their own pool: each one may use up to SUB_AI_SHARE of what he paid (after VAT and Google's fee),
// so a subscriber never costs more than he pays, and free users can never use up a subscriber's checks.
const DAILY_BUDGET_USD = 0.75;
const MONTHLY_BUDGET_USD = 20;
const SAFE_USD_ILS = 4.0;              // a dollar counted at 4.0 ILS on purpose (today it is less)
const SUB_AI_SHARE = 0.75;             // the most of a subscriber's net payment that may go to AI: still covers the promised checks at the highest cost
                                       // (20 x 6.5 cents x 4 ILS = 73% of the basic plan's net), and leaves at least 25% (owner approved lowering from 95%, 10.12.2026)
const PLANS = {                        // price with VAT, live checks a month
  basic: { m: 9.90, y: 99, checks: 20 },
  premium: { m: 19.90, y: 199, checks: 40 },
};
// What one subscriber may cost in a month, in micro-dollars: price without 18% VAT, minus Google's 15%, times the share.
function subCapMicro(plan, yearly) {
  const p = PLANS[plan]; if (!p) return 0;
  const netIls = (yearly ? p.y / 12 : p.m) / 1.18 * 0.85;
  // 75% normally; a plan whose promised checks need more at the worst cost (the yearly plans: about 87%) gets just what they need, never over 95%.
  const need = p.checks * 0.065 * SAFE_USD_ILS / netIls * 1.02;
  return Math.floor(netIls * Math.min(0.95, Math.max(SUB_AI_SHARE, need)) / SAFE_USD_ILS * 1e6);
}
const LIVE_PER_MONTH = 10;             // new live checks per phone per month (free plan)
const LIVE_PER_DAY_MAX = 5;            // and at most this many in one day
const LIVE_NEW_BONUS = 5;              // extra checks in a phone's first 7 days
const LIVE_PER_IP_DAY = 30;            // per internet connection per day, against reinstalls and bots
const SUB_PER_DAY_MAX = 10;            // a subscriber: at most this many new checks a day
const DYN_FIRST = 3;                   // searches in the first round of a live check; more only when needed (see dynamic search)
const LIVE_SEARCHES = 5;               // web searches in one live check: the most one check can cost is about 6.5 cents
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => new Date().toISOString().slice(0, 7);
function estimateMicro(body) {
  // An upper estimate of one call, so the reservation is rarely too small.
  const tools = Array.isArray(body.tools) ? body.tools : [];
  const ws = tools.reduce((n, t) => n + (/web_search/.test(t.type || '') ? (t.max_uses || 5) : 0), 0);
  // Search results come back as input; 25,000 tokens per search is well above what we see, on purpose.
  const inTok = JSON.stringify(body.messages || '').length / 2 + String(body.system || '').length / 2 + ws * 25000 + (/"image"/.test(JSON.stringify(body.messages || '')) ? 3000 : 0);
  return Math.round(inTok * 0.1 + (body.max_tokens || 1000) * 0.5 + ws * 10000) + 200;
}
function costMicro(u) {
  if (!u) return 0;
  const ws = (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
  const inT = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  // A prompt over 100,000 input tokens (cache included) is billed at 5x for the whole request (Haiku 5.5 price list).
  const x = inT > 100_000 ? 5 : 1;
  return Math.round((inT * 0.1 + (u.output_tokens || 0) * 0.5) * x + ws * 10000);
}
// FIXED: what the owner pays this month for other services (for example a paid hosting plan, if he ever approves one),
// entered on the admin page. It comes out of the same monthly limit, so everything together stays under it.
let FIXED_MICRO = 0;
// The owner's limit is in shekels: 100 ILS a month, everything included. The dollar cap is lowered when the dollar
// gets expensive, so VAT (18%) and a card fee (3%) never push the real charge over 100 ILS. Rate: Bank of Israel, daily.
// Unknown rate: 4.5 is assumed (stricter than any rate in years).
// Owner's rule (11.12.2026): paid services are paid ONLY from net income really received, never from the owner's own
// pocket. So the owner's own monthly money is 0 unless he sets OWNER_SEED_ILS in Cloudflare (0 to 100 shekels), and the
// money lock (ALLOW_ANTHROPIC etc.) must be open as well. Income adds budget only through the admin page (see 'grow').
const OWNER_ILS_MAX = 100;
let OWNER_ILS_MONTH = 0;
// Reserve kept from net income before any paid service, set by the owner (REVENUE_RESERVE_PCT, 10..60). Default 30%:
// income tax and National Insurance at the first brackets (about 15-20% of profit for a small sole trader) plus
// commissions a network may still reverse (returns, cancellations: about 10%). An authorised dealer (osek murshe)
// should add VAT (18%) on top. Share of the rest that may pay for services: REVENUE_TO_SERVICES_PCT (0..90, default 50).
function revenueReserve(env) { const n = Number(env && env.REVENUE_RESERVE_PCT); return n >= 10 && n <= 60 ? n / 100 : 0.3; }
function revenueToServices(env) { const n = Number(env && env.REVENUE_TO_SERVICES_PCT); return n >= 0 && n <= 90 && String(env && env.REVENUE_TO_SERVICES_PCT || '') !== '' ? n / 100 : 0.5; }
function ownerSeedIls(env) { if (globalThis.CHIPI_MONEY_OPEN === true) return OWNER_ILS_MAX; const n = Number(env && env.OWNER_SEED_ILS); return n > 0 ? Math.min(OWNER_ILS_MAX, n) : 0; }
let FX_USD = 0;
function ownerCapUsd() { const r = FX_USD > 2 && FX_USD < 10 ? FX_USD : 4.5; return Math.min(MONTHLY_BUDGET_USD, OWNER_ILS_MONTH / (r * 1.18 * 1.03)); }

// Monthly official petrol price: the Ministry of Energy's press release PDF for this month (gov.il). Best effort:
// the PDF's text is read, and a price is accepted only if it looks like the 95 self-service price and is within 20% of the last one.
// Otherwise the last known price stays, with its date, and the admin page shows that the update failed.
const HE_MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
async function pdfText(buf) {
  // Bytes to a 1:1 string (TextDecoder 'latin1' is really windows-1252 and would change some bytes).
  const b8 = new Uint8Array(buf); let raw = ''; for (let i = 0; i < b8.length; i += 8192) raw += String.fromCharCode.apply(null, b8.subarray(i, i + 8192)); let out = '';
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g; let m;
  while ((m = re.exec(raw))) {
    const bytes = Uint8Array.from(m[1], c => c.charCodeAt(0) & 255);
    try { const ds = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))); const u = new Uint8Array(await ds.arrayBuffer()); for (let i = 0; i < u.length; i += 8192) out += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); out += ' '; } catch { out += ' ' + m[1]; }
  }
  return (out.match(/\(([^()]{0,200})\)/g) || []).map(x => x.slice(1, -1)).join(' ');
}
async function fuelUpdate(env) {
  const now = new Date(), y = now.getUTCFullYear(), mo = HE_MONTHS[now.getUTCMonth()];
  const cur = await fuel95(env), urls = [`https://www.gov.il/BlobFolder/news/fuel-${mo}-${y}/he/fuel-${mo}-${y}.pdf`, `https://www.gov.il/BlobFolder/news/fuel-${mo}-${y}/he/fuel_${mo}${y}.pdf`];
  let note = 'not found';
  for (const u of urls) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': UA } }); if (!r.ok) continue;
      const t = await pdfText(await r.arrayBuffer());
      // "-3.06% 7.61 7.85": percent change, new price, old price. The first such triple is the 95 self-service row.
      const m = t.match(/(-?\d{1,2}\.\d{2})\s*%\s*-?\s*(\d{1,2}\.\d{2})\s+(\d{1,2}\.\d{2})/);
      if (!m) { note = 'unreadable'; continue; }
      const p = Number(m[2]);
      if (p > 4 && p < 14 && Math.abs(p - cur.price) / cur.price < 0.2) {
        const from = `${y}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
        await env.DB.prepare('INSERT INTO flags (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('fuel95', p + '|' + from).run();
        note = 'ok ' + p;
      } else note = 'suspicious ' + p;
      break;
    } catch (e) { note = 'error'; }
  }
  try { await env.DB.prepare('INSERT INTO flags (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('fuel95_check', new Date().toISOString().slice(0, 10) + ' ' + note).run(); } catch {}
  return note;
}
let FX_TRIED = false;
async function fxUpdate(env, ms) {
  const r = await fetch('https://boi.org.il/PublicApi/GetExchangeRate?key=USD', { signal: AbortSignal.timeout(ms || 8000) });
  const j = await r.json(); const rate = Number(j && j.currentExchangeRate) / (Number(j && j.unit) || 1);
  if (rate > 2 && rate < 10) { await env.DB.prepare('INSERT INTO memory (k, v, t) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t').bind('fx:usd', String(rate), Date.now()).run(); FX_USD = rate; }
}
function caps(env, assist, grow) {
  OWNER_ILS_MONTH = ownerSeedIls(env);
  // A Cloudflare variable may lower the caps, never raise them above the owner's limit.
  const g = Math.max(0, Number(grow) || 0), fx = Math.max(0, FIXED_MICRO || 0);
  const day = Math.max(0, (Math.min(Number(env.DAILY_BUDGET_USD) > 0 ? Number(env.DAILY_BUDGET_USD) : DAILY_BUDGET_USD, DAILY_BUDGET_USD) * 1e6) - fx / 30) + g / 30;
  const month = Math.max(0, (Math.min(Number(env.MONTHLY_BUDGET_USD) > 0 ? Number(env.MONTHLY_BUDGET_USD) : MONTHLY_BUDGET_USD, ownerCapUsd()) * 1e6) - fx) + g;
  // The helper and photo identification may use the whole day; everything else stops at 85%, so they keep working.
  return { day: Math.round(assist ? day : day * 0.85), month: Math.round(assist ? month : month * 0.85) };
}
const ADD = 'INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = n + excluded.n';
async function bump(env, key, who, n) { try { await env.DB.prepare(ADD).bind(key, who, n).run(); if (who !== 'dbw~' && ++WRITES_SEEN % TIER_SAMPLE === 0) await env.DB.prepare(ADD).bind(today(), 'dbw~', 1).run(); } catch {} }
async function growMicro(env) {
  OWNER_ILS_MONTH = ownerSeedIls(env);
  try {
    const rows = ((await env.DB.prepare("SELECT who, n FROM usage WHERE day = ? AND who IN ('grow','fixed')").bind(thisMonth()).all()).results || []);
    const get = (w) => (rows.find(r => r.who === w) || { n: 0 }).n;
    FIXED_MICRO = get('fixed');
    try { const f = await env.DB.prepare("SELECT v, t FROM memory WHERE k = 'fx:usd'").first(); FX_USD = f && Date.now() - f.t < 10 * 86400_000 ? Number(f.v) : 0; } catch { FX_USD = 0; }
    // No stored rate (the morning update did not run or failed): try once per server copy, briefly. Until then the safe 4.5 is used.
    if (!FX_USD && !FX_TRIED) { FX_TRIED = true; try { await fxUpdate(env, 3000); const f = await env.DB.prepare("SELECT v FROM memory WHERE k = 'fx:usd'").first(); FX_USD = f ? Number(f.v) || 0 : 0; } catch {} }
    return get('grow');
  } catch { return 0; }
}
async function reserveSpend(env, micro, feature, assist, sub) {
  if (!env.DB) return { ok: false, why: 'no database: AI is off' };
  if (await isOff(env, feature)) return { ok: false, why: 'switched off' };
  // Hard ceiling for one call, checked before it is made.
  if (micro > MAX_CALL_MICRO) return { ok: false, why: 'one call would cost too much' };
  await ensureUsage(env.DB);
  if (sub && sub.device && sub.cap > 0) {
    // A subscriber spends from his own allowance only.
    const m = thisMonth(), who = 'sub:' + sub.device;
    await env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(m, who).run();
    const a = await env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ? AND n + ? <= ? RETURNING n').bind(micro, m, who, micro, sub.cap).first();
    if (a) {
      await bump(env, m, 'spendpaid', micro);
      return { ok: true, micro, sub: who, m, d: today() };
    }
    // His allowance is spent but he still has checks left in his plan (checks cost more than usual this month).
    // Next: the subscribers' reserve. It holds only last month's real surplus (what all subscribers paid for AI and did not use),
    // so it is money already earned and never the owner's own. If the reserve is empty too, the check is not made:
    // the subscriber gets the free sources and keeps his check. The owner's budget is never used for subscribers.
    const left = await subReserveLeft(env);
    if (left >= micro) {
      await env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(m, 'subres').run();
      const ok = await env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ? AND n + ? <= ? RETURNING n').bind(micro, m, 'subres', micro, left + (await usageN(env, m, 'subres'))).first();
      if (ok) { await bump(env, m, 'subfall:' + feature, 1); await bump(env, m, 'spendpaid', micro); return { ok: true, micro, sub: 'subres', m, d: today() }; }
    }
    await bump(env, m, 'subshort:' + feature, 1);
    if (feature === 'live') await bump(env, m, 'carry:' + sub.device, 1);   // given back next month, on top of his plan
    return { ok: false, why: 'subscriber allowance used' };
  }
  const c = caps(env, assist, await growMicro(env)), d = today(), m = thisMonth();
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(d, 'spend'),
    env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(m, 'spend'),
  ]);
  const take = (k, cap) => env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ? AND n + ? <= ? RETURNING n').bind(micro, k, 'spend', micro, cap).first();
  const a = await take(d, c.day);
  if (!a) { await bump(env, d, 'deny:' + feature, 1); return { ok: false, why: 'daily budget reached' }; }
  const b = await take(m, c.month);
  if (!b) {
    await env.DB.prepare('UPDATE usage SET n = n - ? WHERE day = ? AND who = ?').bind(micro, d, 'spend').run();
    await bump(env, d, 'deny:' + feature, 1);
    return { ok: false, why: 'monthly budget reached' };
  }
  return { ok: true, micro, d, m };
}
async function usageN(env, k, w) { try { return ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(k, w).first()) || { n: 0 }).n; } catch { return 0; } }
const prevMonth = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
// What all active subscribers may cost this month together (their allowances). Kept per month, highest seen, by the daily job.
async function subCapsNow(env) {
  try { await subsTable(env); let t = 0; for (const r of ((await env.DB.prepare("SELECT plan, yearly FROM subs WHERE expires > ? AND state IN ('ACTIVE','IN_GRACE_PERIOD','CANCELED') AND test = 0").bind(Date.now()).all()).results || [])) t += subCapMicro(r.plan, !!r.yearly); return t; } catch { return 0; }
}
async function noteSubCaps(env) {
  const t = await subCapsNow(env), m = thisMonth();
  await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = MAX(n, excluded.n)').bind(m, 'subcaps', t).run();
}
// The reserve this month: last month's allowances minus what subscribers really spent last month (own allowance and reserve).
// Only money that really arrived counts: the owner enters last month's payout from Google on the admin page
// (after Google's fee and refunds). From it: VAT out, OPS_SHARE kept for running costs and taxes, then the AI share.
// The reserve is the smaller of that and the subscribers' allowances, minus what they really spent. No payout entered: no reserve.
const OPS_SHARE = 0.10;
async function subReserveLeft(env) {
  const p = prevMonth(), m = thisMonth();
  const paidIls = await usageN(env, p, 'rev:subs');
  const forAi = Math.floor(paidIls / 1.18 * (1 - OPS_SHARE) * SUB_AI_SHARE / SAFE_USD_ILS * 1e6);
  const spent = await usageN(env, p, 'spendpaid');
  const surplus = Math.max(0, Math.min(await usageN(env, p, 'subcaps'), forAi) - spent);
  return Math.max(0, surplus - (await usageN(env, m, 'subres')));
}
async function settleSpend(env, r, usage, feature, failed, hold) {
  if (!r || !r.ok || !env.DB) return;
  // hold: no usage came back but the provider may have charged, so the whole reservation counts as the cost.
  const real = hold ? r.micro : costMicro(usage), delta = real - r.micro;
  try {
    await env.DB.batch([
      ...(r.sub ? [
        env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ?').bind(delta, r.m, r.sub),
        env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ?').bind(delta, r.m, 'spendpaid'),
      ] : [
        env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ?').bind(delta, r.d, 'spend'),
        env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ?').bind(delta, r.m, 'spend'),
      ]),
      ...(real > r.micro ? [env.DB.prepare(ADD).bind(r.m, 'over:' + feature, real - r.micro)] : []),
      env.DB.prepare(ADD).bind(r.m, 'fc:' + feature, real),
      env.DB.prepare(ADD).bind(r.m, 'fn:' + feature, 1),
      env.DB.prepare(ADD).bind(r.d, 'fc:' + feature, real),
      ...(failed ? [env.DB.prepare(ADD).bind(r.m, 'err:' + feature, 1)] : []),
      ...(hold ? [env.DB.prepare(ADD).bind(r.m, 'held:' + feature, real)] : []),
    ]);
  } catch {}
  if (!r.sub) { try { await spendAlert(env); } catch {} }
}
async function spentToday(env) {
  if (!env.DB) return Infinity;
  await ensureUsage(env.DB);
  const row = await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(today(), 'spend').first();
  return row ? row.n / 1e6 : 0;
}
// A quick check before starting work. The real guard is the reservation in callClaude.
async function budgetOk(env, forAssist) {
  if (!env.DB) return false;
  await ensureUsage(env.DB);
  const c = caps(env, forAssist, await growMicro(env));
  const [d, m] = await Promise.all([
    env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(today(), 'spend').first(),
    env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(thisMonth(), 'spend').first(),
  ]);
  return (d ? d.n : 0) < c.day && (m ? m.n : 0) < c.month;
}
// Emergency switches: per feature or all at once ("all"). Set in the admin page (kept in the database)
// or as a Cloudflare variable OFF_<FEATURE>=1 (works even when the database is down). No app update needed.
let FLAGS = null, FLAGS_T = 0;
// Round 16 (bot test): a ceiling per day for everyone together, for endpoints that add rows. Bots that change their internet
// address and phone ID every time pass the per-address limits; this keeps them from filling the free database writes.
// Round 17: one network (an IPv4 /16 or an IPv6 /48, roughly one provider's block) may take only a share of a pool everyone shares,
// so one bot, even with many addresses inside its network, cannot use up the day for all other users.
function netOf(ip) { ip = String(ip || ''); if (/^n[0-9a-f]+\./.test(ip) && ip.includes('.h')) return ip.split('.')[0]; if (ip.includes(':')) return ip.split(':').slice(0, 3).join(':'); const p = ip.split('.'); return p.length === 4 ? p[0] + '.' + p[1] : ip; }
async function netShare(env, kind, ip, max) { try { await ensureUsage(env.DB); const r = await env.DB.prepare("INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1 RETURNING n").bind(today(), 'net~' + kind + ':' + netOf(ip)).first(); return !r || r.n <= max; } catch { return true; } }
async function dayCeiling(env, key, max) { try { await ensureUsage(env.DB); const r = await env.DB.prepare("INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1 RETURNING n").bind(today(), key).first(); return !r || r.n <= max; } catch { return true; } }
async function isOff(env, feature) {
  const f = String(feature || '').toUpperCase();
  if (env.OFF_ALL === '1' || env['OFF_' + f] === '1') return true;
  if (!env.DB) return false;
  if (!FLAGS || Date.now() - FLAGS_T > 30000) {
    try {
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run();
      const r = await env.DB.prepare('SELECT k, v FROM flags').all();
      FLAGS = Object.fromEntries((r.results || []).map(x => [x.k, x.v])); FLAGS_T = Date.now();
    } catch { FLAGS = FLAGS || {}; }
  }
  const k = String(feature || '').toLowerCase();
  if (FLAGS['off:all'] === '1' || FLAGS['off:' + k] === '1') return true;
  // Sources whose commercial-use permission is not yet documented and verified start switched OFF (owner's rule,
  // 11.12.2026). The code stays; the owner switches one on in the admin page after the permission is on record.
  if (DEFAULT_OFF.has(k) && FLAGS['on:' + k] !== '1' && !globalThis.CHIPI_SOURCES_ON) return true;
  return false;
}
// Google Shopping results (Serper, Bright Data, SerpApi) and AI reading of store pages (live and abroad checks)
// Off until the owner switches them on: no documented commercial permission yet. src_cars: the plate registry on data.gov.il
// is marked 'other-open' (not an explicit licence), so it stays off for the public until its terms are confirmed in writing.
// src_admitad: the background Admitad sync waits for Admitad's written answer (owner decision, 11.12.2026).
const DEFAULT_OFF = new Set(['src_serper', 'src_brightdata', 'src_serpapi', 'live', 'abroad', 'src_cars', 'portal', 'src_admitad', 'pulse']);
// Who used Chipi today (a random phone id, nothing personal), for the admin page.
// The daily-users count keeps only a keyed code of the phone id, so it cannot be joined with price alerts or codes.
let DEVK = null;
async function devCode(env, device) {
  if (!DEVK) DEVK = await crypto.subtle.importKey('raw', new TextEncoder().encode('chipi-dev|' + (env.PLATE_KEY || env.ADMIN_KEY || env.ANTHROPIC_API_KEY || 'chipi')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return 'd' + [...new Uint8Array(await crypto.subtle.sign('HMAC', DEVK, new TextEncoder().encode(String(device))))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
}
async function seen(env, device, ip) {
  if (!env.DB || !device) return;
  try {
    const raw = String(device); device = await devCode(env, raw);
    // Round 18: a wide network (an IPv4 /16) may bring at most 2,000 NEW phones a day. Phones beyond that are counted as
    // 'bulk' (first = 'b' + day) and never become established, so a bot farm cannot make thousands of phones today and use
    // them as trusted phones tomorrow. Real users behind a shared mobile address are not limited by this: it counts new
    // installs, not people.
    let firstVal = today();
    if (ip) { try { const had = await env.DB.prepare('SELECT 1 FROM devices WHERE device = ?').bind(device).first(); if (!had && !(await netShare(env, 'reg', ip, 2000))) firstVal = 'b' + today(); } catch {} }
    // one-time move of a phone counted before the change: keep its first day, drop the plain id
    try { await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO devices (device, first) SELECT ?, first FROM devices WHERE device = ?").bind(device, raw),
      env.DB.prepare('DELETE FROM devices WHERE device = ?').bind(raw),
    ]); } catch {}
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS active (day TEXT NOT NULL, device TEXT NOT NULL, PRIMARY KEY (day, device))').run();
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS devices (device TEXT PRIMARY KEY, first TEXT NOT NULL)').run();
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO active (day, device) VALUES (?, ?)').bind(today(), device),
      env.DB.prepare('INSERT OR IGNORE INTO devices (device, first) VALUES (?, ?)').bind(device, firstVal),
    ]);
  } catch {}
}

// ---------- Shared price memory: one search serves everybody for a day ----------
async function memGet(env, k, maxAgeMs) {
  if (!env.DB) return null;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)').run();
  const row = await env.DB.prepare('SELECT v, t FROM memory WHERE k = ?').bind(k).first();
  if (!row || Date.now() - row.t > maxAgeMs) return null;
  try { return JSON.parse(row.v); } catch { return null; }
}
async function memGetT(env, k, maxAgeMs) {
  if (!env.DB) return null;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)').run();
  const row = await env.DB.prepare('SELECT v, t FROM memory WHERE k = ?').bind(k).first();
  if (!row || Date.now() - row.t > maxAgeMs) return null;
  try { return { v: JSON.parse(row.v), t: row.t }; } catch { return null; }
}
// One search at a time per product: whoever comes second waits for the first answer instead of paying again.
async function lockTake(env, k) {
  if (!env.DB) return true;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS inflight (k TEXT PRIMARY KEY, t INTEGER NOT NULL)').run();
  const now = Date.now();
  const r = await env.DB.prepare('INSERT INTO inflight (k, t) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET t = excluded.t WHERE inflight.t < ? RETURNING k').bind(k, now, now - LOCK_MS).first();
  return !!r;
}
async function lockFree(env, k) { if (env.DB) { try { await env.DB.prepare('DELETE FROM inflight WHERE k = ?').bind(k).run(); } catch {} } }
const LOCK_MS = 120_000, WAIT_MS = 75_000;
async function memPut(env, k, v) {
  if (!env.DB) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)').run();
  await env.DB.prepare('INSERT INTO memory (k, v, t) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t').bind(k, JSON.stringify(v), Date.now()).run();
}
// Privacy and size: daily counters (they hold IP addresses) are deleted after two days, memory after 30 days.
async function cleanup(env) {
  if (!env.DB) return;
  const old = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
  // round 21: store page views ('sv:') hold no address and must last 30 days (round 20 counted them, but this line deleted them after 2 days)
  await env.DB.prepare("DELETE FROM usage WHERE length(day) = 10 AND day < ? AND who NOT LIKE 'sv:%'").bind(old).run();
  await env.DB.prepare("DELETE FROM usage WHERE length(day) = 10 AND day < ? AND who LIKE 'sv:%'").bind(new Date(Date.now() - 31 * 86400_000).toISOString().slice(0, 10)).run();
  await env.DB.prepare('DELETE FROM usage WHERE length(day) = 7 AND day < ?').bind(new Date(Date.now() - 400 * 86400_000).toISOString().slice(0, 7)).run();
  try { await env.DB.prepare('DELETE FROM active WHERE day < ?').bind(new Date(Date.now() - 62 * 86400_000).toISOString().slice(0, 10)).run(); } catch {}
  try { await env.DB.prepare('DELETE FROM devices WHERE first < ?').bind(new Date(Date.now() - 400 * 86400_000).toISOString().slice(0, 10)).run(); } catch {}
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS memory (k TEXT PRIMARY KEY, v TEXT NOT NULL, t INTEGER NOT NULL)').run();
  await env.DB.prepare('DELETE FROM memory WHERE t < ?').bind(Date.now() - 31 * 86400_000).run();
  // The old crowd-report table is NOT cleaned up automatically: it is kept unchanged as evidence until the owner's
  // privacy review of the incident (11.12.2026) is closed. It is no longer written to or read from (endpoints closed).
  // Vehicle lookups are kept one day only (the answer is not used after a day either).
  await env.DB.prepare("DELETE FROM memory WHERE k LIKE 'car:%' AND t < ?").bind(Date.now() - 86400_000).run();
}
// The same product written a little differently gets the same key: "Dell WM126 Wireless Mouse" = "wireless mouse dell wm126".
// The shared-memory key: the same product written differently ("אייפון 16 128 גיגה", "iPhone 16 128GB",
// "אוזניות Sony WH-1000XM5" / "Sony WH-1000XM5") lands on the same answer, so it is checked (and paid for) once.
// Brand names in Hebrew become English, sizes are joined to their number, and when the search has a model code
// the Hebrew category words are dropped (the code already says what it is).
const HE_COLOR = { 'שחור': 'black', 'שחורה': 'black', 'לבן': 'white', 'לבנה': 'white', 'כחול': 'blue', 'כחולה': 'blue', 'אדום': 'red', 'אדומה': 'red', 'ירוק': 'green', 'ירוקה': 'green', 'ורוד': 'pink', 'ורודה': 'pink', 'סגול': 'purple', 'זהב': 'gold', 'כסף': 'silver', 'כסוף': 'silver', 'אפור': 'gray', 'צהוב': 'yellow', 'כתום': 'orange', 'בז': 'beige', 'חום': 'brown', 'טיטניום': 'titanium' };
function liveKey(q) {
  let t = ' ' + String(q || '').toLowerCase() + ' ';
  t = t.replace(/([a-z0-9])\+/g, '$1 plus ').replace(/[\u0590-\u05ff]+/g, w => HE_COLOR[w] ? ' ' + HE_COLOR[w] + ' ' : w);
  t = t.replace(/(\d+)\s*(גיגה|ג['׳]יגה|גיגבייט|gb)/g, '$1gb').replace(/(\d+)\s*(טרה|tb)/g, '$1tb').replace(/(\d+)\s*(אינץ['׳]?|inch|")/g, '$1inch');
  t = t.split(/(\s+)/).map(w => { const k = w.replace(/^[^\u0590-\u05ffa-z0-9]+|[^\u0590-\u05ffa-z0-9'׳]+$/g, ''); for (const [en, hes] of Object.entries(LAT_HE)) if (hes.includes(k)) return en; return w; }).join('');
  if (/\biphone\b|\bairpods\b|\bipad\b|\bmacbook\b/.test(t)) t = t.replace(/\bapple\b/g, ' ');
  if (/\bgalaxy\b/.test(t)) t = t.replace(/\bsamsung\b/g, ' ');
  const hasCode = /\b(?=[a-z0-9-]*[a-z])(?=[a-z0-9-]*\d)[a-z0-9-]{2,}\b/.test(t.replace(/\d+(gb|tb|inch|ml)\b/g, ''));
  if (hasCode) t = t.replace(/[\u0590-\u05ff'"׳״]+/g, ' ');
  t = t.replace(/(\d+(?:[.,]\d+)?)\s*(ליטר|ל['׳]|liter|litre|l)(?![a-z\u0590-\u05ff])/g, (m, n) => n.replace(/[.,]/, 'p') + 'l').replace(/(\d+(?:[.,]\d+)?)\s*(מ["״]ל|מל|ml)(?![a-z\u0590-\u05ff])/g, (m, n) => n.replace(/[.,]/, 'p') + 'ml')
    .replace(/(\d+(?:[.,]\d+)?)\s*(ק["״]ג|קג|kg)(?![a-z\u0590-\u05ff])/g, (m, n) => n.replace(/[.,]/, 'p') + 'kg').replace(/(\d+(?:[.,]\d+)?)\s*(גרם|גר['׳]?|g)(?![a-z\u0590-\u05ff])/g, (m, n) => n.replace(/[.,]/, 'p') + 'g')
    .replace(/(\d+)\s*(יח['׳]?|יחידות|pcs|pack)(?![a-z\u0590-\u05ff])/g, '$1pcs').replace(/(\d)[.,](\d)/g, '$1p$2');
  // own split: unlike prodKey, single digits stay ("iPhone 6" is not "iPhone 7")
  const w = t.split(/[^0-9a-z\u0590-\u05ff]+/).filter(x => x && !/^(the|and|for|with|new|של|עם|חדש)$/.test(x) && (x.length > 1 || /\d/.test(x)));
  return [...new Set(w)].sort().join(' ').slice(0, 200);
}
function prodKey(q) {
  const t = String(q || '').toLowerCase().replace(/(\d)\s+(gb|tb|ml|l|g|kg|inch)\b/g, '$1$2')
    .split(/[^0-9a-z\u0590-\u05ff]+/).filter(w => w.length > 1 && !/^(the|and|for|with|new|של|עם|חדש)$/.test(w));
  return [...new Set(t)].sort().join(' ').slice(0, 200);
}

function textOf(data) {
  return ((data && data.content) || []).filter(b => b.type === 'text').map(b => b.text).join('');
}

async function recognise(env, request, origin) {
  let image, mediaType;
  try {
    const body = await request.json();
    image = String(body.image || '');
    mediaType = body.media_type === 'image/png' ? 'image/png' : 'image/jpeg';
  } catch {
    return json({ error: 'bad request' }, 400, origin);
  }
  if (!image || image.length > MAX_IMAGE_BYTES) return json({ error: 'image missing or too large' }, 400, origin);

  const r = await callClaude(env, {
    model: MODEL,
    max_tokens: 400,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
        { type: 'text', text: PROMPT },
      ],
    }],
  });
  if (!r.ok) return json({ error: 'recognition failed', status: r.status, detail: r.text.slice(0, 300) }, 502, origin);

  const text = textOf(r.data);
  const parsed = readJson(text);
  if (parsed) return json(parsed, 200, origin);
  return json({ found: false, error: 'could not read result', raw: text.slice(0, 300) }, 200, origin);
}

// ---------- Free daily limit on price checks ----------
// Price checks search the web and cost money; recognition and cached answers are free.
// Needs the D1 database (DB). Without it there is no limit.
const FREE_DAILY = 5;      // price checks per phone per day
const FREE_DAILY_IP = 20;  // per internet connection per day (stops easy workarounds)

let USAGE_READY = null;   // created once per running copy of the server, not on every request
async function ensureUsage(db) {
  if (USAGE_READY === db) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))').run();
  USAGE_READY = db;
}
function quotaIds(request, device) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  return { day: new Date().toISOString().slice(0, 10), dev: 'd:' + (clean(device, 40) || ip), ip: 'ip:' + ip };
}
async function counts(db, q) {
  const get = async (who) => ((await db.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(q.day, who).first()) || { n: 0 }).n;
  return { dev: await get(q.dev), ip: await get(q.ip) };
}
const isOwner = (env, owner) => !!(env.OWNER_CODE && owner && owner === env.OWNER_CODE);

// Reserve one check. Returns { ok, left }.
async function useQuota(env, request, device, owner) {
  if (!env.DB || isOwner(env, owner)) return { ok: true, left: null };
  await ensureUsage(env.DB);
  const q = quotaIds(request, device);
  const c = await counts(env.DB, q);
  if (c.dev >= FREE_DAILY || c.ip >= FREE_DAILY_IP) return { ok: false, left: 0, q };
  const up = 'INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1';
  await env.DB.batch([env.DB.prepare(up).bind(q.day, q.dev), env.DB.prepare(up).bind(q.day, q.ip)]);
  return { ok: true, left: Math.max(0, FREE_DAILY - c.dev - 1), q };
}
// Give the check back when the search itself failed.
async function refundQuota(env, quota) {
  if (!env.DB || !quota || !quota.q) return;
  const down = 'UPDATE usage SET n = MAX(0, n - 1) WHERE day = ? AND who = ?';
  await env.DB.batch([env.DB.prepare(down).bind(quota.q.day, quota.q.dev), env.DB.prepare(down).bind(quota.q.day, quota.q.ip)]);
}
const limitReply = (origin) => json({ error: 'limit', left: 0, limit: FREE_DAILY }, 429, origin);

async function quotaLeft(env, request, origin) {
  let b = {};
  try { b = await request.json(); } catch {}
  if (!env.DB) return json({ left: null, limit: null }, 200, origin);
  if (isOwner(env, b.owner)) return json({ left: null, limit: null, owner: true }, 200, origin);
  await ensureUsage(env.DB);
  const c = await counts(env.DB, quotaIds(request, b.device));
  return json({ left: Math.max(0, FREE_DAILY - c.dev), limit: FREE_DAILY }, 200, origin);
}

async function findPrices(env, request, origin, ctx) {
  let q, device, owner;
  try {
    const body = await request.json();
    q = String(body.query || '').trim().slice(0, 200);
    device = body.device; owner = body.owner;
  } catch {
    return json({ error: 'bad request' }, 400, origin);
  }
  if (!q) return json({ error: 'query missing' }, 400, origin);

  // Same product asked again within a few hours: answer from cache, no new cost.
  const cache = caches.default;
  const key = new Request('https://cache.live-prices/price?q=' + encodeURIComponent(q.toLowerCase()));
  const hit = await cache.match(key);
  if (hit) {
    const cached = await hit.json();
    return json({ ...cached, cached: true }, 200, origin);
  }
  const quota = await useQuota(env, request, device, owner);
  if (!quota.ok) return limitReply(origin);

  const tool = {
    type: 'web_search_20250305',
    name: 'web_search',
    max_uses: 4,
    // No user_location: the API does not support country IL. The prompt asks for Israeli prices instead.
  };
  const messages = [{ role: 'user', content: PRICE_PROMPT(q) }];
  const ask = (t) => callClaude(env, { model: MODEL, max_tokens: 2500, tools: [t], messages });

  let r = await ask(tool);
  // Some models need web search called directly; retry once with that setting.
  if (!r.ok && r.status === 400 && /allowed_callers/.test(r.text)) {
    tool.allowed_callers = ['direct'];
    r = await ask(tool);
  }
  // Long searches can pause; let it continue up to twice.
  for (let n = 0; r.ok && r.data && r.data.stop_reason === 'pause_turn' && n < 1; n++) {
    messages.push({ role: 'assistant', content: r.data.content });
    r = await ask(tool);
  }
  if (!r.ok) { await refundQuota(env, quota); return json({ error: 'price search failed', status: r.status, detail: r.text.slice(0, 300) }, 502, origin); }

  // Read only the text written after the last search, where the final JSON answer is.
  const blocks = (r.data && r.data.content) || [];
  let lastTool = -1;
  blocks.forEach((b, i) => { if (b.type === 'web_search_tool_result' || b.type === 'server_tool_use') lastTool = i; });
  const answer = blocks.slice(lastTool + 1).filter(b => b.type === 'text').map(b => b.text).join('') || textOf(r.data);
  const searches = ((r.data && r.data.content) || []).filter(b => b.type === 'server_tool_use').length;
  let parsed = readJson(answer);
  // If the answer was cut off, still rescue every complete offer in it.
  if (!parsed) {
    const found = [...answer.matchAll(/\{\s*"store"\s*:\s*"([^"]+)"\s*,\s*"price"\s*:\s*"?([\d.,]+)"?\s*,\s*"url"\s*:\s*"([^"]*)"/g)]
      .map(m => ({ store: m[1], price: m[2].replace(/,/g, ''), url: m[3] }));
    if (found.length) parsed = { product: q, offers: found, summary_he: '' };
  }
  if (!parsed) return json({ offers: [], error: 'could not read result', left: quota.left, raw: `searches ${searches} · stop ${r.data && r.data.stop_reason} · ` + answer.slice(-300) }, 200, origin);

  // Accept prices written as text ("₪1,299.90") and offers without a link (fall back to a web search for the store).
  const toPrice = (v) => { const x = Number(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(x) ? x : 0; };
  const rawOffers = Array.isArray(parsed.offers) ? parsed.offers : [];
  const offers = rawOffers
    .map(o => {
      const store = String(o.store || '');
      let url = String(o.url || '');
      if (!/^https?:\/\//.test(url)) url = 'https://www.google.com/search?q=' + encodeURIComponent(store + ' ' + q);
      return { store, price: toPrice(o.price), url, note: String(o.note || '') };
    })
    .filter(o => o.store && o.price > 0)
    .sort((a, b) => a.price - b.price)
    .slice(0, 5);
  const result = { product: String(parsed.product || q), offers, summary_he: String(parsed.summary_he || ''), checked_at: new Date().toISOString() };
  const left = quota.left;
  if (!offers.length) result.raw = `searches ${searches} · offers ${rawOffers.length} · ` + answer.slice(-250);

  if (offers.length) {
    const store = new Response(JSON.stringify(result), { headers: { 'Cache-Control': 'max-age=' + PRICE_CACHE_SECONDS } });
    ctx.waitUntil(cache.put(key, store));
  }
  return json({ ...result, left }, 200, origin);
}

// ---------- Ordering from abroad (Amazon, AliExpress, eBay) ----------
// Israeli personal-import rules. They change often: update these numbers when the law changes.
const VAT_FREE_USD = 150;   // no VAT on a parcel worth up to this (item + shipping)
const CUSTOMS_FROM_USD = 500; // above this, customs may be added on top of VAT
const VAT_RATE = 0.18;
const FALLBACK_USD_ILS = 3.7;

const ABROAD_PROMPT = (q) => `Find this exact product on Amazon, AliExpress and eBay, for delivery to Israel: "${q}".
Only NEW, complete items in the original box (not used, refurbished, open box, no box, parts, cases or accessories only, and never replicas). For each site, find the best matching listing and its price in US dollars, and the shipping cost to Israel if the page shows it.
Then answer with ONLY one JSON object, no comments, no markdown, never a " character inside a value:
{"offers": [{"site": "Amazon", "title": "short listing title, up to 8 words", "price_usd": 19.99, "shipping_usd": 5.5, "url": "https://...", "delivery": "e.g. 10-20 days, or empty"}]}
Use shipping_usd null when unknown. Up to 4 offers, cheapest first. Use only prices you actually saw in the search results, never estimate. If nothing reliable was found, return an empty offers list.`;

async function usdIls(ctx) {
  const cache = caches.default;
  const key = new Request('https://cache.live-prices/usd-ils');
  const hit = await cache.match(key);
  if (hit) return Number(await hit.text()) || FALLBACK_USD_ILS;
  try {
    // Bank of Israel representative rate (an official public source), instead of a third-party rate API that requires a credit link
    const r = await fetch('https://boi.org.il/PublicApi/GetExchangeRate?key=USD', { signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    const rate = Number(j && (j.currentExchangeRate || j.CurrentExchangeRate));
    if (rate > 2 && rate < 6) {
      ctx.waitUntil(cache.put(key, new Response(String(rate), { headers: { 'Cache-Control': 'max-age=43200' } })));
      return rate;
    }
  } catch {}
  return FALLBACK_USD_ILS;
}

// Search Amazon, AliExpress and eBay; total to Israel with shipping and VAT. Used by /abroad and by /live.
async function abroadCore(env, ctx, q) {
  const tool = {
    type: 'web_search_20250305', name: 'web_search', max_uses: 4,
    allowed_domains: ['amazon.com', 'aliexpress.com', 'ebay.com', 'amazon.co.uk', 'amazon.de'],
  };
  const messages = [{ role: 'user', content: ABROAD_PROMPT(q) }];
  const ask = (t) => callClaude(env, { model: MODEL, max_tokens: 4000, tools: [t], messages }, { feature: 'abroad' });
  let r = await ask(tool);
  if (!r.ok && r.status === 400 && /allowed_callers/.test(r.text)) { tool.allowed_callers = ['direct']; r = await ask(tool); }
  for (let n = 0; r.ok && r.data && r.data.stop_reason === 'pause_turn' && n < 1; n++) {
    messages.push({ role: 'assistant', content: r.data.content });
    r = await ask(tool);
  }
  if (!r.ok) return { error: r.status, text: r.text };
  const blocks = (r.data && r.data.content) || [];
  let lastTool = -1;
  blocks.forEach((b, i) => { if (b.type === 'web_search_tool_result' || b.type === 'server_tool_use') lastTool = i; });
  const answer = blocks.slice(lastTool + 1).filter(b => b.type === 'text').map(b => b.text).join('') || textOf(r.data);
  let parsed = readJson(answer);
  if (!parsed) {
    const found = [...answer.matchAll(/\{\s*"site"\s*:\s*"([^"]+)"\s*,\s*"title"\s*:\s*"([^"]*)"\s*,\s*"price_usd"\s*:\s*"?([\d.,]+)"?\s*,\s*"shipping_usd"\s*:\s*"?([\d.,]+|null)"?\s*,\s*"url"\s*:\s*"([^"]*)"/g)]
      .map(m => ({ site: m[1], title: m[2], price_usd: m[3], shipping_usd: m[4], url: m[5] }));
    if (found.length) parsed = { offers: found };
  }
  if (!parsed) { const sv = salvage(answer); if (sv && sv.offers.length) parsed = sv; }
  const rate = await usdIls(ctx);
  const usd = (v) => { const x = Number(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(x) && x > 0 ? x : 0; };
  const offers = ((parsed && parsed.offers) || []).map(o => {
    const price = usd(o.price_usd);
    const shipKnown = !(o.shipping_usd === null || o.shipping_usd === undefined || o.shipping_usd === 'null' || o.shipping_usd === '');
    const ship = shipKnown ? usd(o.shipping_usd) : 0;
    const total = price + ship;
    const vat = total > VAT_FREE_USD ? total * VAT_RATE : 0;
    const url = String(o.url || '');
    return {
      site: clean(o.site, 30), title: clean(o.title, 80), delivery: clean(o.delivery, 40),
      url: /^https?:\/\//.test(url) ? url : 'https://www.google.com/search?q=' + encodeURIComponent(o.site + ' ' + q),
      price_ils: Math.round(price * rate * 10) / 10,
      shipping_ils: shipKnown ? Math.round(ship * rate * 10) / 10 : null,
      vat_ils: Math.round(vat * rate * 10) / 10,
      total_ils: Math.round((total + vat) * rate * 10) / 10,
      customs_possible: total > CUSTOMS_FROM_USD,
    };
  }).filter(o => o.site && o.price_ils > 0).sort((a, b) => a.total_ils - b.total_ils).slice(0, 4);
  return { offers, rate, answer };
}

async function findAbroad(env, request, origin, ctx) {
  let q, device, owner;
  try { const b = await request.json(); q = clean(b.query, 200); device = b.device; owner = b.owner; } catch { return json({ error: 'bad request' }, 400, origin); }
  if (!q) return json({ error: 'query missing' }, 400, origin);
  const cache = caches.default;
  const key = new Request('https://cache.live-prices/abroad?q=' + encodeURIComponent(q.toLowerCase()));
  const hit = await cache.match(key);
  if (hit) return json({ ...(await hit.json()), cached: true }, 200, origin);
  const quota = await useQuota(env, request, device, owner);
  if (!quota.ok) return limitReply(origin);
  const a = await abroadCore(env, ctx, q);
  if (a.error) { await refundQuota(env, quota); return json({ error: 'abroad search failed', status: a.error }, 502, origin); }
  const result = { offers: a.offers, rate: a.rate, vat_free_usd: VAT_FREE_USD, checked_at: new Date().toISOString() };
  if (!a.offers.length) result.raw = String(a.answer || '').slice(-250);
  else ctx.waitUntil(cache.put(key, new Response(JSON.stringify(result), { headers: { 'Cache-Control': 'max-age=' + PRICE_CACHE_SECONDS } })));
  return json({ ...result, left: quota.left }, 200, origin);
}

// ---------- Prices reported by users (shops with no online prices: kiosks, boutiques, local stores) ----------
// Needs a Cloudflare D1 database bound to this Worker as DB. The table is created automatically.
const REPORT_DAYS = 30;

async function ensureTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_key TEXT NOT NULL,
    product_name TEXT,
    price REAL NOT NULL,
    store TEXT NOT NULL,
    lat REAL, lng REAL,
    device TEXT,
    created_at INTEGER NOT NULL)`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS reports_key ON reports (product_key, created_at)').run();
}

const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : null; };

function km(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

async function forgetDevice(env, request, origin) {
  if (!env.DB) return json({ error: 'db' }, 503, origin);
  let b = {}; try { b = await request.json(); } catch {}
  const device = /^[a-z0-9]{8,40}$/i.test(String(b.device || '')) ? String(b.device) : '';
  if (!device) return json({ error: 'device' }, 400, origin);
  await ensureUsage(env.DB);
  const ipk = 'forget:' + (request.headers.get('CF-Connecting-IP') || 'x');
  if ((await usageN(env, today(), ipk)) >= 10) return json({ error: 'too many' }, 429, origin);
  await bump(env, today(), ipk, 1);
  const done = {};
  const run = async (name, sql, ...args) => { try { const r = await env.DB.prepare(sql).bind(...args).run(); done[name] = (r && r.meta && r.meta.changes) || 0; } catch { done[name] = 'none'; } };
  for (const t of ['watches', 'deal_codes', 'deal_reports', 'devices', 'active', 'user_reports', 'subs']) await run(t, `DELETE FROM ${t} WHERE device = ?`, device);
  // LEGAL HOLD (privacy incident 5.12–11.12.2026, CLAUDE.md §15): rows in `reports` are evidence and are not deleted here.
  // The request is recorded for the owner (device id in `note`, which the anonymising step below leaves), who deletes
  // the rows after the investigation and tells the person.
  try { const h = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE device = ?').bind(device).first();
    if (h && h.n > 0) { await noticeTable(env); await env.DB.prepare("INSERT INTO notices (kind, text, status, note, t) VALUES ('forget_hold', ?, 'new', ?, ?)").bind('בקשת מחיקה: ' + h.n + ' רשומות בטבלת reports נשמרות כראיה לאירוע הפרטיות עד סיום הבדיקה. למחוק אחרי הבדיקה ולהודיע לפונה.', device, Date.now()).run(); done.reports = 'held: ' + h.n; } } catch { done.reports = 'none'; }
  const dc = await devCode(env, device);
  for (const t of ['devices', 'active']) await run(t + '_coded', `DELETE FROM ${t} WHERE device = ?`, dc);
  await run('notices', 'UPDATE notices SET device = NULL WHERE device = ?', device);
  await run('usage', "DELETE FROM usage WHERE who LIKE ? OR who LIKE ?", '%:' + device, device);
  return json({ ok: true, deleted: done }, 200, origin);
}
async function addReport(env, request, origin) {
  // Closed for good (privacy incident 5.12–11.12.2026): price reports with location are no longer accepted, whatever route
  // reaches this. The old rows stay untouched as evidence (CLAUDE.md §15). Nothing below this line runs.
  return json({ error: 'gone', why: 'location reports are closed' }, 410, origin);
  // eslint-disable-next-line no-unreachable
  if (!env.DB) return json({ error: 'db missing' }, 501, origin);
  let b;
  try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const key = clean(b.product_key, 120).toLowerCase();
  const price = num(b.price);
  const store = clean(b.store, 60);
  const device = clean(b.device, 40);
  let lat = num(b.lat), lng = num(b.lng);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) { lat = null; lng = null; }
  if (!key || !store || !(price > 0 && price < 200000)) return json({ error: 'missing fields' }, 400, origin);

  await ensureTable(env.DB);
  // Simple abuse guard: at most 40 reports per device per hour.
  const hourAgo = Date.now() - 3600_000;
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE device = ? AND created_at > ?').bind(device, hourAgo).first();
  if (n >= 40) return json({ error: 'too many reports' }, 429, origin);

  await env.DB.prepare('INSERT INTO reports (product_key, product_name, price, store, lat, lng, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(key, clean(b.product_name, 120), price, store, lat, lng, device, Date.now()).run();
  return json({ ok: true }, 200, origin);
}


// ---------- "What's wrong?" reports from the results screen ----------
// Each report is kept for the owner to see in the admin page. When two different phones report the same
// store for the same product (wrong price, link that doesn't lead to the product, store doesn't sell it)
// within 14 days, that store's offer is removed from the shared memory, so nobody else sees it; the next
// check reads the store's page again. One report alone changes nothing, so a single person can't hide a store.
const FLAG_KINDS = /^(price|link|other_product|no_stock|outdated|other)$/;
// ---------- Notices: rights, takedown, wrong price, outdated information ----------
// One inbox in the admin page for everything a person or a business asks us to fix or remove.
// A notice never removes anything by itself: the owner reads it and decides (a takedown can't be abused to hide a competitor).
// Contact details are optional, used only to answer, and erased a year after the notice is closed.
const NOTICE_KINDS = /^(rights|takedown|price|outdated|other)$/;
async function noticeTable(env) { await env.DB.prepare("CREATE TABLE IF NOT EXISTS notices (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, url TEXT, text TEXT NOT NULL, contact TEXT, lang TEXT, status TEXT NOT NULL DEFAULT 'new', note TEXT, device TEXT, t INTEGER NOT NULL, done_t INTEGER)").run(); }
/* ===== My car: the Ministry of Transport's open vehicle registry (data.gov.il), looked up by plate =====
   Official public data: make, model, year, fuel, tyre sizes, licence (test) validity. The plate is not stored on the server;
   answers are cached for a day by a hash of the plate. 20 lookups a day per phone, 3,000 a day in all. */
const CAR_RES = '053cea08-09bc-40ec-8f7a-156f0677aff3';
async function carLookup(env, request, origin) {
  if (request.method !== 'POST') return json({ error: 'post only' }, 405, origin);
  let b; try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const plate = String(b.plate || '').replace(/\D/g, '');
  if (!/^\d{5,8}$/.test(plate)) return json({ error: 'plate' }, 400, origin);
  // free source: only its own switch stops it (the 'all paid features' switch does not)
  await isOff(env, 'src_cars'); if (FLAGS && (FLAGS['off:src_cars'] === '1' || (FLAGS['on:src_cars'] !== '1' && !globalThis.CHIPI_SOURCES_ON))) return json({ error: 'off' }, 503, origin);
  const device = /^[a-z0-9]{8,40}$/i.test(String(b.device || '')) ? String(b.device) : (request.headers.get('cf-connecting-ip') || 'x');
  const d = today(); await ensureUsage(env.DB);
  if (await usageN(env, d, 'car:' + device) >= 20) return json({ error: 'too many' }, 429, origin);
  if (await usageN(env, d, 'car:all') >= 3000) return json({ error: 'busy' }, 429, origin);
  // Nothing about the lookup is kept on the server: no plate, no code derived from it, no answer cache.
  await bump(env, d, 'car:' + device, 1); await bump(env, d, 'car:all', 1);
  let rec = null;
  try {
    const r = await fetch('https://data.gov.il/api/3/action/datastore_search?resource_id=' + CAR_RES + '&filters=' + encodeURIComponent(JSON.stringify({ mispar_rechev: +plate })) + '&limit=1', { headers: { 'user-agent': 'Chipi/1.0 (price comparison; contact via app)' }, signal: AbortSignal.timeout(8000) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.success) return json({ error: 'source', status: r.status }, 502, origin);
    rec = ((j.result && j.result.records) || [])[0] || null;
  } catch { return json({ error: 'source' }, 502, origin); }
  const f = (k) => rec && rec[k] != null ? String(rec[k]).trim() : '';
  const out = rec ? { found: true, make: f('tozeret_nm'), model: f('kinuy_mishari') || f('degem_nm'), year: f('shnat_yitzur'), fuel: f('sug_delek_nm'), trim: f('ramat_gimur'),
    tyre_front: f('zmig_kidmi'), tyre_rear: f('zmig_ahori') || f('zmig_achori'), test_last: f('mivchan_acharon_dt').slice(0, 10), licence_until: f('tokef_dt').slice(0, 10),
    source: 'data.gov.il · משרד התחבורה · מאגר מספרי רישוי של כלי רכב פרטיים ומסחריים', at: new Date().toISOString().slice(0, 10) } : { found: false, source: 'data.gov.il · משרד התחבורה · מאגר מספרי רישוי של כלי רכב פרטיים ומסחריים' };
  return json(out, 200, origin);
}
async function addNotice(env, request, origin) {
  if (request.method !== 'POST') return json({ error: 'post only' }, 405, origin);
  if (!env.DB) return json({ error: 'db missing' }, 501, origin);
  let b; try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const kind = String(b.kind || ''), text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  if (!NOTICE_KINDS.test(kind) || text.length < 5) return json({ error: 'missing fields' }, 400, origin);
  const u = String(b.url || '').trim(), url = /^https?:\/\/\S{3,}$/.test(u) ? u.slice(0, 400) : '';
  const device = /^[a-z0-9]{8,40}$/i.test(String(b.device || '')) ? String(b.device) : '';
  // spam guards: a hidden field people never fill, a minimum time to write, at most 3 links, and limits per device and per network
  if (String(b.website || '').trim() || (b.ms != null && +b.ms < 3000)) return json({ ok: true, id: 0 }, 200, origin);
  if ((text.match(/https?:\/\//g) || []).length > 3) return json({ error: 'too many links' }, 400, origin);
  const ip = request.headers.get('cf-connecting-ip') || 'x', net = 'notice-net:' + (ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip);
  const who = 'notice:' + (device || ip), d = today();
  await noticeTable(env); await ensureUsage(env.DB);
  if (await usageN(env, d, who) >= 5 || await usageN(env, d, net) >= 10) return json({ error: 'too many' }, 429, origin);
  await bump(env, d, net, 1);
  // Round 17: one wide network may send at most 60 notices a day, and rights / takedown notices keep 50 places of their own,
  // so a bot cannot block the channel the law expects to stay open for rights holders
  if (!(await netShare(env, 'notice', ip, 60))) return json({ error: 'too many' }, 429, origin);
  if (await usageN(env, d, 'notice:all') >= (/^(rights|takedown)$/.test(kind) ? 350 : 300)) return json({ error: 'busy' }, 429, origin);
  await bump(env, d, who, 1); await bump(env, d, 'notice:all', 1);
  const r = await env.DB.prepare('INSERT INTO notices (kind, url, text, contact, lang, device, t) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id').bind(kind, url, text, clean(b.contact, 120), clean(b.lang, 5), device, Date.now()).first();
  if (/^(rights|takedown)$/.test(kind)) await notifyOwner(env, 'צ׳יפי: התקבלה פנייה ' + (kind === 'rights' ? 'על הפרת זכויות' : 'לבקשת הסרת תוכן') + ' (#' + (r && r.id) + '). הפרטים בלוח הניהול, בפניות.').catch(() => {});
  return json({ ok: true, id: r && r.id }, 200, origin);
}
async function flagTable(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS user_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, pk TEXT, q TEXT, name TEXT, kind TEXT, store TEXT, host TEXT, url TEXT, price REAL, device TEXT, net TEXT, t INTEGER, done INTEGER DEFAULT 0, outcome TEXT)').run();
  for (const c of ['net TEXT', 'outcome TEXT']) { try { await env.DB.prepare('ALTER TABLE user_reports ADD COLUMN ' + c).run(); } catch {} }
}
async function addFlag(env, request, origin) {
  if (!env.DB) return json({ error: 'db missing' }, 501, origin);
  let b; try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const kind = String(b.r || ''), q = clean(b.q || b.n, 120), device = /^[a-z0-9]{8,40}$/i.test(String(b.device || '')) ? String(b.device) : '';
  if (!FLAG_KINDS.test(kind) || !q || !device) return json({ error: 'missing fields' }, 400, origin);
  let host = ''; const url = /^https:\/\//.test(String(b.url || '')) ? String(b.url).slice(0, 300) : '';
  try { host = url ? new URL(url).hostname.replace(/^www\./, '') : ''; } catch {}
  if (!(await netShare(env, 'flag', request.headers.get('CF-Connecting-IP'), 500))) return json({ error: 'busy', why: 'too many reports from your network today' }, 429, origin);
  if (!(await dayCeiling(env, 'flag~all', 2000))) return json({ error: 'busy', why: 'too many reports today' }, 429, origin);
  await flagTable(env);
  const pk = prodKey(q), now = Date.now();
  const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM user_reports WHERE device = ? AND t > ?').bind(device, now - 3600_000).first();
  if (mine && mine.n >= 20) return json({ error: 'too many reports' }, 429, origin);
  const same = await env.DB.prepare('SELECT COUNT(*) AS n FROM user_reports WHERE device = ? AND pk = ? AND kind = ? AND t > ?').bind(device, pk, kind, now - 86400_000).first();
  if (same && same.n) return json({ ok: true, dup: true }, 200, origin);
  const ip = request.headers.get('cf-connecting-ip') || '', net = ip.includes(':') ? ip.split(':').slice(0, 3).join(':') : ip.split('.').slice(0, 3).join('.');
  await env.DB.prepare('INSERT INTO user_reports (pk, q, name, kind, store, host, url, price, device, net, t) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(pk, q, clean(b.n, 120), kind, clean(b.store, 60), host, url, Number(b.price) > 0 ? Number(b.price) : null, device, net, now).run();
  // A report is checked against the store's own page right away (free: one page read), instead of trusting the reporter.
  // - The page still shows the product at that price: nothing changes, the report is marked "page re-read: still ₪X".
  // - The page shows another price, or out of stock: the shared memory is corrected to what the page says now.
  // - The page is gone or is another product: the offer is removed.
  // - The store blocks reading: 2 phones on 2 different networks within 14 days mark the offer "needs checking" (it is not removed).
  // At most 12 re-reads per store per hour, so reports can't be used to hammer a store's site.
  let removed = false, outcome = '';
  if (host && /^(price|link|no_stock|outdated)$/.test(kind)) {
    const keys = ['live:' + liveKey(q), 'live:' + liveKey(q) + ':style'];
    const rows = [];
    for (const k of keys) { const row = await env.DB.prepare('SELECT v FROM memory WHERE k = ?').bind(k).first().catch(() => null); if (row) { try { rows.push([k, JSON.parse(row.v)]); } catch {} } }
    const same = o => o && (String(o.host || '').replace(/^www\./, '') === host || (o.url && o.url.includes(host)));
    const offer = rows.map(([, v]) => [...(v.verified || []), ...(v.unverified || [])].find(same)).find(Boolean);
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM user_reports WHERE host = ? AND t > ? AND done > 0').bind(host, now - 3600_000).first().catch(() => null);
    let page = null;
    if (offer && offer.url && !(recent && recent.n >= 12)) page = await checkPage({ ...offer, status: undefined }, q, '', env).catch(() => null);
    const save = async fn => { for (const [k, v] of rows) { const before = JSON.stringify(v); fn(v); if (JSON.stringify(v) !== before) await env.DB.prepare('UPDATE memory SET v = ? WHERE k = ?').bind(JSON.stringify(v), k).run(); } };
    if (page && page.status === 'gone') {
      await save(v => { v.verified = (v.verified || []).filter(o => !same(o)); v.unverified = (v.unverified || []).filter(o => !same(o)); }); removed = true; outcome = 'gone';
    } else if (page && page.status === 'verified' && page.price > 0) {
      const pageSame = samePro(q, '', page.page_name || '', page.page_name || '') && !latinMiss(q, page.page_name).brand;
      if (!pageSame) { await save(v => { v.verified = (v.verified || []).filter(o => !same(o)); v.unverified = (v.unverified || []).filter(o => !same(o)); }); removed = true; outcome = 'other_product'; }
      else if (Math.abs(page.price - Number(offer.price)) / Math.max(1, Number(offer.price)) > 0.02 || !!page.out !== !!offer.out) {
        await save(v => { for (const o of (v.verified || [])) if (same(o)) { o.price = page.price; o.out = !!page.out; o.stock = page.stock || o.stock || ''; } }); outcome = 'updated:' + page.price + (page.out ? ':out' : '');
      } else outcome = 'confirmed:' + page.price;
    } else {
      // The page can't be read: fall back to counting reports, from different phones on different networks.
      const n = await env.DB.prepare("SELECT COUNT(DISTINCT device) AS d, COUNT(DISTINCT net) AS nn FROM user_reports WHERE pk = ? AND host = ? AND kind IN ('price','link','no_stock','outdated') AND (outcome IS NULL OR outcome IN ('unreadable','busy')) AND t > ?").bind(pk, host, now - 14 * 86400_000).first();
      // Reports alone don't prove a mistake: the offer stays, marked "needs checking" and shown after the others, until the page can be read again.
      if (n && n.d >= 2 && n.nn >= 2) { await save(v => { for (const o of [...(v.verified || []), ...(v.unverified || [])]) if (same(o)) o.flagged = true; }); outcome = 'reports'; }
      else outcome = page ? 'unreadable' : (offer ? 'busy' : 'not_in_memory');
    }
    await env.DB.prepare('UPDATE user_reports SET done = ?, outcome = ? WHERE id = (SELECT MAX(id) FROM user_reports WHERE device = ? AND pk = ?)').bind(removed ? 1 : (outcome.startsWith('confirmed') || outcome.startsWith('updated') ? 2 : 0), outcome, device, pk).run();
  }
  return json({ ok: true, removed, outcome }, 200, origin);
}

async function listReports(env, request, origin) {
  if (!env.DB) return json({ error: 'db missing', reports: [] }, 200, origin);
  let b;
  try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const key = clean(b.product_key, 120).toLowerCase();
  if (!key) return json({ reports: [] }, 200, origin);
  const lat = num(b.lat), lng = num(b.lng);

  await ensureTable(env.DB);
  const since = Date.now() - REPORT_DAYS * 86400_000;
  const { results } = await env.DB.prepare(
    'SELECT store, price, lat, lng, created_at FROM reports WHERE product_key = ? AND created_at > ? ORDER BY created_at DESC LIMIT 200'
  ).bind(key, since).all();

  // Keep the newest report per store, then cheapest first.
  const seen = new Map();
  for (const r of results) {
    const k = r.store.toLowerCase() + '|' + (r.lat === null ? '' : r.lat.toFixed(3) + ',' + r.lng.toFixed(3));
    if (!seen.has(k)) seen.set(k, r);
  }
  const reports = [...seen.values()].map(r => ({
    store: r.store, price: r.price, lat: r.lat, lng: r.lng, at: r.created_at,
    km: lat !== null && lng !== null && r.lat !== null ? Math.round(km(lat, lng, r.lat, r.lng) * 10) / 10 : null,
  })).sort((a, c) => a.price - c.price).slice(0, 20);
  return json({ reports }, 200, origin);
}

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-admin-key, x-admin-code, x-admin-session, x-admin-recovery',
    'Vary': 'Origin',
    'Access-Control-Expose-Headers': 'x-chipi-eco',
  };
}

// Quick takedown: a site the owner blocked (admin action 'block') is removed from every answer the app gets,
// at once and without a deploy: any item whose link is on that site is dropped.
function blockedHosts() { return Object.keys(FLAGS || {}).filter(k => k.startsWith('block:') && FLAGS[k] === '1').map(k => k.slice(6)); }
function dropBlocked(body) {
  const B = blockedHosts(); if (!B.length) return body;
  const hit = o => { for (const k of ['url', 'u', 'link', 'href']) { const v = o && o[k]; if (typeof v === 'string' && /^https?:/.test(v)) { try { const h = new URL(v).hostname.replace(/^www\./, ''); if (B.some(b => h === b || h.endsWith('.' + b))) return true; } catch {} } } return false; };
  const walk = (x, d) => { if (d > 6 || !x || typeof x !== 'object') return x; if (Array.isArray(x)) return x.filter(i => !hit(i)).map(i => walk(i, d + 1)); const o = {}; for (const k in x) o[k] = walk(x[k], d + 1); return o; };
  try { return walk(body, 0); } catch { return body; }
}
function json(body, status, origin) {
  // economy mode (most of today's free requests are used): the app is told to skip anything optional until tomorrow,
  // so searches, the basket and safety information keep working instead of the server stopping for everyone
  const eco = FLAGS && FLAGS.eco === today() ? { 'x-chipi-eco': '1' } : {};
  if (FLAGS && status === 200 && body && typeof body === 'object') body = dropBlocked(body);
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin), ...eco },
  });
}


// ---------- Chipi app: general AI endpoint ----------
// The Chipi page sends its own prompt (and sometimes a photo) and gets the JSON answer back.
const CHIPI_MODEL = 'claude-haiku-5-5'; // fast and cheap; 'claude-sonnet-5-5' is slower but more thorough
const CHIPI_DAILY_IP = 60; // AI answers per internet connection per day

async function chipiQuota(env, request) {
  if (!env.DB) return { ok: true };
  await ensureUsage(env.DB);
  const ip = 'chipi:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
  const day = new Date().toISOString().slice(0, 10);
  const row = await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(day, ip).first();
  if (row && row.n >= CHIPI_DAILY_IP) return { ok: false };
  await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1').bind(day, ip).run();
  return { ok: true };
}

async function chipiIdentify(env, request, origin) {
  let prompt, image, mime;
  try {
    const b = await request.json();
    prompt = String(b.prompt || '').slice(0, 12000);
    image = b.image ? String(b.image) : '';
    mime = /^image\/(png|jpeg|webp|gif)$/.test(b.mime || '') ? b.mime : 'image/jpeg';
  } catch {
    return json({ error: 'bad request' }, 400, origin);
  }
  if (!prompt) return json({ error: 'prompt missing' }, 400, origin);
  if (image.length > MAX_IMAGE_BYTES) return json({ error: 'image too large' }, 413, origin);
  // Same text search again within a few hours: answer from cache, instantly and for free.
  let cacheKey = null;
  if (!image) {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(prompt)))].map(b => b.toString(16).padStart(2, '0')).join('');
    cacheKey = new Request('https://cache.chipi/identify/' + hash);
    const hit = await caches.default.match(cacheKey);
    if (hit) return json(await hit.json(), 200, origin);
  }
  const q = await chipiQuota(env, request);
  if (!q.ok) return json({ error: 'limit' }, 429, origin);
  if (!(await budgetOk(env))) return json({ error: 'budget' }, 429, origin);

  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: mime, data: image } });
  content.push({ type: 'text', text: prompt });
  const r = await callClaude(env, { model: CHIPI_MODEL, max_tokens: 3000, messages: [{ role: 'user', content }] }, { feature: 'identify', assist: true });   // photo ID is cheap: it shares the helper's reserved 15% of the day, so price checks can't use it all
  if (!r.ok) return json(r.budget ? { error: 'budget' } : { error: 'ai failed', status: r.status }, r.budget ? 429 : 502, origin);
  const parsed = readJson(textOf(r.data));
  if (!parsed) return json({ error: 'could not read result' }, 502, origin);
  if (cacheKey && parsed.name) {
    try { await caches.default.put(cacheKey, new Response(JSON.stringify(parsed), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=' + PRICE_CACHE_SECONDS } })); } catch {}
  }
  return json(parsed, 200, origin);
}

// ---------- Chipi app: live prices checked on each store's own product page ----------
// 1. Claude searches the web for product pages of this exact product on Israeli store websites.
// 2. The worker opens every page itself and reads the price written on it right now
//    (schema.org JSON-LD, product meta tags, itemprop="price", or the ₪ price shown on the page).
// 3. Only a price read from the store's page counts as verified. Pages that block us are returned
//    separately as "found, not verified", and never ranked as the cheapest.
const LIVE_DAILY_IP = 40;
const LIVE_CACHE_SECONDS = 2 * 60 * 60;
const NOT_STORES = /(^|\.)(google\.|facebook\.com|instagram\.com|tiktok\.com|youtube\.com|zap\.co\.il|wisebuy\.co\.il|pricez\.co\.il|chp\.co\.il|yad2\.co\.il|wikipedia\.org|reddit\.com|ynet\.co\.il|walla\.co\.il|pinterest\.)/i;
const SEARCH_PAGE = /[?&](q|s|search|keyword|kw|text|searchtext|query)=|\/search\b|catalogsearch|\/category\b|\/categories\b/i;

const LIVE_PROMPT = (q, he, hint) => `Find where this exact product is sold online in Israel right now: "${q}"${he && he !== q ? ` (in Hebrew: "${he}")` : ''}.
${hint ? `Stores that may carry it: ${hint}. Check them, and any other Israeli store that sells it.` : ''}
Search in Hebrew and in English. You may use price-comparison sites such as zap.co.il only to discover which stores sell it.
I need the PRODUCT PAGE of this product on each store's own website: the page of this one product with its price and a buy button.
Never give a search-results page, a category page, Google, Facebook, Instagram or zap.co.il.
Answer with ONLY one JSON object, no markdown, never a " character inside a value:
{"offers":[{"store":"store name as Israelis know it, in Hebrew","store_en":"store name in Latin letters as on its signs","url":"https://store-site/... product page","price":123.9,"match":"exact or similar","diff":"if similar: what is different, up to 6 words in Hebrew"}]}
Up to 8 offers, from different stores. Look hard for the EXACT same product (same brand, model, size, colour). Only if a store does not sell the exact one, you may give its closest similar product with match "similar". Use only URLs you actually saw in the search results. Price in ILS as shown in the result, or null if you did not see it.`;

const STORES_PROMPT = (q, he, hint, style) => `Find where this exact product is sold online in Israel right now, checking stores one by one: "${q}"${he && he !== q ? ` (Hebrew: "${he}")` : ''}.${style ? ' The shopper photographed a clothing or shoe item without its label, so the exact model is not known: find the same kind of item in the same style and colour in Israeli fashion stores, and mark each as "similar" with diff describing the item.' : ''}
Search each of these stores directly (for example with site:ksp.co.il): ${hint || 'the main Israeli chains for this kind of product, for example: electronics KSP, Ivory, Bug, Machsanei Hashmal, Shekem Electric, iDigital; pharmacy and beauty Super-Pharm, Be, Good Pharm; food and drink Shufersal, Rami Levy, Tiv Taam, Yochananof, Paneco, Wine Route; home Home Center, Ace, Vardinon, Naaman; fashion Terminal X, Factory 54, Hamashbir; toys and baby Toys R Us, Shilav; books Steimatzky, Tzomet Sfarim; pets the big pet-supply chains'} — and also other Israeli stores, chains, boutiques and small shops that sell this kind of product. Search in Hebrew and in English; you may use zap.co.il only to discover which stores sell it.
For each store that sells it, give the PRODUCT PAGE on the store's own website (never a search or category page).
Answer with ONLY one JSON object, no markdown, never a " character inside a value:
{"offers":[{"store":"store name in Hebrew","store_en":"Latin name","url":"https://...","price":123.9,"match":"exact or similar","diff":"if similar: what is different, up to 6 words in Hebrew","ship":29,"days":"2-4"}]}
For food, drinks, cleaning and other supermarket items: also check the online supermarkets (Shufersal online, Rami Levy online, Yochananof, Carrefour, Victory, Osher Ad, Yenot Bitan, Tiv Taam, Wolt Market). If a store sells only a pack (for example 6 or 24 cans), list it as "similar" with diff "מארז של 6" (the real count), and give the pack price as shown.
ship = home delivery price in shekels for this item as the store states it (0 if free at this price, null if not stated). days = delivery time in days as the store states it, null if not stated.
Up to 10 offers from different stores. Use only URLs you saw in the search results.`;

// A price far away from all the others is a wrong reading: drop it (changes the list in place).
function dropOdd(list) {
  const ps = (list || []).map(v => v.price).sort((x, y) => x - y);
  if (ps.length < 3) return list;
  const med = ps[Math.floor(ps.length / 2)];
  for (let i = list.length - 1; i >= 0; i--) if (list[i].price < med * 0.3 || list[i].price > med * 3.5) list.splice(i, 1);
  return list;
}
// We say who we are: a normal phone browser string plus Chipi's name and address.
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 ChipiPriceCheck/1.0 (+https://yestrin31-boop.github.io/Live-prices/)';

// Delivery price as a number of shekels: 0 = free, null = unknown.
function shipNum(v) {
  if (v === 0 || v === '0') return 0;
  if (v == null || v === '') return null;
  if (/free|חינם/i.test(String(v))) return 0;
  const n = toNum(v);
  return n != null && n >= 0 && n < 500 ? n : null;
}
// "Free delivery over 299 ₪" written on the store's page.
function freeShipOver(text) {
  const t = String(text || '');
  const m = t.match(/משלוח(?:ים)?\s+(?:חינם|חינמי)[^0-9₪]{0,25}?(?:מעל|מ-|בקני[יה]+\s+(?:מעל|מ-?|של))\s*₪?\s*(\d{2,4})/) || t.match(/free (?:shipping|delivery)[^0-9₪$]{0,20}?(?:over|above|from|on orders over)\s*₪?\s*(\d{2,4})/i);
  return m ? Number(m[1]) : null;
}

// A cut-off answer: keep every complete {...} object in it.
function salvage(text) {
  const items = [];
  for (const m of String(text || '').matchAll(/\{[^{}]*\}/g)) {
    let o = null;
    try { o = JSON.parse(m[0]); } catch { try { o = JSON.parse(m[0].replace(/([\u0590-\u05FF])"(?=[\u0590-\u05FF])/g, '$1״')); } catch {} }
    if (o && typeof o === 'object') items.push(o);
  }
  const offers = items.filter(o => o.url), branches = items.filter(o => !o.url && (o.address || o.name));
  return offers.length || branches.length ? { offers, branches } : null;
}

async function searchJson(env, prompt, maxUses, feat, sub) {
  const tool = { type: 'web_search_20250305', name: 'web_search', max_uses: maxUses || 4 };
  const messages = [{ role: 'user', content: prompt }];
  const meter = { micro: 0, searches: 0, calls: 0 };
  const ask = async () => { const x = await callClaude(env, { model: CHIPI_MODEL, max_tokens: 5000, tools: [tool], messages }, { feature: feat || 'live', sub }); meter.calls++; if (x.data && x.data.usage) { meter.micro += costMicro(x.data.usage); meter.searches += (x.data.usage.server_tool_use && x.data.usage.server_tool_use.web_search_requests) || 0; } return x; };
  let r = await ask();
  if (!r.ok && r.status === 400 && /allowed_callers/.test(r.text)) { tool.allowed_callers = ['direct']; r = await ask(); }
  for (let n = 0; r.ok && r.data && r.data.stop_reason === 'pause_turn' && n < 1; n++) {
    // A second round may only use the searches left, so one check never goes over its search count (and its cost).
    const used = (r.data.usage && r.data.usage.server_tool_use && r.data.usage.server_tool_use.web_search_requests) || tool.max_uses;
    tool.max_uses = Math.max(0, (maxUses || 4) - used);
    if (!tool.max_uses) break;
    messages.push({ role: 'assistant', content: r.data.content });
    r = await ask();
  }
  if (!r.ok) return { error: r.status + ' ' + String(r.text || '').slice(0, 200), meter };
  const blocks = (r.data && r.data.content) || [];
  // Every URL that really appeared in the search results: an answer URL not in this set was made up.
  const seen = new Set();
  blocks.forEach(b => { if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) b.content.forEach(x => { if (x && x.url) seen.add(normUrl(x.url)); }); });
  let lastTool = -1;
  blocks.forEach((b, i) => { if (b.type === 'web_search_tool_result' || b.type === 'server_tool_use') lastTool = i; });
  const answer = blocks.slice(lastTool + 1).filter(b => b.type === 'text').map(b => b.text).join('') || textOf(r.data);
  return { parsed: readJson(answer) || salvage(answer), seen, answer, meter };
}

function normUrl(u) {
  try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, '')).toLowerCase(); } catch { return ''; }
}

const toNum = (v) => {
  if (v === null || v === undefined) return 0;
  let s = String(v).replace(/[^\d.,]/g, '');
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.299,90
  else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 && n < 500000 ? n : 0;
};

// Read the price written on a product page.
const unent = (t) => String(t || '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/[\u200e\u200f]/g, '').trim();
function readPagePrice(html) {
  const out = { structured: [], visible: [], name: '', currency: '', out: false, stock: '' };
  const ranked = [];
  let mainSeen = false;
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  out.title = t ? t[1].replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  // JSON-LD
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const walk = (o, depth, main) => {
      if (!o || typeof o !== 'object' || depth > 6) return;
      if (Array.isArray(o)) { o.forEach(x => walk(x, depth + 1, main)); return; }
      const type = [].concat(o['@type'] || []).join(' ');
      if (/ItemList|BreadcrumbList|WebSite|Organization/i.test(type)) return; // related products, not this one
      if (/Product/i.test(type)) { main = !mainSeen; mainSeen = true; if (o.name && !out.name) out.name = String(o.name).slice(0, 200); }
      if (/Offer/i.test(type) || o.price !== undefined || o.lowPrice !== undefined) {
        const p = toNum(o.price !== undefined ? o.price : o.lowPrice);
        const cur = String(o.priceCurrency || '').toUpperCase();
        if (p && (!cur || cur === 'ILS' || cur === 'NIS')) ranked.push({ p, r: main ? 0 : 3 });
        if (cur) out.currency = cur;
        const av = String(o.availability || '');
        if (main || !mainSeen) { if (/OutOfStock|SoldOut|Discontinued/i.test(av)) out.out = true; else if (/InStock|LimitedAvailability|PreOrder|OnlineOnly|InStoreOnly/i.test(av)) out.stock = 'in'; }
      }
      if (o['@graph']) walk(o['@graph'], depth + 1, main);
      if (o.offers) walk(o.offers, depth + 1, main);
      if (o.mainEntity) walk(o.mainEntity, depth + 1, main);
    };
    walk(j, 0, false);
  }
  // Meta tags and microdata
  for (const m of html.matchAll(/<meta[^>]+(?:property|name|itemprop)=["'](?:product:price:amount|og:price:amount|price|twitter:data1)["'][^>]*>/gi)) {
    const c = m[0].match(/content=["']([^"']+)["']/i);
    if (c && toNum(c[1])) ranked.push({ p: toNum(c[1]), r: 1 });
  }
  for (const m of html.matchAll(/itemprop=["']price["'][^>]*content=["']([^"']+)["']|content=["']([^"']+)["'][^>]*itemprop=["']price["']/gi)) {
    const p = toNum(m[1] || m[2]); if (p) ranked.push({ p, r: 2 });
  }
  // A price under 2 ILS is a quantity or a placeholder, not a product price.
  out.structured = ranked.filter(x => x.p >= 2).sort((a, b) => a.r - b.r).map(x => x.p);
  if (!out.name) { const n = html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i); if (n) out.name = n[1].slice(0, 200); }
  // Prices shown on the page with a shekel sign
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/?(?:span|b|strong|bdi|sup|sub|small|i|em)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' | ').replace(/&nbsp;|&#160;/g, ' ').replace(/&#8362;|&#x20aa;/gi, '₪');
  for (const m of text.matchAll(/₪\s*([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:₪|ש["״]ח|ש&quot;ח)/g)) {
    const p = toNum(m[1] || m[2]); if (p) out.visible.push(p);
  }
  const tx = text.slice(0, 300000);
  if (!out.stock && !out.out) {
    if (/אזל מהמלאי|אזל במלאי|לא במלאי|לא זמין במלאי|המוצר אזל|out of stock|sold out/i.test(tx)) out.out = true;
    else if (/במלאי|זמין במלאי|in stock|הוספה לסל|הוסף לסל|הוסיפו לסל|add to cart|לרכישה/i.test(tx)) out.stock = 'in';
  }
  if (out.out) out.stock = 'out';
  return out;
}

// Is the page about the product we asked for? Lenient: one strong word is enough, but a model number must match.
// Same unit, written the Hebrew or the English way: 200 מ"ל = 200ml, 1 ליטר = 1l, 128 ג'יגה = 128gb.
const units = (t) => String(t || '').toLowerCase()
  .replace(/(\d)\s*(מ["״']?ל|מיליליטר|ml)/g, '$1ml').replace(/(\d)\s*(ליטר|litre|liter|ltr)/g, '$1l')
  .replace(/(\d)\s*(ג["״']?ר(?:ם)?|גרם|gr|grams?)(?![a-z])/g, '$1g').replace(/(\d)\s*(ק["״']?ג|קילו(?:גרם)?|kg)/g, '$1kg')
  .replace(/(\d)\s*(ג['׳]?יגה(?:בייט)?|gb)/g, '$1gb').replace(/(\d)\s*(טרה(?:בייט)?|tb)/g, '$1tb').replace(/(\d)\s*(אינץ['׳]?|inch(?:es)?|")/g, '$1inch');
// Same model but another size, capacity or colour is a different product: it is shown as "similar", with the difference.
const COLORS = [['שחור', 'black'], ['לבן', 'white'], ['כסוף', 'silver'], ['אפור', 'gray', 'grey', 'graphite'], ['זהב', 'gold'], ['כחול', 'blue'], ['אדום', 'red'],
  ['ירוק', 'green'], ['ורוד', 'pink'], ['סגול', 'purple'], ['צהוב', 'yellow'], ['כתום', 'orange'], ['חום', 'brown'], ['בז', 'beige']];
function variantDiff(q, he, name) {
  const Q = units(q + ' ' + (he || '')), N = units(name || '');
  if (!N.trim()) return '';
  for (const u of ['gb', 'tb', 'ml', 'l', 'g', 'kg', 'inch']) {
    const re = new RegExp('(\\d+(?:\\.\\d+)?)' + u + '(?![a-z])', 'g');
    const want = [...Q.matchAll(re)].map(m => +m[1]), has = [...N.matchAll(re)].map(m => +m[1]);
    if (want.length && has.length && !want.some(w => has.includes(w))) return has[0] + ' ' + u.toUpperCase() + ' (' + want[0] + ' ' + u.toUpperCase() + ')';
  }
  const col = (t) => COLORS.filter(c => c.some(w => new RegExp('(^|[^a-z\u0590-\u05ff])' + w + '(?![a-z\u0590-\u05ff])', 'i').test(t))).map(c => c[0]);
  const cw = col(Q), cn = col(N);
  if (cw.length && cn.length && !cw.some(c => cn.includes(c))) return cn[0];
  const pk = (t) => (t.match(/(?:מארז|pack of|x)\s*(\d+)|(\d+)\s*(?:יח['׳]?|יחידות|pack|pcs)/i) || []).slice(1).find(Boolean);
  const pq = pk(Q), pn = pk(N);
  if (pq && pn && pq !== pn) return pn + ' יח׳';
  return '';
}
// Importer and warranty, when the page says so.
function importerOf(text) {
  if (/יבוא(?:ן)?\s*מקביל|parallel import/i.test(text)) return 'parallel';
  if (/יבואן\s*רשמי|יבוא\s*רשמי|official importer/i.test(text)) return 'official';
  return '';
}
function warrantyOf(text) {
  const m = String(text).match(/אחריות(?:\s*(?:יבואן|רשמית?|יצרן|של|למשך|מלאה))*\s*(\d{1,2}|שנה|שנתיים|שלוש שנים|חצי שנה)\s*(שנים|שנה|חודשים|חודש)?/);
  return m ? ('אחריות ' + m[1] + (m[2] ? ' ' + m[2] : '')).slice(0, 30) : '';
}
// ---------- Is it the same kind of product? (shared by every price source) ----------
// The product type is the first meaningful Hebrew, Russian or Arabic word of the search ("רמקול", "מפתחות"); words like
// "סט", "זוג", "מארז" are skipped. In a name written in that script, the type must be among its first words (names start
// with the product), or the found item is another product that only mentions it ("מארז בושם + מחזיק מפתחות").
// Bundles and accessories ("+", "מארז", "נרתיק", "כיסוי", "case for") count only when the search asks for them.
const FINALS = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const normW = (w) => String(w).toLowerCase().replace(/[םןץףך]/g, c => FINALS[c]).replace(/["״'׳]/g, '');
const stemW = (w) => { w = normW(w); if (/^[\u05d0-\u05ea]{5,}$/.test(w)) w = w.replace(/(ימ|ות)$/, ''); else if (/^[a-z]{4,}$/.test(w)) w = w.replace(/(es|s)$/, ''); return w; };
function lev1(a, b) { if (a === b) return true; if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false; let i = 0, j = 0, d = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return d + (a.length - i) + (b.length - j) <= 1; }
const GENERIC_W = /^(סט|זוג|מארז|חבילה|ערכה|ערכת|מוצר|חדש|מקורי|set|pack|kit|new|набор|комплект|مجموعة|طقم)$/i;
const SCRIPT = [/^[\u05d0-\u05ea]+$/, /^[\u0400-\u04ff]+$/, /^[\u0600-\u06ff]+$/];
const ACC_W = /(^|[\s(\-–])(\+|מארז|כולל(?!\s+(?:ביטול|מע|משלוח|אחריות|התקנה|שלט|סוללה|מטען|כבל|wi-?fi|בלוטו))|מתנה|נרתיק|כיסוי|מגן|רצועה|מחזיק|מעמד|תושבת|ספוגים|כריות|מילוי|ריפיל|תואם|gift set|bundle|\bcase\b|\bcover\b|\bstrap\b|protector|holder|\bmount\b|refill|compatible|replacement|чехол|ремешок|غطاء|حافظة)/i;
// The type is the first one or two meaningful words in the same script ("תיק גב", "שואב אבק", "כרטיס מסך").
function typeWords(q, he) {
  for (const t of [he, q]) {
    const ws = String(t || '').split(/[^\u05d0-\u05ea\u0400-\u04ff\u0600-\u06ff"״'׳]+/).map(normW).filter(w => w.length >= 2 && !GENERIC_W.test(w));
    if (ws.length) { const sc = SCRIPT.find(r => r.test(ws[0])); return ws.filter(w => sc && sc.test(w)).slice(0, 2); }
  }
  return [];
}
const PFX = /^[ולבהמשכ]/;
function wordIn(t, head) {
  const st = stemW(t), bare = t.length > 3 ? t.replace(PFX, '') : t;
  return head.some(h => { const hs = stemW(h), hb = h.length > 3 ? h.replace(PFX, '') : h;
    return h === t || hs === st || hs.startsWith(st) || hb === bare || stemW(hb) === stemW(bare) || lev1(h, t) || lev1(hs, st); });
}
function typeOk(q, he, name) {
  const ts = typeWords(q, he); if (!ts.length) return true;
  const sc = SCRIPT.find(r => r.test(ts[0])); if (!sc) return true;
  const nw = String(name || '').split(/[^\u05d0-\u05ea\u0400-\u04ff\u0600-\u06ff"״'׳]+/).map(normW).filter(w => w && sc.test(w));
  if (!nw.length) return true;                       // the name is in another script (English): nothing to compare
  const head = nw.slice(0, 6);
  return ts.every(t => wordIn(t, head));
}
function accessoryOnly(q, he, name) {
  // "Tech21 EvoLite for AirPods Pro 2": the product searched for is named only after "for", so this is an item made for it.
  const f = String(name || '').match(/^(.+?)\s(?:for|fits|עבור|מתאים ל[-־]?)\s?(.+)$/i), Q = String(q || '') + ' ' + String(he || '');
  if (f && !/(^|\s)(for|fits|עבור|מתאים)(\s|$)/i.test(Q)) {
    const qw = [...new Set(Q.toLowerCase().split(/[^0-9a-z\u05d0-\u05ea]+/).filter(w => w.length > 1))];
    const has = (t) => qw.filter(w => t.toLowerCase().includes(w)).length;
    if (qw.length && has(f[1]) < qw.length / 2 && has(f[2]) >= qw.length * 0.6) return true;
  }
  const m = String(name || '').match(ACC_W); if (!m) return false;
  return !ACC_W.test(String(q || '') + ' ' + String(he || ''));
}
function samePro(q, he, pageText, nameText) {
  const base = sameProBase(q, he, pageText, nameText);
  if (!base) return base;
  const name = nameText === undefined ? pageText : (nameText || '');
  if (!String(name).trim()) return base;
  if (!typeOk(q, he, name)) {
    // Another product that mentions it: never shown, unless the full model number matches (then only as similar).
    const models = String(q + ' ' + (he || '')).toLowerCase().split(/[^0-9a-z]+/).filter(w => /\d/.test(w) && /[a-z]/.test(w));
    const flat = units(name).replace(/[\s-]/g, '');
    return models.length && models.every(m => flat.includes(m)) ? 'similar' : false;
  }
  if (accessoryOnly(q, he, name)) return 'similar';
  return base;
}
function sameProBase(q, he, pageText, nameText) {
  q = units(q); he = units(he);
  const P = units(pageText);
  const N = units(nameText === undefined ? pageText : nameText || '');
  if (!P) return 'exact';
  const words = (s) => String(s || '').toLowerCase().split(/[^0-9a-z֐-׿]+/).filter(w => w.length >= 3 || /\d/.test(w));
  const all = [...new Set([...words(q), ...words(he)])];
  const models = all.filter(w => /\d/.test(w) && /[a-z]/.test(w));
  const strong = all.filter(w => !/^(the|and|for|with|של|עם|את|לכל|new|חדש)$/.test(w));
  const pw = P.split(/[^0-9a-z\u0590-\u05ff]+/).filter(Boolean).map(normW);
  const anyWord = !strong.length || strong.some(w => P.includes(w) || pw.some(x => lev1(x, normW(w))));   // one typo is forgiven in long words
  if (models.length) {
    const flat = N.replace(/[\s-]/g, '');
    if (models.every(m => flat.includes(m.replace(/-/g, '')))) return 'exact';
    return anyWord || models.some(m => flat.includes(m.replace(/-/g, ''))) ? 'similar' : false;
  }
  return anyWord ? 'exact' : false;
}

// A store that asks robots not to read a page (robots.txt) is respected: the page is not read.
async function robotsOk(env, url) {
  let u;
  try { u = new URL(url); } catch { return true; }
  const key = 'robots:' + u.hostname;
  let rules = null;
  try { rules = await memGet(env, key, 7 * 24 * 3600_000); } catch {}
  if (!rules) {
    rules = { d: [], a: [] };
    try {
      const r = await fetch(u.origin + '/robots.txt', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(4000) });
      if (r.ok) {
        let mine = false, any = false;
        for (const line0 of (await r.text()).slice(0, 200000).split(/\r?\n/)) {
          const line = line0.replace(/#.*/, '').trim();
          const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
          if (!m) continue;
          const k = m[1].toLowerCase(), v = m[2].trim();
          if (k === 'user-agent') { if (any) mine = false; mine = mine || v === '*' || /chipi/i.test(v); any = false; continue; }
          any = true;
          if (!mine) continue;
          if (k === 'disallow' && v) rules.d.push(v);
          if (k === 'allow' && v) rules.a.push(v);
        }
      }
    } catch {}
    try { await memPut(env, key, rules); } catch {}
  }
  const path = u.pathname + u.search;
  const hit = (list) => list.reduce((best, r) => {
    const re = new RegExp('^' + r.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    return re.test(path) && r.length > best ? r.length : best;
  }, -1);
  return hit(rules.a) >= hit(rules.d);
}


// ---------- Model-code index from store sitemaps (built daily, data branch sm/) ----------
// A search with a model code ("Sony WH-1000XM5") finds that model's pages in stores that publish sitemaps and allow us.
// The price is then read from the page itself, like any other page; a store that blocks us gives no price and is not counted.
const SM_SHARDS = 512;
function fnv32(s) { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h; }
function modelCodes(name) {
  let t = String(name || '').toLowerCase().replace(/(?<![a-z0-9])([a-z]+)[\s\-_/]+(?=\d)/g, '$1').replace(/([a-z0-9])[-_./](?=[a-z0-9])/g, '$1');
  const out = new Set();
  for (const m of t.matchAll(/(?<![a-z0-9])([a-z]*\d+[a-z0-9]*|[a-z]+\d[a-z0-9]*)(?![a-z0-9])/g)) {
    const c = m[1];
    if (c.length >= 3 && /[a-z]/.test(c) && /\d/.test(c) && !/^\d+(gb|tb|mb|ml|mm|cm|kg|w|v|mah|hz|inch|l|g)$/.test(c)) out.add(c);
  }
  return [...out];
}
async function smLookup(env, q) {
  const cs = modelCodes(q).slice(0, 3);
  if (!cs.length) return [];
  const base = DATA_GEO.replace(/geo\/$/, '') + 'sm/';
  const found = new Map();
  // The best page per store: most words in common with the search; an accessory (case, cover, strap) only if the search asks for one.
  const ACC = /(נרתיק|כיסוי|מגן|רצועה|מעמד|כבל|מטען|ספוגים|כריות|סוללה ל|case|cover|strap|protector|cable|charger|pads|stand|mount)/i;
  const qw = new Set(String(q).toLowerCase().split(/[^0-9a-z\u0590-\u05ff]+/).filter(w => w.length > 1));
  const score = (name) => String(name).toLowerCase().split(/[^0-9a-z\u0590-\u05ff]+/).filter(w => qw.has(w)).length - (ACC.test(name) && !ACC.test(q) ? 100 : 0);
  await Promise.all(cs.map(async c => {
    try {
      const r = await fetch(base + (fnv32(c) % SM_SHARDS) + '.json', { cf: { cacheTtl: 3600, cacheEverything: true }, signal: AbortSignal.timeout(4000) });
      if (!r.ok) return;
      const j = await r.json();
      for (const [base, path, name] of (j[c] || [])) { let host = ''; try { host = new URL(base).hostname.replace(/^www\./, ''); } catch { continue; } const sc = score(name); if (sc < 0) continue; const was = found.get(host); if (!was || sc > was.sc) found.set(host, { host, url: base + path, name, sc }); }
    } catch {}
  }));
  return [...found.values()].slice(0, 6);
}
// Read the price on those pages (free). Only the same model counts: every model code of the search must be in the page's name.
// Latin brand and model words of the search (Apple, AirPods, MX, Dior...) must be in the product's name.
// The first one is usually the brand: when it is missing the product is another brand, so it isn't shown at all.
const LAT_GEN = new Set(['pro','max','mini','plus','ultra','lite','black','white','new','the','and','for','with','gb','tb','ml','inch','edition','series','set','pack','usb','type','wifi','wi-fi','bluetooth','wireless','smart','tv','led','hd','fhd','uhd','dos','win','ssd','ram','in','of']);
const LAT_HE = {"samsung": ["סמסונג"], "apple": ["אפל"], "iphone": ["אייפון", "איפון"], "galaxy": ["גלקסי"], "xiaomi": ["שיאומי"], "redmi": ["רדמי"], "dyson": ["דייסון"], "lenovo": ["לנובו"], "sony": ["סוני"], "philips": ["פיליפס"], "bosch": ["בוש"], "dove": ["דאב"], "nike": ["נייקי", "נייק"], "adidas": ["אדידס"], "dior": ["דיור"], "garmin": ["גרמין"], "logitech": ["לוג'יטק", "לוגיטק"], "makita": ["מקיטה"], "karcher": ["קרשר"], "tefal": ["טפאל"], "nespresso": ["נספרסו"], "ninja": ["נינג'ה", "נינגה"], "kenwood": ["קנווד"], "colgate": ["קולגייט"], "gillette": ["ג'ילט", "גילט"], "lego": ["לגו"], "airpods": ["איירפודס"], "huggies": ["האגיס"], "kong": ["קונג"], "castrol": ["קסטרול"], "casio": ["קסיו", "קאסיו"], "levi": ["ליוויס", "ליווייס"], "levi's": ["ליוויס"], "milka": ["מילקה"], "electra": ["אלקטרה"], "garnier": ["גרנייה"], "cerave": ["סרווה"], "solgar": ["סולגר"], "oral-b": ["אורל בי"], "jbl": [], "hp": []};
function latinTokens(q) { return [...new Set((String(q).toLowerCase().match(/[a-z][a-z0-9'&+-]*/g) || []).filter(w => w.length >= 2 && !LAT_GEN.has(w)))]; }
function latinMiss(q, name) {
  const toks = latinTokens(q); if (!toks.length) return { any: false, brand: false };
  const n = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const has = w => (' ' + n + ' ').includes(' ' + w.replace(/[^a-z0-9]+/g, ' ').trim() + ' ') || n.replace(/ /g, '').includes(w.replace(/[^a-z0-9]/g, ''));
  const raw = String(name || '');
  const miss = toks.filter(w => !has(w) && !(LAT_HE[w] || []).some(h => raw.includes(h)));
  // A name with no Latin letters at all may simply write the brand in Hebrew we don't know: never drop it, only mark it similar.
  return { any: miss.length > 0, brand: miss.includes(toks[0]) && /[a-z]{2}/i.test(raw) };
}
async function smCheck(env, q, he) {
  const list = await smLookup(env, q).catch(() => []);
  if (!list.length) return [];
  const want = modelCodes(q);
  const res = await Promise.all(list.map(o => Promise.race([checkPage({ store: o.host, store_en: '', url: o.url, host: o.host, match: 'exact', diff: '' }, q, he, env).catch(() => null), new Promise(r => setTimeout(() => r(null), 8000))])));
  return res.filter(o => o && o.status === 'verified' && o.price > 0).filter(o => { const have = new Set(modelCodes((o.page_name || '') + ' ' + o.url)); return want.every(c => have.has(c)); })
    .map(o => ({ o, lvl: samePro(q, he, o.page_name || '', o.page_name || '') })).filter(x => x.lvl).filter(({ o }) => { const hw = (String(q).match(/[\u05d0-\u05ea]{3,}/g) || []); return !hw.length || hw.some(w => String(o.page_name || '').includes(w)); }).map(({ o, lvl }) => { const vd = variantDiff(q, he, o.page_name || ''); const lm = latinMiss(q, o.page_name); if (lm.brand) return null; return { store: fixStoreName(o.store, o.host), store_en: '', host: o.host, url: o.url, price: o.price, out: !!o.out, stock: o.stock || '', how: 'sitemap', page_name: clean(o.page_name, 120), match: vd || lvl !== 'exact' || lm.any ? 'similar' : 'exact', diff: vd || '', ship: o.ship, ship_how: o.ship_how || '', days: o.days || '', imp: o.imp || '', warranty: o.warranty || '' }; }).filter(Boolean);
}
async function checkPage(o, q, he, env) {
  const res = { ...o, status: 'blocked' };
  try {
    if (env && !(await robotsOk(env, o.url))) { res.code = 'robots'; return res; }
    const r = await fetch(o.url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: {
        'user-agent': UA,
        'accept': 'text/html,application/xhtml+xml',
        'accept-language': 'he-IL,he;q=0.9,en;q=0.8',
      },
    });
    if (r.status === 404 || r.status === 410) { res.status = 'gone'; return res; }
    if (!r.ok) { res.code = r.status; return res; }
    const finalUrl = r.url || o.url;
    // Sent back to the home page: the product page is gone.
    try { if (new URL(finalUrl).pathname.replace(/\//g, '') === '' && new URL(o.url).pathname.length > 2) { res.status = 'gone'; return res; } } catch {}
    const buf = new Uint8Array(await r.arrayBuffer()).slice(0, 900_000);
    const head = String.fromCharCode(...buf.slice(0, 4000));
    let cs = ((r.headers.get('content-type') || '').match(/charset=([\w-]+)/i) || head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
    cs = cs.toLowerCase().replace(/^iso-8859-8(-i)?$/, 'windows-1255');
    let html;
    try { html = new TextDecoder(cs).decode(buf); } catch { html = new TextDecoder('utf-8').decode(buf); }
    const p = readPagePrice(html);
    res.page_name = unent(p.name || p.title);
    let lvl = false;
    const nm = (p.name || '') + ' ' + (p.title || '');
    try { lvl = samePro(q, he, nm + ' ' + decodeURIComponent(o.url), nm); } catch { lvl = samePro(q, he, nm, nm); }
    // A page with no product details and without the model in its name is a list or category page.
    if (!lvl || (lvl === 'similar' && !p.name)) { res.status = 'other_product'; return res; }
    res.match = lvl === 'exact' && o.match !== 'similar' ? 'exact' : 'similar';
    const vd = variantDiff(q, he, nm);
    if (vd) { res.match = 'similar'; res.diff = vd; }
    {
      const plain = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\s+/g, ' ').slice(0, 200000);
      res.imp = importerOf(plain); res.warranty = warrantyOf(plain);
    }
    // A digital book or a used item is not the same as a new physical one.
    const qq = (q + ' ' + (he || '')).toLowerCase();
    if (/e-vrit|ebook|e-book|ספר דיגיטלי|ספר אלקטרוני|קינדל|kindle edition/i.test(o.url + ' ' + nm) && !/ebook|e-book|דיגיטלי|אלקטרוני|kindle|קינדל/i.test(qq)) { res.match = 'similar'; res.diff = 'ספר דיגיטלי'; }
    if (/\b(used|refurbished|renewed)\b|יד שנייה|יד 2|מחודש/i.test(nm) && !/used|refurbished|renewed|יד שנייה|יד 2|מחודש/i.test(qq)) { res.match = 'similar'; res.diff = res.diff || 'יד שנייה או מחודש'; }
    res.out = p.out; res.stock = p.stock;
    const claim = toNum(o.price);
    const near = (a, b) => Math.abs(a - b) <= Math.max(1, b * 0.01);
    const vis = p.visible.filter(x => x >= 2), inVis = (x) => vis.some(v => near(v, x));
    const both = p.structured.find(x => inVis(x));
    if (both) {
      // Written in the page data AND shown on the page: the safest price.
      res.price = both; res.status = 'verified'; res.how = 'page';
    } else if (p.structured.length && !vis.length) {
      // Price drawn by script, so only the page data has it.
      res.price = p.structured[0]; res.status = 'verified'; res.how = 'page';
    } else if (claim && inVis(claim)) {
      res.price = claim; res.status = 'verified'; res.how = 'text';
    } else if (!p.structured.length && new Set(vis).size === 1) {
      res.price = vis[0]; res.status = 'verified'; res.how = 'text';
    } else {
      res.status = 'noprice';
    }
    // The page itself says delivery is free above some amount, and this price is above it.
    if (res.status === 'verified') {
      try {
        const over = freeShipOver(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\s+/g, ' '));
        if (over && res.price >= over) { res.ship = 0; res.ship_how = 'page'; }
      } catch {}
    }
    res.url = finalUrl;
    return res;
  } catch (e) {
    res.code = 'timeout';
    return res;
  }
}

// Big chains and their real websites: a chain's name on another site is a mistake of the search.
const CHAINS = [['שופרסל', 'shufersal'], ['KSP', 'ksp'], ['קיי אס פי', 'ksp'], ['איוורי', 'ivory'], ['באג', 'bug'], ['מחסני חשמל', 'payngo'], ['סופר-פארם', 'super-pharm'], ['סופר פארם', 'super-pharm'],
  ['רמי לוי', 'rami-levy'], ['ויקטורי', 'victory'], ['יוחננוף', 'yochananof'], ['אושר עד', 'osherad'], ['קרפור', 'carrefour'], ['הום סנטר', 'homecenter'], ['איקאה', 'ikea'], ['ACE', 'ace'],
  ['קסטרו', 'castro'], ['פוקס', 'fox'], ['רנואר', 'renuar'], ['טרמינל', 'terminalx'], ['גולף', 'golf'], ['נעמן', 'naamanp'], ['טויס אר אס', 'toysrus'], ['מגה ספורט', 'megasport'], ['דקאתלון', 'decathlon'], ['אלקטרה', 'electra'], ['שקם', 'shekem'],
  ['טיב טעם', 'tivtaam'], ['פרשמרקט', 'freshmarket'],
  ['גוד פארם', 'good-pharm'], ['פקטורי 54', 'factory54'], ['המשביר', 'mashbir'], ['ורדינון', 'vardinon'], ['סטימצקי', 'steimatzky'], ['צומת ספרים', 'booknet'],
  ['שילב', 'shilav'], ['פנקו', 'paneco'], ['דרך היין', 'wineroute'], ['אופיס דיפו', 'officedepot'], ['איידיגיטל', 'idigital']];
function fixStoreName(store, host) {
  const st = String(store || ''), h = String(host || '').toLowerCase();
  for (const [name, dom] of CHAINS) {
    if (st.toLowerCase().includes(name.toLowerCase()) && !h.includes(dom)) {
      const stem = h.replace(/^(www|shop|m)\./, '').split('.')[0];
      return stem ? stem.charAt(0).toUpperCase() + stem.slice(1) : st;
    }
  }
  return st;
}

// Chipi doesn't compare tobacco, vapes or hookahs (app store rules, Israeli limits on tobacco marketing).
// Quit-smoking products and car lighter chargers are fine.
const TOB_RX = /סיגרי|סיגר\b|טבק|(^|[^א-ת])ו?ויי?פ(?!ר)|vape|vaping|e-?cig|cigar|tobacco|נרגיל|hookah|shisha|שישה|ניקוטין|nicotine|iqos|אייקוס|juul|ג[׳']ול\b|נוזל מילוי|e-?liquid|heets|הייטס|сигар|табак|вейп|кальян|никотин|سجائر|سيجار|تبغ|شيشة|أرجيلة|نيكوتين|فيب/i, TOB_OK = /charger|מטען|adapter|מתאם|socket|שקע|מדבק|patch|\bgum\b|מסטיק|ניקורט|nicorette|nicotinell|גמילה|להפסיק לעשן|quit/i;
function isTobacco(t) { return TOB_RX.test(t) && !TOB_OK.test(t); }


// ---------- What to add next: anonymous demand and source quality ----------
// demand: per product (no phone, no person), how often it was checked and how often no store had the exact product.
// srcq: per store per day, how its pages behaved: price read, blocked us, no price, a price far from the others, a similar product only.
let QT_READY = null;
async function qTables(env) {
  if (QT_READY === env.DB) return; QT_READY = env.DB;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS demand (pk TEXT PRIMARY KEY, q TEXT NOT NULL, n INTEGER NOT NULL, miss INTEGER NOT NULL, last INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS srcq (day TEXT NOT NULL, host TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0, noprice INTEGER NOT NULL DEFAULT 0, odd INTEGER NOT NULL DEFAULT 0, similar INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, host))'),
  ]);
}
async function noteDemand(env, query, foundExact) {
  try { await qTables(env); await env.DB.prepare('INSERT INTO demand (pk, q, n, miss, last) VALUES (?, ?, 1, ?, ?) ON CONFLICT(pk) DO UPDATE SET n = n + 1, miss = miss + excluded.miss, last = excluded.last').bind(prodKey(query), clean(query, 120), foundExact ? 0 : 1, Date.now()).run(); } catch {}
}
async function noteQuality(env, rows) {
  if (!rows.length) return;
  try {
    await qTables(env); const d = today();
    const by = {}; for (const r of rows) { const h = r.host; if (!h) continue; by[h] = by[h] || { ok: 0, blocked: 0, noprice: 0, odd: 0, similar: 0 }; by[h][r.k]++; }
    await env.DB.batch(Object.entries(by).slice(0, 15).map(([h, c]) => env.DB.prepare('INSERT INTO srcq (day, host, ok, blocked, noprice, odd, similar) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day, host) DO UPDATE SET ok = ok + excluded.ok, blocked = blocked + excluded.blocked, noprice = noprice + excluded.noprice, odd = odd + excluded.odd, similar = similar + excluded.similar').bind(d, h, c.ok, c.blocked, c.noprice, c.odd, c.similar)));
  } catch {}
}
async function chipiLive(env, request, origin, ctx) {
  let b = {};
  try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const q = clean(b.q, 160), he = clean(b.he, 160);
  const lat = num(b.lat), lng = num(b.lng);
  const hint = (Array.isArray(b.stores) ? b.stores : []).map(s => clean(s, 40)).filter(Boolean).slice(0, 10).join(', ');
  if (!q && !he) return json({ error: 'query missing' }, 400, origin);
  const query = q || he;
  if (isTobacco(query + ' ' + he)) return json({ error: 'blocked', why: 'tobacco' }, 200, origin);

  // Owner's measuring run: a private token (only its hash is here). It skips memory and the free stores so the AI search
  // itself is measured, may ask for fewer searches, never counts a phone's checks, and stops for good at TEST_CAP_MICRO.
  // It still spends inside the normal daily and monthly caps, like any other check.
  const test = await isTest(request);
  if (test) {
    if (!env.DB) return json({ error: 'no database' }, 503, origin);
    await ensureUsage(env.DB);
    const spent = ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind('all', 'test:spend').first()) || { n: 0 }).n;
    if (spent + MAX_CALL_MICRO > TEST_CAP_MICRO) return json({ error: 'test budget used', spent_usd: spent / 1e6 }, 429, origin);
    if (b.dry === true) {
      // Before spending anything: show that the money guards are on, without any AI call.
      const c = caps(env, false, await growMicro(env));
      const g = async (k, w) => (((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(k, w).first()) || { n: 0 }).n);
      return json({ dry: true, ai_key: !!env.ANTHROPIC_API_KEY, live_off: await isOff(env, 'livetest'), budget_ok: await budgetOk(env),
        day_spent: await g(today(), 'spend'), day_cap: c.day, month_spent: await g(thisMonth(), 'spend'), month_cap: c.month,
        test_spent: spent, test_cap: TEST_CAP_MICRO, max_call: MAX_CALL_MICRO, bill_guard: !!env.ANTHROPIC_ADMIN_KEY, alerts: !!(env.TG_TOKEN && env.TG_CHAT) }, 200, origin);
    }
    b.full = true; b.style = false;
  }
  const key = 'live:' + liveKey(query) + (b.style === true ? ':style' : '');
  const devId = /^[a-z0-9]{8,40}$/i.test(String(b.device || '')) ? String(b.device) : null;
  const fromMemory = async (hit, extra) => {
    if (env.DB) { await ensureUsage(env.DB); await bump(env, thisMonth(), 'hit:live', 1); }
    dropOdd(hit.verified || []);
    try { await addBranches(env, ctx, hit.verified || [], lat, lng); } catch {}
    // left belongs to whoever searched first: never show it to someone else
    return json({ ...hit, left: null, cached: true, ...(extra || {}) }, 200, origin);
  };
  // 1. Shared memory: somebody checked this product in the last day. Free, and shown with the time it was checked.
  // An answer that found nothing is kept for 6 hours only, so a product that just arrived in stores is searched again soon.
  const fresh = async () => { const h = await memGetT(env, key, 24 * 3600_000); return h && ((h.v.verified || []).length || (h.v.unverified || []).length || Date.now() - h.t < 6 * 3600_000) ? h.v : null; };
  const hit = await fresh();
  if (hit && b.full !== true) return fromMemory(hit);

  // 2. Free re-check: we already know this product's pages from an older check (up to 30 days). Reading them again costs nothing.
  if (b.full !== true) {
    const old = await memGetT(env, key, 30 * 24 * 3600_000).catch(() => null);
    const known = old && (old.v.verified || []).filter(o => o.url).slice(0, 8);
    if (known && known.length) {
      const again = await Promise.all(known.map(o => checkPage({ store: o.store, store_en: o.store_en, url: o.url, host: o.host, match: o.match, diff: o.diff, ship: o.ship, days: o.days }, query, he, env)));
      const verified = again.filter(o => o.status === 'verified' && o.price > 0)
        .map(o => ({ store: o.store, store_en: o.store_en, host: o.host, url: o.url, price: o.price, out: !!o.out, stock: o.stock || '', how: o.how, page_name: clean(o.page_name, 120), match: o.match || 'exact', diff: o.diff || '', ship: o.ship, ship_how: o.ship_how || '', days: o.days || '', imp: o.imp || '', warranty: o.warranty || '' }))
        .sort((a, c) => ((a.match !== 'exact') - (c.match !== 'exact')) || (a.out - c.out) || (a.price - c.price));
      dropOdd(verified);
      if (verified.some(v => v.match === 'exact')) {
        const result = { q: query, verified, unverified: [], abroad: [], checked_at: new Date().toISOString(), tried: known.length, recheck: true, first_found: new Date(old.t).toISOString() };
        try { await memPut(env, key, result); } catch {}
        try { await savePrices(env, prodKey(query), verified); } catch {}
        if (env.DB) await bump(env, thisMonth(), 'recheck:live', 1);
        try { await addBranches(env, ctx, verified, lat, lng); } catch {}
        return json(result, 200, origin);
      }
    }
  }

  // Quick first answer: while the full check runs, the app asks once with quick=true and shows what the stores' own open
  // searches already give (prices read from the store, nothing estimated). No AI, no check counted. At most 80 a day per address.
  if (b.quick === true) {
    if (b.style === true) return json({ quick: true, verified: [] }, 200, origin);
    if (env.DB) {
      await ensureUsage(env.DB);
      const qk = 'quickip:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
      if ((await usageN(env, today(), qk)) >= 80) return json({ quick: true, verified: [] }, 200, origin);
      await bump(env, today(), qk, 1);
    }
    const first = await directSearch(env, query, he).catch(() => []);
    const verified = [...first].filter(o => o && o.price > 0);
    dropOdd(verified);
    return json({ q: query, quick: true, generic: genericQ(query), verified, checked_at: new Date().toISOString(), direct: true }, 200, origin);
  }
  if (Math.random() < 0.05) ctx.waitUntil(cleanup(env).catch(() => {}));
  // A subscriber uses his own allowance; everybody else the free budget.
  const sub = devId ? await getSub(env, devId) : null;
  if (!sub && !(await budgetOk(env))) {
    // The month's AI budget is used up: free sources still answer (stores with an open search). Nothing here costs money.
    const free = b.style === true ? [] : await directSearch(env, query, he).catch(() => []);
    if (free.length) { dropOdd(free); return json({ q: query, verified: free, unverified: [], abroad: [], checked_at: new Date().toISOString(), tried: free.length, direct: true, budget_out: true, left: null }, 200, origin); }
    return json({ error: 'budget' }, 429, origin);
  }

  // 3. Somebody else is checking the same product right now: wait for that answer instead of paying twice.
  const lockK = 'lock:' + key;
  if (!(await lockTake(env, lockK))) {
    const t0 = Date.now();
    while (Date.now() - t0 < WAIT_MS) {
      await new Promise(r => setTimeout(r, 2000));
      const h = await fresh();
      if (h) return fromMemory(h, { shared: true });
      const still = await env.DB.prepare('SELECT t FROM inflight WHERE k = ?').bind(lockK).first().catch(() => null);
      if (!still) break; // the other search failed: say so now instead of waiting
    }
    return json({ error: 'busy' }, 503, origin);
  }
  try {
  let left = null, liveQ = null;
  if (env.DB && !test) {
    await ensureUsage(env.DB);
    // Fair use: each phone (a random id the app keeps) gets LIVE_PER_MONTH new checks a month, at most LIVE_PER_DAY_MAX a day,
    // plus LIVE_NEW_BONUS in its first week. A subscriber gets his plan's checks. The internet address gets a wider daily cap,
    // so reinstalling the app or a bot cannot take the budget of everyone else.
    const day = today(), month = thisMonth(), ip = 'liveip:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
    const get = async (k, w) => ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(k, w).first()) || { n: 0 }).n;
    const nIp = await get(day, ip);
    if (!sub && nIp >= (Number(env.LIVE_PER_IP_DAY) || LIVE_PER_IP_DAY)) return json({ error: 'limit', left: 0, per: 0, why: 'ip' }, 429, origin);
    let per = sub ? sub.checks + Math.min(10, await usageN(env, prevMonth(), 'carry:' + devId)) : (Number(env.LIVE_PER_MONTH) || LIVE_PER_MONTH), nM = 0, nD = 0;
    const perDay = sub ? SUB_PER_DAY_MAX : LIVE_PER_DAY_MAX;
    if (devId) {
      await seen(env, devId, request.headers.get('CF-Connecting-IP'));
      if (!sub) {
        const first = await env.DB.prepare('SELECT first FROM devices WHERE device = ?').bind(await devCode(env, devId)).first().catch(() => null);
        if (first && (Date.now() - Date.parse(first.first)) < 7 * 86400_000) per += LIVE_NEW_BONUS;
      }
      nM = await get(month, 'livedev:' + devId); nD = await get(day, 'livedev:' + devId);
      if (nM >= per || nD >= perDay) return json({ error: 'limit', left: Math.max(0, per - nM), per, period: nM >= per ? 'month' : 'day', plan: sub ? sub.plan : 'free' }, 429, origin);
    }
    const up = 'INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1';
    await env.DB.batch([env.DB.prepare(up).bind(day, ip), ...(devId ? [env.DB.prepare(up).bind(month, 'livedev:' + devId), env.DB.prepare(up).bind(day, 'livedev:' + devId)] : [])]);
    left = devId ? Math.max(0, per - nM - 1) : null;
    liveQ = { devId, day, month, ip };
  }

  // One search that goes store by store. Abroad is searched only when the app asks (when the abroad tab opens).
  const qen = clean(b.qen, 160) || query;
  const T0 = Date.now();
  // First the stores with an open product search (free). Three exact matches or more answer without AI.
  const [direct, smv, pv] = b.style === true || test ? [[], [], []] : await Promise.all([directSearch(env, query, he).catch(() => []), smCheck(env, query, he).catch(() => []), portalSearch(env, query, he)]);
  for (const x of [...pv, ...smv]) if (!direct.some(d => d.host === x.host)) direct.push(x);
  if (direct.rest) direct.rest = direct.rest.then(a => a.concat([...pv, ...smv].filter(x => !a.some(d => d.host === x.host))));
  if (direct.filter(d => d.match === 'exact').length >= 3) {
    dropOdd(direct);
    const result = { q: query, verified: direct, unverified: [], abroad: [], checked_at: new Date().toISOString(), tried: DIRECT_STORES.length, direct: true, left };
    // A free answer does not use the phone's check.
    if (liveQ && env.DB) { const down = 'UPDATE usage SET n = MAX(0, n - 1) WHERE day = ? AND who = ?'; try { await env.DB.batch([env.DB.prepare(down).bind(liveQ.day, liveQ.ip), ...(liveQ.devId ? [env.DB.prepare(down).bind(liveQ.month, 'livedev:' + liveQ.devId), env.DB.prepare(down).bind(liveQ.day, 'livedev:' + liveQ.devId)] : [])]); } catch {} result.left = left + 1; }
    try { await memPut(env, key, result); } catch {}
    try { await savePrices(env, prodKey(query), direct); } catch {}
    await bump(env, thisMonth(), 'direct:live', 1);
    if (direct.some(d => d.how === 'google-shopping' && d.match === 'exact')) await bump(env, thisMonth(), 'gs:answer', 1);   // answered without AI thanks to Google Shopping
    ctx.waitUntil(noteDemand(env, query, true).catch(() => {}));
    return json(result, 200, origin);
  }
  const dyn = !(test && Number(b.searches));   // the measuring run may fix the number of searches to compare
  const [s1, ab] = await Promise.all([searchJson(env, STORES_PROMPT(query, he, hint, b.style === true), test && Number(b.searches) ? Math.max(1, Math.min(LIVE_SEARCHES, Number(b.searches))) : DYN_FIRST, test ? 'livetest' : 'live', sub ? { device: devId, cap: sub.cap } : null), b.abroad === true && !sub ? abroadCore(env, ctx, qen).catch(() => null) : null]);
  const s2 = { error: 'skipped' };
  if (test && s1.meter) await bump(env, 'all', 'test:spend', s1.meter.micro);
  if (s1.error) {
    if (test) return json({ error: 'search failed', status: s1.error, _test: { ...s1.meter, ms: Date.now() - T0 } }, 502, origin);
    // The check did not happen, so it does not count.
    if (liveQ && env.DB) {
      const down = 'UPDATE usage SET n = MAX(0, n - 1) WHERE day = ? AND who = ?';
      try { await env.DB.batch([env.DB.prepare(down).bind(liveQ.day, liveQ.ip), ...(liveQ.devId ? [env.DB.prepare(down).bind(liveQ.month, 'livedev:' + liveQ.devId), env.DB.prepare(down).bind(liveQ.day, 'livedev:' + liveQ.devId)] : [])]); } catch {}
    }
    try { await memPut(env, 'ai:lasterr', { t: Date.now(), e: String(s1.error).slice(0, 160) }); await bump(env, today(), 'ai:fail', 1); } catch {}
    // Any failure of the AI search (busy, timeout, no money): answer from the free sources if they found the product.
    if (!/^429/.test(String(s1.error))) {
      const free = direct.rest ? await direct.rest : direct;
      if (free.length) { dropOdd(free); await bump(env, today(), 'ai:fallback', 1); return json({ q: query, verified: free, unverified: [], abroad: [], checked_at: new Date().toISOString(), tried: free.length, direct: true, ai_down: true }, 200, origin); }
    }
    if (/^429/.test(String(s1.error))) {
      // No money for the AI search right now: answer from the free sources (stores with an open search) if they found it.
      // The check was given back above, so a subscriber keeps it for later.
      const free = direct.rest ? await direct.rest : direct;
      if (free.length) { dropOdd(free); return json({ q: query, verified: free, unverified: [], abroad: [], checked_at: new Date().toISOString(), tried: free.length, direct: true, budget_out: true, sub_short: !!sub, left: left === null ? null : left + 1 }, 200, origin); }
      return json({ error: 'budget', sub_short: !!sub }, 429, origin);
    }
    return json({ error: 'search failed', status: s1.error }, 502, origin);
  }
  // Keep real product pages only: a URL from the search results, on a store's own site, not a search page.
  const pickCand = (sx, skipHosts) => {
    const seen = new Set([...(sx.seen || [])]), seenHosts = new Set([...seen].map(u => u.split('/')[0]));
    const out = [];
    for (const o of ((sx.parsed && Array.isArray(sx.parsed.offers)) ? sx.parsed.offers : [])) {
      const url = String(o && o.url || '');
      let host = '';
      try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { continue; }
      if (!/^https?:/.test(url) || NOT_STORES.test(host) || SEARCH_PAGE.test(url)) continue;
      if (seen.size && !seen.has(normUrl(url)) && !seenHosts.has(host)) continue;
      if (skipHosts.has(host)) continue;
      skipHosts.add(host);
      const fixed = fixStoreName(clean(o.store, 40) || host, host);
      out.push({ store: fixed, store_en: fixed === clean(o.store, 40) ? clean(o.store_en, 40) : '', url, host, price: toNum(o.price) || null, match: o.match === 'similar' ? 'similar' : 'exact', diff: clean(o.diff, 60), ship: shipNum(o.ship), days: clean(o.days, 12) });
      if (out.length >= 12) break;
    }
    return out;
  };
  const raw = (s1.parsed && Array.isArray(s1.parsed.offers)) ? s1.parsed.offers.slice() : [];
  const byHost = new Set(direct.map(d => d.host));
  const cand = pickCand(s1, byHost);

  const T1 = Date.now();
  const osmEarly = osmBranches(cand, lat, lng, env);
  let checked = await Promise.all(cand.map(o => checkPage(o, query, he, env)));
  // Dynamic search: the first round uses few searches. A second round is paid for only when there are fewer than two
  // stores with the exact product, searches are left, the money allows it, and the missing prices are not just stores
  // that block us (more searches would not change that). It asks only for stores not tried yet.
  const meter = { ...(s1.meter || {}) };
  if (dyn) {
    const exactN = checked.filter(o => o.status === 'verified' && o.price > 0 && o.match !== 'similar').length + direct.filter(d => d.match === 'exact').length;
    const blockedN = checked.filter(o => o.status === 'blocked').length;
    const left = LIVE_SEARCHES - (meter.searches || 0);
    const mostlyBlocked = blockedN >= 2 && blockedN >= checked.length * 0.6;
    if (exactN < 2 && left >= 2 && !mostlyBlocked && (sub || await budgetOk(env))) {
      const tried = [...byHost].slice(0, 20).join(', ');
      const s2 = await searchJson(env, STORES_PROMPT(query, he, hint, false) + `\nThese stores were already checked, do not list them again: ${tried}. Find other Israeli stores that sell this exact product.`, left, test ? 'livetest' : 'live', sub ? { device: devId, cap: sub.cap } : null);
      if (s2.meter) { meter.micro = (meter.micro || 0) + s2.meter.micro; meter.searches = (meter.searches || 0) + s2.meter.searches; meter.calls = (meter.calls || 0) + s2.meter.calls; }
      if (test && s2.meter) await bump(env, 'all', 'test:spend', s2.meter.micro);
      if (!s2.error) {
        const more = pickCand(s2, byHost);
        if (s2.parsed && Array.isArray(s2.parsed.offers)) raw.push(...s2.parsed.offers);
        cand.push(...more);
        checked = checked.concat(await Promise.all(more.map(o => checkPage(o, query, he, env))));
        meter.round2 = true;
      }
    } else meter.round2 = false;
    meter.why_stop = exactN >= 2 ? 'enough' : left < 2 ? 'no searches left' : mostlyBlocked ? 'stores block us' : 'budget';
  }
  const T2 = Date.now();
  const verified = checked.filter(o => o.status === 'verified' && o.price > 0)
    .map(o => ({ store: o.store, store_en: o.store_en, host: o.host, url: o.url, price: o.price, out: !!o.out, stock: o.stock || '', how: o.how, page_name: clean(o.page_name, 120), match: o.match || 'exact', diff: o.diff || '', ship: o.ship, ship_how: o.ship_how || (o.ship != null ? 'search' : ''), days: o.days || '', imp: o.imp || '', warranty: o.warranty || '' }))
    .sort((a, c) => ((a.match !== 'exact') - (c.match !== 'exact')) || (a.out - c.out) || (a.price - c.price));
  // A price far away from all the others is a wrong reading (a part, a sample, a deposit): drop it.
  const directAll = direct.rest ? await direct.rest : direct;
  for (const d of directAll) if (!verified.some(v => v.host === d.host)) verified.push(d);
  verified.sort((a, c) => ((a.match !== 'exact') - (c.match !== 'exact')) || (a.out - c.out) || (a.price - c.price));
  const beforeOdd = verified.map(v => v.host);
  dropOdd(verified);
  const oddHosts = beforeOdd.filter(h => !verified.some(v => v.host === h));
  // Found on the store's site but the page did not let us read the price.
  const unverified = checked.filter(o => o.status === 'blocked' || o.status === 'noprice')
    .map(o => ({ store: o.store, store_en: o.store_en, host: o.host, url: o.url, seen_price: o.price || null, why: o.status, branches: o.branches }));

  // Far cheaper than every normal price = probably fake, used, or a part: drop it.
  let abroad = ab && !ab.error ? ab.offers : [];
  {
    const ref = verified.filter(v => v.match === 'exact').map(v => v.price).concat(verified.length ? [] : abroad.map(a => a.total_ils)).sort((x, y) => x - y);
    const med = ref.length ? ref[Math.floor(ref.length / 2)] : 0;
    if (med) abroad = abroad.filter(a => a.total_ils >= med * 0.6);
  }
  const result = { q: query, verified, unverified, abroad, usd_ils: ab && ab.rate, checked_at: new Date().toISOString(), tried: cand.length };
  if (env.DB && !test) {
    const qrows = [...verified.map(v => ({ host: v.host, k: v.match === 'exact' ? 'ok' : 'similar' })), ...unverified.map(u => ({ host: u.host, k: u.why === 'blocked' ? 'blocked' : 'noprice' })), ...oddHosts.map(h => ({ host: h, k: 'odd' }))];
    ctx.waitUntil(Promise.all([noteQuality(env, qrows), noteDemand(env, query, verified.some(v => v.match === 'exact'))]).catch(() => {}));
  }
  if (!cand.length) result.debug = { s1: s1.error || String(s1.answer || '').slice(-300), raw: raw.length };
  result.left = left;
  const toCache = JSON.stringify(result);
  try { await addBranches(env, ctx, verified, lat, lng, osmEarly, sub ? { device: devId, cap: sub.cap } : null); } catch (e) { result.branch_error = String(e && e.message || e).slice(0, 80); }
  result.ms = { search: T1 - T0, pages: T2 - T1, branches: Date.now() - T2 };
  if (test) {
    const c = caps(env, false, await growMicro(env));
    const g = async (k, w) => (((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(k, w).first()) || { n: 0 }).n);
    result._test = { ...meter, ms: Date.now() - T0, raw_offers: raw.length, candidates: cand.length,
      budget: { day_spent: await g(today(), 'spend'), day_cap: c.day, month_spent: await g(thisMonth(), 'spend'), month_cap: c.month, test_spent: await g('all', 'test:spend'), test_cap: TEST_CAP_MICRO } };
  }
  try { await memPut(env, key, JSON.parse(toCache)); } catch {}
  try { await savePrices(env, prodKey(query), verified); } catch {}
  return json(result, 200, origin);
  } finally { await lockFree(env, lockK); }
}

// ---------- Chipi helper chat: only about Chipi and shopping, no web search (cheap) ----------
const ASSIST_PER_DAY = 15;
const ASSIST_PROMPT = `You are "Chipi" (צ׳יפי), the friendly helper inside the Chipi price-comparison app for Israel.
Answer ONLY about: how to use the Chipi app, and general shopping questions (what to look for when buying a product type, how to compare, what a spec means, consumer rights in Israel in general terms).
If asked anything else (general knowledge, personal life, news, coding, politics, medicine beyond a product label), say kindly in one sentence that you only help with Chipi and shopping, and offer a shopping-related way you can help.
You cannot see live prices. For a price or "where is it cheapest", tell the user to scan or type the product in Chipi (the camera, barcode, typing or microphone buttons on the scan screen) and Chipi will check the stores.
Never invent prices, store stock, or store policies. Do not give legal or medical advice; give general information and suggest checking with the store or a professional.
Reply in the user's language (Hebrew by default), short and clear: at most 6 short lines, simple words, no markdown headings.
In Hebrew always write the name as צ׳יפי (never "Chipi"). Use the exact Hebrew button names: "🔔 תודיעו לי כשהמחיר יורד או חוזר למלאי", tabs "סריקה", "כלים", "שמורים", "פרופיל", scan modes "צילום", "ברקוד", "כתיבה", "הקלטה", filters "הכל", "📍 קרוב אליי", "⚡ הכי מהר", "🚚 משלוח חינם".

What Chipi does (use this to explain the app):
- Scan screen: photo (camera button, zoom 1x/2x/3x, flash ⚡ when the phone supports it, gallery 🖼), barcode, typing, or voice. Chipi identifies the product.
- Results: real prices read from each store's own product page (marked ✓), stock (in stock / out of stock), exact product or the closest similar one (marked ≈ with what is different), nearest branch with address, distance, opening hours and Waze, delivery price and time when the store states them. Tabs: Israel and Abroad (abroad is checked when the tab is opened, price to the door with VAT).
- Filters: all, near me 📍, fastest ⚡, free delivery 🚚. Crown 👑 marks the lowest price we found, including delivery (not a guarantee that no cheaper price exists).
- Free: 3 new up-to-date store checks a day; products someone already checked today are free and unlimited. One free price alert: in the results tap "🔔 Tell me when the price drops"; it is checked every morning and shown in Saved.
- Saved ♥ tab: saved products and the alert. Tools 🧰 tab: ingredient scanner (allergens), unit-price calculator, installments calculator, real-deal checker, fuel prices, holiday lists, my dates, savings, Eilat VAT-free, clubs and benefits, Yad2.
- Profile 👤: language (Hebrew, English, Russian, Arabic), simple mode, bigger text, read aloud, read every action aloud.
- Paid plans (Basic, Premium) are coming soon; nothing is charged today.
- Supermarket items (food, drinks, cleaning, toiletries): Chipi shows the price each food chain published today under the price-transparency law, with the nearest branch; these are usually the regular shelf prices, without deals or club prices.
- Do not help find, compare or buy cigarettes, tobacco, e-cigarettes, vapes or hookahs; say kindly that Chipi does not cover them. Quit-smoking products are fine.`;

async function chipiAssist(env, request, origin) {
  let b = {};
  try { b = await request.json(); } catch {}
  const device = cleanDev(b.device);
  if (!device) return json({ error: 'device' }, 400, origin);
  await seen(env, device, request.headers.get('CF-Connecting-IP'));
  const msgs = (Array.isArray(b.msgs) ? b.msgs : []).slice(-8)
    .map(m => ({ role: m && m.role === 'assistant' ? 'assistant' : 'user', content: clean(m && m.content, 600) }))
    .filter(m => m.content);
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json({ error: 'empty' }, 400, origin);
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!(await budgetOk(env, true))) return json({ error: 'budget' }, 429, origin);
  if (env.DB) {
    await ensureUsage(env.DB);
    const day = today(), who = 'assist:' + device;
    const n = ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(day, who).first()) || { n: 0 }).n;
    if (n >= ASSIST_PER_DAY) return json({ error: 'limit', per: ASSIST_PER_DAY }, 429, origin);
    await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1').bind(day, who).run();
  }
  const lang = ['he', 'en', 'ru', 'ar'].includes(b.lang) ? b.lang : 'he';
  const r = await callClaude(env, { model: CHIPI_MODEL, max_tokens: 500, system: ASSIST_PROMPT + `\nThe app language is "${lang}".`, messages: msgs }, { feature: 'assist', assist: true });
  if (r.budget) return json({ error: 'budget' }, 429, origin);
  if (!r.ok || !r.data) return json({ error: 'fail', status: r.status }, 502, origin);
  const text = (r.data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
  return json({ text: text.slice(0, 1500) }, 200, origin);
}

// ---------- Price history and price alerts ----------
// Every checked price is kept, so later we can show how a price moved and re-check pages without AI.
const FREE_WATCHES = 1;
async function histTables(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS prices (pk TEXT NOT NULL, host TEXT NOT NULL, price REAL NOT NULL, stock TEXT, t INTEGER NOT NULL)').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS prices_pk ON prices (pk, t)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS watches (id TEXT PRIMARY KEY, device TEXT NOT NULL, pk TEXT NOT NULL, q TEXT, he TEXT, name TEXT, base REAL, best REAL, best_store TEXT, best_url TEXT, stock_back INTEGER DEFAULT 0, urls TEXT NOT NULL, t INTEGER NOT NULL, checked INTEGER)').run();
}
async function savePrices(env, pk, list) {
  if (!list || !list.length) return;
  await histTables(env);
  const t = Date.now();
  const st = env.DB.prepare('INSERT INTO prices (pk, host, price, stock, t) VALUES (?, ?, ?, ?, ?)');
  await env.DB.batch(list.filter(v => v.match !== 'similar' && v.price > 0).slice(0, 12).map(v => st.bind(pk, v.host || '', v.price, v.stock || '', t)));
}
function cleanDev(v) { const d = String(v || ''); return /^[a-z0-9]{8,32}$/.test(d) ? d : ''; }

async function chipiWatch(env, request, origin) {
  let b = {};
  try { b = await request.json(); } catch {}
  const device = cleanDev(b.device);
  if (!device) return json({ error: 'device' }, 400, origin);
  await histTables(env);
  // Alerts cost no AI (pages are read directly), so the plan only sets how many.
  const sw = await getSub(env, device), MAXW = sw ? (sw.plan === 'premium' ? 30 : 10) : FREE_WATCHES;
  if (!b.action) {
    // New alerts per internet address per day: stops a bot from filling the nightly checks with fake phones.
    await ensureUsage(env.DB);
    const ipk = 'watchip:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
    const nIp = ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(today(), ipk).first()) || { n: 0 }).n;
    if (nIp >= 20) return json({ error: 'limit', why: 'ip' }, 429, origin);
    if (!(await netShare(env, 'watch', request.headers.get('CF-Connecting-IP'), 500))) return json({ error: 'limit', why: 'network' }, 429, origin);
    if (!(await dayCeiling(env, 'watch~all', 2000))) return json({ error: 'limit', why: 'busy today' }, 429, origin);
    await bump(env, today(), ipk, 1);
  }
  if (b.action === 'remove') {
    await env.DB.prepare('DELETE FROM watches WHERE id = ? AND device = ?').bind(String(b.id || ''), device).run();
    return json({ ok: true }, 200, origin);
  }
  if (b.action === 'list') {
    const r = await env.DB.prepare('SELECT id, name, base, best, best_store, best_url, stock_back, t, checked FROM watches WHERE device = ? ORDER BY t DESC').bind(device).all();
    return json({ watches: r.results || [], max: MAXW }, 200, origin);
  }
  // add
  const q = clean(b.q, 160), he = clean(b.he, 160), name = clean(b.name || b.he || b.q, 120);
  const urls = (Array.isArray(b.urls) ? b.urls : []).map(u => ({ url: String(u.url || ''), store: clean(u.store, 40), host: clean(u.host, 60), price: Number(u.price) || 0, out: !!u.out }))
    .filter(u => /^https:\/\//.test(u.url) && u.price > 0).slice(0, 6);
  if (!q || !urls.length) return json({ error: 'nothing to watch' }, 400, origin);
  const pk = prodKey(q);
  const have = await env.DB.prepare('SELECT id, pk FROM watches WHERE device = ?').bind(device).all();
  const same = (have.results || []).find(w => w.pk === pk);
  if (!same && (have.results || []).length >= MAXW) return json({ error: 'limit', max: MAXW, watches: have.results }, 429, origin);
  const inStock = urls.filter(u => !u.out);
  const base = Math.min(...(inStock.length ? inStock : urls).map(u => u.price));
  const id = same ? same.id : crypto.randomUUID().slice(0, 12);
  await env.DB.prepare('INSERT OR REPLACE INTO watches (id, device, pk, q, he, name, base, best, best_store, best_url, stock_back, urls, t, checked) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0, ?, ?, NULL)')
    .bind(id, device, pk, q, he, name, base, JSON.stringify(urls), Date.now()).run();
  return json({ ok: true, id, base, max: MAXW }, 200, origin);
}

// Once a day: read the watched product pages again (no AI, no search) and note drops and returns to stock.
async function recheckWatches(env) {
  await histTables(env);
  // Runs every 15 minutes and reads at most PAGES_PER_RUN pages, so a run stays inside the free plan's limits
  // (50 outside requests and little CPU per run). Each watch is checked about once a day. Pages watched by
  // several people are read once. No AI is used, so alerts cost nothing but these page reads.
  const PAGES_PER_RUN = 12;
  // Reading store pages in the background is part of the live store checks, which are off in the staged launch.
  if (await isOff(env, 'watch') || await isOff(env, 'live')) return;
  const r = await env.DB.prepare('SELECT * FROM watches WHERE COALESCE(checked, 0) < ? ORDER BY COALESCE(checked, 0) ASC LIMIT 10').bind(Date.now() - 20 * 3600_000).all();
  const pageCache = new Map();
  let reads = 0;
  for (const w of r.results || []) {
    let urls = [];
    try { urls = JSON.parse(w.urls); } catch {}
    const need = urls.filter(u => !pageCache.has(u.url)).length;
    if (reads + need > PAGES_PER_RUN && reads > 0) break;
    const fresh = [];
    for (const u of urls) {
      let res = pageCache.get(u.url);
      if (!res && !pageCache.has(u.url)) {
        reads++;
        try { res = await checkPage({ url: u.url, store: u.store, host: u.host, price: u.price, match: 'exact' }, w.q, w.he, env); } catch { res = null; }
        pageCache.set(u.url, res);
      }
      if (res && res.status === 'verified' && res.price > 0) fresh.push({ ...u, price: res.price, out: res.stock === 'out', match: res.match });
    }
    if (!fresh.length) { await env.DB.prepare('UPDATE watches SET checked = ? WHERE id = ?').bind(Date.now(), w.id).run(); continue; }
    try { await savePrices(env, w.pk, fresh.map(f => ({ host: f.host, price: f.price, stock: f.out ? 'out' : 'in', match: f.match }))); } catch {}
    const inStock = fresh.filter(f => !f.out && f.match !== 'similar');
    const best = inStock.sort((a, b) => a.price - b.price)[0];
    const wasOut = urls.every(u => u.out);
    await env.DB.prepare('UPDATE watches SET best = ?, best_store = ?, best_url = ?, stock_back = ?, checked = ? WHERE id = ?')
      .bind(best ? best.price : null, best ? best.store : null, best ? best.url : null, wasOut && best ? 1 : 0, Date.now(), w.id).run();
  }
}

async function chipiHistory(env, request, origin) {
  let b = {};
  try { b = await request.json(); } catch {}
  const q = clean(b.q, 160);
  if (!q) return json({ error: 'q' }, 400, origin);
  await histTables(env);
  const r = await env.DB.prepare("SELECT date(t / 1000, 'unixepoch') AS day, MIN(price) AS low, COUNT(*) AS n FROM prices WHERE pk = ? GROUP BY day ORDER BY day").bind(prodKey(q)).all();
  return json({ days: r.results || [] }, 200, origin);
}

// ---------- Chipi app: abroad prices, only when the shopper opens the abroad tab ----------
async function chipiAbroad(env, request, origin, ctx) {
  let b = {};
  try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const q = clean(b.q, 160), ref = Number(b.ref) || 0;
  if (!q) return json({ error: 'query missing' }, 400, origin);
  const key = 'ab:' + prodKey(q);
  let res = await memGet(env, key, 24 * 3600_000);
  if (!res) {
    if (!(await budgetOk(env))) return json({ error: 'budget' }, 429, origin);
    const a = await abroadCore(env, ctx, q);
    if (a.error) return json({ error: 'search failed' }, 502, origin);
    res = { offers: a.offers, rate: a.rate, checked_at: new Date().toISOString() };
    try { await memPut(env, key, res); } catch {}
  }
  // Far cheaper than the Israeli price = probably fake, used or a part.
  const offers = ref ? res.offers.filter(o => o.total_ils >= ref * 0.6) : res.offers;
  return json({ ...res, offers }, 200, origin);
}

// ---------- Chipi app: the physical branches of one store (asked once, kept for 30 days) ----------
const BR_PROMPT = (store, host) => `List every physical shop (branch) in Israel of the store "${store}"${host ? ` (website ${host})` : ''}. Look at its branches, stores or contact page.
Answer with ONLY one JSON object, no markdown, never a " character inside a value:
{"branches":[{"name":"short branch name, e.g. קניון הזהב","address":"street and number, city"}]}
Up to 40 branches, in Hebrew. Use only branches you saw. If it sells online only, return an empty list.`;
async function chipiBranches(env, request, origin, ctx) {
  let b = {};
  try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const store = clean(b.store, 40), host = clean(b.host, 60).replace(/^www\./, '');
  if (!store && !host) return json({ branches: [] }, 200, origin);
  const branches = await storeBranches(env, ctx, { store, host }).catch(() => []);
  return json({ store, host, branches }, 200, origin);
}

// ---------- Branches near the shopper, found on the server so the app gets one finished answer ----------
const CITY_LL = {"תל אביב": [32.0853, 34.7818], "tel aviv": [32.0853, 34.7818], "ירושלים": [31.7683, 35.2137], "jerusalem": [31.7683, 35.2137], "חיפה": [32.794, 34.9896], "haifa": [32.794, 34.9896], "ראשון לציון": [31.973, 34.7925], "rishon": [31.973, 34.7925], "פתח תקווה": [32.0871, 34.8875], "petah tikva": [32.0871, 34.8875], "אשדוד": [31.8014, 34.6435], "ashdod": [31.8014, 34.6435], "נתניה": [32.3215, 34.8532], "netanya": [32.3215, 34.8532], "באר שבע": [31.252, 34.7915], "beer sheva": [31.252, 34.7915], "חולון": [32.0158, 34.7874], "holon": [32.0158, 34.7874], "בני ברק": [32.0807, 34.8338], "bnei brak": [32.0807, 34.8338], "רמת גן": [32.0684, 34.8248], "ramat gan": [32.0684, 34.8248], "אשקלון": [31.6688, 34.5743], "ashkelon": [31.6688, 34.5743], "רחובות": [31.8928, 34.8113], "rehovot": [31.8928, 34.8113], "בת ים": [32.0171, 34.7454], "bat yam": [32.0171, 34.7454], "הרצליה": [32.1624, 34.8447], "herzliya": [32.1624, 34.8447], "כפר סבא": [32.1782, 34.9076], "kfar saba": [32.1782, 34.9076], "חדרה": [32.434, 34.9196], "hadera": [32.434, 34.9196], "מודיעין": [31.898, 35.0104], "modiin": [31.898, 35.0104], "רעננה": [32.1848, 34.8713], "raanana": [32.1848, 34.8713], "לוד": [31.9516, 34.8953], "lod": [31.9516, 34.8953], "רמלה": [31.9293, 34.8656], "ramla": [31.9293, 34.8656], "נצרת": [32.6996, 35.3035], "nazareth": [32.6996, 35.3035], "עפולה": [32.6078, 35.2897], "afula": [32.6078, 35.2897], "אילת": [29.5577, 34.9519], "eilat": [29.5577, 34.9519], "טבריה": [32.7959, 35.531], "tiberias": [32.7959, 35.531], "קריית גת": [31.61, 34.7642], "kiryat gat": [31.61, 34.7642], "נהריה": [33.0089, 35.0981], "nahariya": [33.0089, 35.0981], "עכו": [32.9281, 35.082], "acre": [32.9281, 35.082], "כרמיאל": [32.9171, 35.295], "karmiel": [32.9171, 35.295], "קריית שמונה": [33.2073, 35.5697], "kiryat shmona": [33.2073, 35.5697], "דימונה": [31.07, 35.0333], "dimona": [31.07, 35.0333], "גבעתיים": [32.0722, 34.8125], "givatayim": [32.0722, 34.8125], "הוד השרון": [32.15, 34.888], "hod hasharon": [32.15, 34.888], "ראש העין": [32.0956, 34.9566], "rosh haayin": [32.0956, 34.9566], "יבנה": [31.8781, 34.7381], "yavne": [31.8781, 34.7381], "נס ציונה": [31.9293, 34.7987], "ness ziona": [31.9293, 34.7987], "אום אל פחם": [32.5194, 35.1536], "umm al-fahm": [32.5194, 35.1536], "טייבה": [32.2667, 35.0103], "sderot": [31.525, 34.5961], "שדרות": [31.525, 34.5961], "אופקים": [31.3141, 34.6203], "נתיבות": [31.4231, 34.5886], "בית שמש": [31.747, 34.9881], "beit shemesh": [31.747, 34.9881], "צפת": [32.9646, 35.496], "safed": [32.9646, 35.496], "זכרון יעקב": [32.5719, 34.9522], "יוקנעם": [32.6594, 35.11], "קריית אתא": [32.809, 35.106], "קריית ביאליק": [32.827, 35.086], "קריית מוצקין": [32.835, 35.078], "נשר": [32.77, 35.04], "מעלות": [33.017, 35.271], "שפרעם": [32.8056, 35.1694]};
function cityLL(t) {
  t = String(t || '').toLowerCase().replace(/[׳'"״\-]/g, ' ').replace(/\s+/g, ' ');
  let best = null;
  for (const k in CITY_LL) if (k.length > 2 && t.includes(k) && (!best || k.length > best.length)) best = k;
  return best ? CITY_LL[best] : null;
}
const reEsc = (a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function namesOf(o) {
  const out = new Set([o.store, o.store_en].filter(Boolean).map(String));
  if (o.host) { const h = o.host.replace(/^(www|shop|m)\./, '').split('.')[0]; if (h.length > 2) out.add(h); }
  return [...out].map(x => x.trim()).filter(x => x.length > 1);
}
const wordRe = (a) => new RegExp('(^|[^a-z0-9א-ת])' + reEsc(a) + '($|[^a-z0-9א-ת])', 'i');

async function overpass(q) {
  let done = false;
  const ask = (url, wait) => new Promise((resolve, reject) => setTimeout(async () => {
    if (done) return reject(new Error('not needed'));
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'Chipi price app (chipiapp1)' }, signal: AbortSignal.timeout(16000) });
      if (!r.ok) return reject(new Error(String(r.status)));
      const j = await r.json();
      if (!Array.isArray(j.elements)) return reject(new Error('bad'));
      done = true;
      resolve(j.elements);
    } catch (e) { reject(e); }
  }, wait));
  try { return await Promise.any(OSM_SERVERS.map((u, i) => ask(u, [0, 2500, 6000, 10000][i]))); } catch { return []; }
}
// Address lookups are kept 30 days, so the same address is never asked twice (Nominatim's rules ask for caching).
async function geocode(addr, env) {
  const k = 'gc:' + String(addr).toLowerCase().slice(0, 120);
  const hit = env ? await memGet(env, k, 30 * 86400_000).catch(() => null) : null;
  if (hit) return hit.ll;
  const ll = await geocode0(addr);
  if (env && ll) { try { await memPut(env, k, { ll }); } catch {} }
  return ll;
}
async function reverse(lat, lon, env) {
  const k = 'rv:' + (+lat).toFixed(4) + ',' + (+lon).toFixed(4);
  const hit = env ? await memGet(env, k, 30 * 86400_000).catch(() => null) : null;
  if (hit) return hit.a;
  const a = await reverse0(lat, lon);
  if (env && a) { try { await memPut(env, k, { a }); } catch {} }
  return a;
}
// Address <-> place for the app. Nominatim's public server allows 1 request a second for the whole app, so answers are kept
// 30 days and a new (not kept) lookup is made at most once a second app-wide and 40 times a day per network; otherwise the app does without.
async function geoLookup(env, request, origin) {
  let b = {}; try { b = await request.json(); } catch {}
  const q = clean(b.q, 120), la = num(b.lat), lo = num(b.lon);
  if (!q && (la == null || lo == null || la < 29 || la > 34 || lo < 34 || lo > 36.2)) return json({ error: 'bad request' }, 400, origin);
  const k = q ? 'gc:' + q.toLowerCase().slice(0, 120) : 'rv:' + la.toFixed(4) + ',' + lo.toFixed(4);
  const hit = await memGet(env, k, 30 * 86400_000).catch(() => null);
  if (hit) return json(q ? { ll: hit.ll } : { a: hit.a }, 200, origin);
  const ip = request.headers.get('cf-connecting-ip') || 'x', day = today();
  try {
    await ensureUsage(env.DB);
    const n = ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(day, 'geo:' + ip).first()) || { n: 0 }).n;
    if (n >= 40) return json({ busy: 1 }, 200, origin);
    const last = await env.DB.prepare("SELECT t FROM memory WHERE k = 'nom:last'").first();
    if (last && Date.now() - last.t < 1100) return json({ busy: 1 }, 200, origin);
    await env.DB.prepare('INSERT INTO memory (k, v, t) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t').bind('nom:last', '1', Date.now()).run();
    await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1').bind(day, 'geo:' + ip).run();
  } catch {}
  if (q) { const ll = await geocode(q, env); return json({ ll }, 200, origin); }
  const a = await reverse(la, lo, env); return json({ a }, 200, origin);
}
async function geocode0(addr) {
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&countrycodes=il&limit=1&accept-language=he&q=' + encodeURIComponent(addr), { headers: { 'user-agent': 'Chipi price app (chipiapp1)' }, signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    return j && j[0] ? [+j[0].lat, +j[0].lon] : null;
  } catch { return null; }
}
async function reverse0(lat, lon) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=he&lat=${lat}&lon=${lon}`, { headers: { 'user-agent': 'Chipi price app (chipiapp1)' }, signal: AbortSignal.timeout(6000) });
    const j = await r.json(), a = j.address || {};
    return [[a.road, a.house_number].filter(Boolean).join(' '), a.city || a.town || a.village || a.suburb].filter(Boolean).join(', ');
  } catch { return ''; }
}
async function storeBranches(env, ctx, o, sub) {
  const key = 'br:' + (o.host || o.store).toLowerCase();
  const hit = await memGet(env, key, 30 * 86400_000);
  if (hit) return hit.branches || [];
  // A subscriber's check pays for a new store's branch search from his own allowance (and the reserve), never the owner's budget.
  if (!sub && !(await budgetOk(env))) return [];
  const s = await searchJson(env, BR_PROMPT(o.store, o.host), 2, 'branches', sub || null);
  const branches = ((s.parsed && Array.isArray(s.parsed.branches)) ? s.parsed.branches : [])
    .filter(x => x && (x.address || x.name)).slice(0, 40).map(x => ({ name: clean(x.name, 40), address: clean(x.address, 80) }));
  if (!s.error) { try { await memPut(env, key, { branches }); } catch {} }
  return branches;
}
// For every store: its branches sorted by distance from the shopper, with an exact address when we can get one.
// The map search for branches is free, so it can start early, while the store pages are still being read.
// Branches come from the daily OpenStreetMap extract (data branch, geo/chain/<key>.json): one small file per chain name.
// The public Overpass servers are used only if the owner turns OSM_LIVE on (their rules do not allow commercial apps).
// The daily data (same files as the app reads). The separate public data-only repository is used as soon as it exists
// (step 1 of making the code repository private); until then the old place. Checked once per worker start.
const DATA_OLD = 'https://raw.githubusercontent.com/yestrin31-boop/Live-prices/data/geo/', DATA_NEXT = 'https://raw.githubusercontent.com/yestrin31-boop/chipi-data/data/geo/';
let DATA_GEO = DATA_OLD, DATA_P = null;
function dataReady() { return DATA_P || (DATA_P = fetch(DATA_NEXT.replace(/geo\/$/, '') + 'meta.json', { signal: AbortSignal.timeout(3000) }).then(r => { if (r.ok) DATA_GEO = DATA_NEXT; }).catch(() => {})); }
// The same key in data/geo.py and index.html: keep the three identical.
function chainKey(name) {
  const k = String(name || '').toLowerCase().replace(/[^0-9a-z\u0590-\u05ff]/g, '');
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(k)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return { k, h: h.toString(16).padStart(8, '0') };
}
async function chainFile(h) {
  try {
    const r = await fetch(DATA_GEO + 'chain/' + h + '.json', { cf: { cacheTtl: 6 * 3600, cacheEverything: true }, signal: AbortSignal.timeout(6000) });
    return r.ok ? await r.json() : [];
  } catch { return []; }
}
async function osmBranches(offers, lat, lng, env) {
  const me = Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? [lat, lng] : null;
  if (!me || !offers.length) return [];
  const hs = [...new Set(offers.flatMap(namesOf).map(n => chainKey(n)).filter(x => x.k.length >= 2).map(x => x.h))].slice(0, 12);
  const files = await Promise.all(hs.map(chainFile));
  const seen = new Set(), els = [];
  for (const f of files) for (const it of f) {
    const id = it.la + ',' + it.lo; if (seen.has(id)) continue; seen.add(id);
    if (km(me[0], me[1], it.la, it.lo) <= 40) els.push({ lat: it.la, lon: it.lo, tags: it.t || {} });
  }
  if (!els.length && env && env.OSM_LIVE === '1') {
    const RE = [...new Set(offers.flatMap(namesOf))].map(n => reEsc(n).replace(/"/g, '\\"')).join('|');
    const a = `(around:40000,${me[0]},${me[1]})`;
    return overpass(`[out:json][timeout:20];(nwr["name"~"${RE}",i]${a};nwr["brand"~"${RE}",i]${a};nwr["name:en"~"${RE}",i]${a};nwr["name:he"~"${RE}",i]${a};);out center 300;`).catch(() => []);
  }
  return els;
}

async function addBranches(env, ctx, offers, lat, lng, osmEarly, sub) {
  if (!offers.length) return;
  const me = Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? [lat, lng] : null;
  const osmP = osmEarly || osmBranches(offers, lat, lng, env);
  const listP = Promise.all(offers.map((o, i) => i < 6 ? storeBranches(env, ctx, o, sub).catch(() => []) : Promise.resolve([])));
  const [els, lists] = await Promise.all([osmP, listP]);
  const jobs = [];
  offers.forEach((o, i) => {
    const res = [];
    const geoOk = i < 8;
    const al = namesOf(o).map(wordRe);
    (els || []).forEach(e => {
      const t = e.tags || {}, la = e.lat || (e.center || {}).lat, lo = e.lon || (e.center || {}).lon;
      if (!la || ![t.name, t.brand, t['name:en'], t['name:he']].filter(Boolean).some(n => al.some(r => r.test(n)))) return;
      const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
      res.push({ name: t['addr:place'] || '', address: [street, t['addr:city']].filter(Boolean).join(', '), lat: la, lon: lo, km: km(me[0], me[1], la, lo), src: 'map', hours: clean(t.opening_hours, 160) });
    });
    (lists[i] || []).forEach(b => {
      const ll = cityLL(b.address + ' ' + b.name);
      // skip a listed branch that the map already has in the same city
      res.push({ name: b.name, address: b.address, lat: null, lon: null, km: me && ll ? km(me[0], me[1], ll[0], ll[1]) : null, approx: true, src: 'site' });
    });
    res.sort((a, c) => (a.km ?? 1e9) - (c.km ?? 1e9));
    // drop duplicates (same address)
    const seen = new Set();
    o.branches = res.filter(b => { const k = (b.address || b.name).replace(/\s/g, ''); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 30);
    const best = o.branches[0];
    if (geoOk && best && best.src === 'map' && !best.address) jobs.push(reverse(best.lat, best.lon, env).then(a => { best.address = a; }));
    if (geoOk && best && best.src === 'site' && best.address) jobs.push(geocode(best.address, env).then(ll => { if (ll) { best.lat = ll[0]; best.lon = ll[1]; if (me) { best.km = km(me[0], me[1], ll[0], ll[1]); best.approx = false; } } }));
  });
  // Nominatim allows about one request a second: space them out.
  for (let i = 0; i < jobs.length; i++) { await jobs[i]; }
  offers.forEach(o => { o.nearest = o.branches && o.branches[0] || null; });
}

// ---------- Round 21, pilot questions: anonymous monthly counts only ----------
// "Did you find it?", "How much did you save?", "Would you pay?". Nothing about the person is kept: no device code,
// no text, no search words; only a counter per answer per month (usage table, kept 400 days like other monthly counts).
// Off until the owner turns on "pulse" in the admin page (start of the pilot).
const PULSE = { found: ['yes', 'no'], saved: ['none', 'lt20', '20to50', 'gt50'], pay: ['yes', 'maybe', 'no'] };
async function chipiPulse(env, request, origin) {
  if (!env.DB) return json({ on: false }, 200, origin);
  const on = !(await isOff(env, 'pulse'));
  let b = {};
  try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const q = String(b.q || ''), a = String(b.a || '');
  if (q === 'cfg') return json({ on }, 200, origin);   // the app asks once per visit whether to show the questions
  if (!on) return json({ error: 'off' }, 403, origin);
  if (!PULSE[q] || !PULSE[q].includes(a)) return json({ error: 'bad request' }, 400, origin);
  if (!(await netShare(env, 'pulse', request.headers.get('CF-Connecting-IP'), 300))) return json({ error: 'limit' }, 429, origin);
  if (!(await dayCeiling(env, 'pulse~all', 5000))) return json({ error: 'limit' }, 429, origin);
  await bump(env, thisMonth(), 'pulse:' + q + ':' + a, 1);
  return json({ ok: true }, 200, origin);
}

// ---------- Chipi app: ideas and feedback from users ----------
async function chipiFeedback(env, request, origin) {
  if (!env.DB) return json({ error: 'db missing' }, 501, origin);
  let b = {};
  try { b = await request.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
  const text = String(b.text || '').trim().slice(0, 1000);
  const stars = Math.max(0, Math.min(5, parseInt(b.stars, 10) || 0));
  const lang = /^(he|en|ru|ar)$/.test(b.lang) ? b.lang : '';
  if (!text && !stars) return json({ error: 'empty' }, 400, origin);
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, stars INTEGER, lang TEXT, created_at TEXT NOT NULL)').run();
  await ensureUsage(env.DB);
  const ip = 'fb:' + (request.headers.get('CF-Connecting-IP') || 'unknown'), day = new Date().toISOString().slice(0, 10);
  const row = await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(day, ip).first();
  if (row && row.n >= 10) return json({ error: 'limit' }, 429, origin);
  // Round 16 (bot test): a ceiling for everyone together, so bots with changing addresses cannot fill the database
  if (!(await netShare(env, 'fb', request.headers.get('CF-Connecting-IP'), 75))) return json({ error: 'limit' }, 429, origin);
  const all = await env.DB.prepare("SELECT n FROM usage WHERE day = ? AND who = 'fb~all'").bind(day).first();
  if (all && all.n >= 300) return json({ error: 'limit', why: 'busy today' }, 429, origin);
  await env.DB.prepare("INSERT INTO usage (day, who, n) VALUES (?, 'fb~all', 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1").bind(day).run();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1').bind(day, ip),
    env.DB.prepare('INSERT INTO feedback (text, stars, lang, created_at) VALUES (?, ?, ?, ?)').bind(text, stars, lang, new Date().toISOString()),
  ]);
  return json({ ok: true }, 200, origin);
}


// ---------- Map data for the fuel-station tool ----------
// The page sends an Overpass query; the worker asks the public map servers in parallel and
// keeps the answer for a day, so the next person in the same area gets it at once.
const OSM_SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
async function osmProxy(request, origin, ctx) {
  const form = new URLSearchParams(await request.text());
  const data = form.get('data') || '';
  if (!data.startsWith('[out:json]') || data.length > 30000 || /\b(make|convert|area\s*\[)/.test(data)) return json({ error: 'bad query' }, 400, origin);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  const id = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const cache = caches.default;
  const key = new Request('https://osm-cache.chipi/' + id);
  const hit = await cache.match(key);
  if (hit) return new Response(await hit.text(), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Chipi-Cache': 'hit', ...cors(origin) } });
  const ask = (url, wait) => new Promise((resolve, reject) => setTimeout(async () => {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(data), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'Chipi price app (chipiapp1)' }, signal: AbortSignal.timeout(22000) });
      if (!r.ok) return reject(new Error(String(r.status)));
      const text = await r.text();
      const j = JSON.parse(text);
      if (!Array.isArray(j.elements) || (j.remark && /error|timed out|runtime/i.test(j.remark))) return reject(new Error('remark'));
      if (!j.elements.length) return reject(new Error('empty'));
      resolve(text);
    } catch (e) { reject(e); }
  }, wait));
  let text;
  try { text = await Promise.any(OSM_SERVERS.map((u, i) => ask(u, [0, 300, 1500, 3000][i]))); }
  catch (e) { return json({ elements: [], remark: 'all map servers failed', why: (e.errors || []).map((x) => String(x && x.message || x).slice(0, 60)) }, 502, origin); }
  ctx.waitUntil(cache.put(key, new Response(text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' } })));
  return new Response(text, { headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin) } });
}


// ---------- Routes for "on the way" (ATMs and fuel stations along a drive) ----------
// The destination search (OpenStreetMap Nominatim) and the driving route (OSRM) go through here,
// so we send one clear app name, keep answers for later, and can switch it off (env.ROUTE_OFF = "1")
// if either service asks us to, without an app update. Both services are free and must stay free in Chipi.
const ROUTE_PER_DAY = 40;
const GEO_UA = 'ChipiPriceApp/1.0 (+https://live-prices.chipiapp1.workers.dev/)';
let PLACES = null, PLACES_T = 0;
async function placeOf(to) {
  try {
    if (!PLACES || Date.now() - PLACES_T > 86400_000) {
      const r = await fetch(DATA_GEO + 'places.json', { cf: { cacheTtl: 6 * 3600, cacheEverything: true }, signal: AbortSignal.timeout(8000) });
      if (r.ok) { PLACES = {}; PLACES_T = Date.now(); const rank = { city: 3, town: 2, village: 1 };
        for (const p of await r.json()) for (const n of Object.values(p.n || {})) { const k = chainKey(n).k; if (k.length < 2) continue; const was = PLACES[k]; if (!was || (rank[p.p] || 0) > (rank[was.p] || 0)) PLACES[k] = { la: p.la, lo: p.lo, name: p.n['name:he'] || p.n.name, p: p.p }; } }
    }
    const k = chainKey(String(to).replace(/^ה(?=\S{3,})/, '')).k, k2 = chainKey(to).k;
    const hit = PLACES && (PLACES[k2] || PLACES[k]);
    return hit ? { la: hit.la, lo: hit.lo, name: hit.name } : null;
  } catch { return null; }
}
async function chipiRoute(env, request, origin) {
  if (env.ROUTE_OFF === '1') return json({ error: 'off' }, 503, origin);
  let b = {};
  try { b = await request.json(); } catch {}
  const device = cleanDev(b.device);
  const to = clean(b.to, 120), la = num(b.lat), lo = num(b.lng);
  if (!device || !to || la == null || lo == null || la < 29 || la > 34 || lo < 34 || lo > 36.2) return json({ error: 'bad request' }, 400, origin);
  if (env.DB) {
    await ensureUsage(env.DB);
    const who = 'route:' + device, day = today();
    const n = ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(day, who).first()) || { n: 0 }).n;
    if (n >= ROUTE_PER_DAY) return json({ error: 'limit', per: ROUTE_PER_DAY }, 429, origin);
    await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO UPDATE SET n = n + 1').bind(day, who).run();
  }
  const get = async (url, ms) => {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try { const r = await fetch(url, { headers: { 'user-agent': GEO_UA, 'accept-language': 'he' }, signal: ac.signal }); return r.ok ? await r.json() : null; }
    catch { return null; } finally { clearTimeout(t); }
  };
  // 1. the destination: a town from the daily list (no outside service), otherwise one address lookup, kept 30 days
  const gk = 'geo:' + to.toLowerCase();
  let dest = await placeOf(to) || await memGet(env, gk, 30 * 86400_000);
  if (!dest) {
    const g = await get('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=il&q=' + encodeURIComponent(to), 10000);
    if (!g || !g[0]) return json({ error: 'notfound' }, 200, origin);
    dest = { la: +(+g[0].lat).toFixed(5), lo: +(+g[0].lon).toFixed(5), name: String(g[0].name || g[0].display_name || to).split(',')[0].slice(0, 60) };
    await memPut(env, gk, dest);
  }
  // 2. the driving route (kept 7 days, start rounded to about 100 m)
  const rk = 'rt:' + la.toFixed(3) + ',' + lo.toFixed(3) + '>' + dest.la.toFixed(3) + ',' + dest.lo.toFixed(3);
  // The free OSRM demo server does not allow commercial use, so it is off unless the owner sets ROUTE_OSRM=1 for a test.
  // Without it the app looks along the straight line to the destination, with a wider band, and says so; Waze drives the way.
  let rt = env.ROUTE_OSRM === '1' ? await memGet(env, rk, 7 * 86400_000) : null;
  if (!rt && env.ROUTE_OSRM === '1') {
    const r = await get(`https://router.project-osrm.org/route/v1/driving/${lo.toFixed(5)},${la.toFixed(5)};${dest.lo.toFixed(5)},${dest.la.toFixed(5)}?overview=full&geometries=geojson`, 15000);
    const g = r && r.routes && r.routes[0];
    if (g) {
      const pts = g.geometry.coordinates.map((c) => [+c[1].toFixed(5), +c[0].toFixed(5)]);
      const out = [pts[0]];
      const far = (a, b) => Math.abs(a[0] - b[0]) * 111 + Math.abs(a[1] - b[1]) * 95 > 0.15;
      for (const p of pts) if (far(out[out.length - 1], p)) out.push(p);
      out.push(pts[pts.length - 1]);
      rt = { km: +(g.distance / 1000).toFixed(1), min: Math.round(g.duration / 60), line: out };
      await memPut(env, rk, rt);
    }
  }
  return json({ dest, route: rt || null }, 200, origin);
}


// ---------- Admin page data (only with the owner's ADMIN_KEY, a Cloudflare secret) ----------
// Counts only: no names, no searches, no locations. Wrong keys are counted per internet address and blocked after 10 a day.
const FEATURES = ['live', 'livetest', 'identify', 'assist', 'abroad', 'branches'];
// Compare secrets in the same time whatever they contain, so timing does not leak them.
function sameText(a, b) { a = String(a || ''); b = String(b || ''); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; }
async function chipiAdmin(env, request, origin) {
  if (!env.DB) return json({ error: 'no database' }, 500, origin);
  await ensureUsage(env.DB);
  const ipKey = 'adminbad:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
  const bad = ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(today(), ipKey).first()) || { n: 0 }).n;
  if (bad >= 10) return json({ error: 'blocked for today' }, 429, origin);
  const key = request.headers.get('x-admin-key') || '';
  let b = {};
  try { b = await request.json(); } catch {}
  // The daily backup job has its own key and can only read the backup.
  // Round 18: the daily feed pipeline (GitHub Actions, free) has its own key, FEED_KEY, that can do only the feed actions below.
  if (/^feed(s|part|skus|del|done)$/.test(String(b.action || '')) && env.FEED_KEY && env.FEED_KEY.length >= 24 && sameText(key, env.FEED_KEY)) return json(await feedApi(env, b), 200, origin);
  if (b.action === 'backup' && env.BACKUP_KEY && env.BACKUP_KEY.length >= 24 && sameText(key, env.BACKUP_KEY)) { try { await env.DB.prepare('CREATE TABLE IF NOT EXISTS audit (t INTEGER NOT NULL, action TEXT, ip TEXT)').run(); await env.DB.prepare('INSERT INTO audit (t, action, ip) VALUES (?, ?, ?)').bind(Date.now(), 'backup', request.headers.get('CF-Connecting-IP') || '').run(); } catch {} return json(await backupData(env), 200, origin); }
  // A secret pasted in the dashboard can carry a space or line break at the end: compare without it.
  const AK = String(env.ADMIN_KEY || '').trim();
  // Not set up (missing, or shorter than 16): say so, so the owner can fix the setting. Nobody can log in either way,
  // so this tells an outsider nothing useful, and it does not count as a wrong attempt.
  if (AK.length < 16) return json({ error: 'setup' }, 401, origin);
  if (!sameText(key.trim(), AK)) { await bump(env, today(), ipKey, 1); return json({ error: 'not allowed' }, 401, origin); }
  // Two-step login (round 17). A 6-digit code is good for about a minute, so after it is checked once the page gets a
  // signed session for 8 hours (the admin key is still needed with it). Lost phone: a one-time recovery code, whose
  // SHA-256 is in ADMIN_RECOVERY (comma-separated, set by the owner in Cloudflare). Each recovery code works once,
  // and every use sends the owner a Telegram alert.
  let viaRecovery = false;
  if (env.ADMIN_TOTP) {
    const sess = request.headers.get('x-admin-session') || '', rec = String(request.headers.get('x-admin-recovery') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    let pass = (sess && await adminSessionOk(AK, sess)) || await totpOk(env.ADMIN_TOTP, request.headers.get('x-admin-code'));
    if (!pass && rec.length >= 12 && env.ADMIN_RECOVERY) {
      const hh = await sha256hex(rec), list = String(env.ADMIN_RECOVERY).toLowerCase().split(/[\s,]+/).filter(x => /^[0-9a-f]{64}$/.test(x));
      if (list.some(x => sameText(x, hh)) && (await usageN(env, 'used', 'rec:' + hh.slice(0, 20))) === 0) {
        await bump(env, 'used', 'rec:' + hh.slice(0, 20), 1); pass = true; viaRecovery = true;
        const usedN = (await env.DB.prepare("SELECT COUNT(*) n FROM usage WHERE day = 'used' AND who LIKE 'rec:%'").first()).n;
        await notifyOwner(env, 'צ׳יפי: נכנסו ללוח הבקרה עם קוד שחזור חד־פעמי. אם זה לא אתה, החלף מיד את ADMIN_KEY ואת ADMIN_TOTP ב־Cloudflare. קודי שחזור שנשארו: ' + Math.max(0, list.length - usedN) + '.');
      }
    }
    if (!pass) { await bump(env, today(), ipKey, 1); return json({ error: 'code' }, 401, origin); }
  }
  if (b.action === 'session') return json({ session: env.ADMIN_TOTP ? await adminSession(AK) : '', recovery: viaRecovery, recovery_left: env.ADMIN_RECOVERY ? String(env.ADMIN_RECOVERY).split(/[\s,]+/).filter(x => /^[0-9a-fA-F]{64}$/.test(x)).length - (await env.DB.prepare("SELECT COUNT(*) n FROM usage WHERE day = 'used' AND who LIKE 'rec:%'").first()).n : null }, 200, origin);
  // Access record (security): every authorised admin action is written with its time and the monthly IP code, kept
  // two years. Visitor request logs stay off; this records who touched the data, not who used the app.
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS audit (t INTEGER NOT NULL, action TEXT, ip TEXT)').run();
    await env.DB.prepare('INSERT INTO audit (t, action, ip) VALUES (?, ?, ?)').bind(Date.now(), String(b.action || 'overview').slice(0, 40), request.headers.get('CF-Connecting-IP') || '').run();
    await env.DB.prepare('DELETE FROM audit WHERE t < ?').bind(Date.now() - 730 * 86400_000).run();
  } catch {}
  let note = '';
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run();
  // Incident review (11.12.2026): the old crowd-report table. Read-only. Counts by default; the full rows only on
  // explicit request, for the owner to keep as evidence offline. Nothing is changed or deleted here.
  // Read-only evidence: every automatic Admitad join attempt the server ever recorded (kept 400 days), the programmes
  // whose connection Admitad reports, and our partner table. Nothing is changed or cancelled here.
  if (b.action === 'agreements') {
    const applied = await memGet(env, 'adm:applied', 400 * 24 * 3600_000).catch(() => null);
    let progs = []; try { await admTable(env); progs = (await env.DB.prepare("SELECT id, name, conn FROM adm_programs WHERE conn IS NOT NULL AND conn != '' AND conn != 'none' ORDER BY conn, name LIMIT 300").all()).results || []; } catch {}
    let partners = []; try { await partnersTable(env); partners = (await env.DB.prepare('SELECT id, name, network, status, t FROM partners ORDER BY status, name').all()).results || []; } catch {}
    const st = await memGet(env, 'adm:state', 400 * 24 * 3600_000).catch(() => null);
    return json({ approved_list_10_12: ADM_APPLY, applied: applied || {}, programmes: progs, partners, admitad_phase: st && st.phase, lock: moneyState(env) }, 200, origin);
  }
  if (b.action === 'incident') {
    const q = async (sql) => { try { return (await env.DB.prepare(sql).all()).results || []; } catch (e) { return null; } };
    const exists = await q("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'reports'");
    if (!exists || !exists.length) return json({ exists: false }, 200, origin);
    const sum = (await q('SELECT COUNT(*) total, SUM(lat IS NOT NULL) with_location, COUNT(DISTINCT device) devices, COUNT(DISTINCT product_key) products, MIN(created_at) first, MAX(created_at) last FROM reports')) || [{}];
    const days = await q("SELECT date(created_at / 1000, 'unixepoch') day, COUNT(*) n, COUNT(DISTINCT device) devices, SUM(lat IS NOT NULL) with_location FROM reports GROUP BY day ORDER BY day");
    const out = { exists: true, summary: sum[0], by_day: days };
    if (b.full === true) out.rows = await q('SELECT * FROM reports ORDER BY created_at');
    return json(out, 200, origin);
  }
  if (b.action === 'block') {
    const h = String(b.host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h)) return json({ error: 'host' }, 400, origin);
    if (b.on) await env.DB.prepare('INSERT INTO flags (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('block:' + h, '1').run();
    else await env.DB.prepare('DELETE FROM flags WHERE k = ?').bind('block:' + h).run();
    FLAGS = null; FLAGS_T = 0; note = (b.on ? 'blocked ' : 'unblocked ') + h;
  }
  if (b.action === 'flag' && /^(all|live|identify|assist|abroad|branches|route|osm|watch|portal|pulse|src_(serper|brightdata|serpapi|admitad|feeds|stores|cars))$/.test(String(b.feature || ''))) {
    await env.DB.prepare('INSERT INTO flags (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('off:' + b.feature, b.off ? '1' : '0').run();
    if (DEFAULT_OFF.has(b.feature)) await env.DB.prepare('INSERT INTO flags (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('on:' + b.feature, b.off ? '0' : '1').run();
    FLAGS = null;
  }
  if (b.action === 'store' && /^(live|rejected|paused)$/.test(String(b.status || ''))) {
    await portalTables(env);
    // A store goes live only after it proved it owns its site.
    // Admitad non-circumvention (global terms 4.15/12.4, accepted 10.12.2026): a store that is an Admitad advertiser must not go live
    // through the direct portal without the owner's explicit confirmation (adm_ok), since a direct deal could count as circumvention.
    let admHit = null;
    if (b.status === 'live' && b.adm_ok !== true) {
      try {
        const st = await env.DB.prepare('SELECT host FROM stores WHERE id = ?').bind(clean(b.id, 20)).first();
        const h = String(st && st.host || '').replace(/^www\./, '');
        if (h) admHit = await env.DB.prepare("SELECT id, name FROM adm_programs WHERE REPLACE(host, 'www.', '') = ? OR ? LIKE '%.' || REPLACE(host, 'www.', '') LIMIT 1").bind(h, h).first();
      } catch {}
    }
    if (admHit) note = 'ADMITAD: ' + admHit.name + ' (' + admHit.id + ') מפרסמת ב־Admitad. העלאה ישירה עלולה להיחשב עקיפה לפי סעיף 4.15. לא הועלה. כדי להעלות בכל זאת צריך אישור מפורש.';
    else await env.DB.prepare("UPDATE stores SET status = ? WHERE id = ? AND (verified = 1 OR ? != 'live')").bind(b.status, clean(b.id, 20), b.status).run();
  }
  if (b.action === 'serper2') { await env.DB.prepare('INSERT INTO flags (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('serper2_on', b.on === true ? '1' : '0').run(); note = b.on === true ? 'חיפוש שני בשפה האחרת: פועל' : 'חיפוש שני בשפה האחרת: כבוי'; }
  if (b.action === 'fuel_check') { try { await fuelUpdate(env); } catch {} }
  if (b.action === 'fuel95' && Number(b.price) > 3 && Number(b.price) < 15 && /^\d{4}-\d{2}-\d{2}$/.test(String(b.from || ''))) {
    await env.DB.prepare('INSERT INTO flags (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('fuel95', Number(b.price) + '|' + b.from).run();
  }
  if (b.action === 'deal' && /^(ok|hidden)$/.test(String(b.state || ''))) {
    await portalTables(env);
    await env.DB.prepare('UPDATE store_deals SET state = ? WHERE id = ?').bind(b.state, clean(b.id, 20)).run();
    try { await caches.default.delete(new Request('https://chipi.cache/deals-now')); } catch {}
  }
  if (/^(partner_|network_set$|notice_set$|legal_set$|terms_check$|feed_set$)/.test(String(b.action || ''))) { const r = await partnerAdmin(env, b); if (r) note = r; }
  // Round 16: the owner's switch for automatic store approval (off by default)
  if (b.action === 'portal_auto') { await env.DB.prepare('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run(); await env.DB.prepare("INSERT INTO flags (k, v) VALUES ('portal_auto', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(b.on === true ? '1' : '0').run(); }
  if (b.action === 'fixed') {
    const usdIn = Math.max(0, Math.min(MONTHLY_BUDGET_USD, Number(b.usd) || 0));
    await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = excluded.n').bind(thisMonth(), 'fixed', Math.round(usdIn * 1e6)).run();
  }
  if (b.action === 'revenue' && /^(subs|ads|aff)$/.test(String(b.kind || ''))) {
    const ils = Math.max(0, Math.round(Number(b.ils) || 0));
    await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = excluded.n').bind(thisMonth(), 'rev:' + b.kind, ils).run();
  }
  if (b.action === 'grow') {
    // Extra budget for free users, only from income really received this month, after what subscribers are owed.
    const rev = (((await env.DB.prepare("SELECT SUM(n) s FROM usage WHERE day = ? AND who IN ('rev:subs','rev:ads','rev:aff')").bind(thisMonth()).first()) || {}).s) || 0;
    let owed = 0;
    try { await subsTable(env); for (const r of ((await env.DB.prepare("SELECT plan, yearly FROM subs WHERE expires > ? AND state IN ('ACTIVE','IN_GRACE_PERIOD','CANCELED')").bind(Date.now()).all()).results || [])) owed += subCapMicro(r.plan, !!r.yearly); } catch {}
    // Reserve first (owner-set, default 30%), then at most the owner-set share of the rest (default half) for paid services.
    const maxMicro = Math.max(0, Math.floor(rev * (1 - revenueReserve(env)) * revenueToServices(env) / SAFE_USD_ILS * 1e6) - owed);
    const want = Math.max(0, Math.round((Number(b.usd) || 0) * 1e6));
    const set = Math.min(want, maxMicro);
    await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = excluded.n').bind(thisMonth(), 'grow', set).run();
    note = set < want ? 'הוגבל ל־$' + (set / 1e6).toFixed(2) + ': זה מה שההכנסה נטו מאפשרת' : 'נשמר';
  }
  if (b.action === 'testalert') note = (await notifyOwner(env, 'צ׳יפי: בדיקת התראה. אם ההודעה הגיעה, ההתראות עובדות.').catch(() => false)) ? 'נשלחה' : 'לא נשלחה: חסרים TG_TOKEN או TG_CHAT, או שהם שגויים';
  if (b.action === 'backup') return json(await backupData(env), 200, origin);
  const d = today(), m = thisMonth();
  const rows = (await env.DB.prepare('SELECT day, who, n FROM usage WHERE day IN (?, ?)').bind(d, m).all()).results || [];
  const v = (k, w) => { const r = rows.find(x => x.day === k && x.who === w); return r ? r.n : 0; };
  const now = new Date(), dom = now.getUTCDate(), dim = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const usd = (x) => Math.round(x / 1e4) / 100;
  const grow = v(m, 'grow');
  const c = caps(env, true, grow);
  const monthUsd = usd(v(m, 'spend')), dayUsd = usd(v(d, 'spend'));
  const one = async (q, ...a) => { try { const r = await env.DB.prepare(q).bind(...a).first(); return r ? Object.values(r)[0] : 0; } catch { return 0; } };
  const feats = FEATURES.map(f => ({ feature: f, calls: v(m, 'fn:' + f), usd: usd(v(m, 'fc:' + f)), today_usd: usd(v(d, 'fc:' + f)), errors: v(m, 'err:' + f), refused_today: v(d, 'deny:' + f), held_usd: usd(v(m, 'held:' + f)), over_usd: usd(v(m, 'over:' + f)), sub_fallback: v(m, 'subfall:' + f) }));
  const allFlags = ((await env.DB.prepare('SELECT k, v FROM flags').all()).results || []);
  const flagRows = [...new Set([...allFlags.filter(x => x.v === '1' && x.k.startsWith('off:')).map(x => x.k.slice(4)),
    ...[...DEFAULT_OFF].filter(f => !allFlags.some(x => x.k === 'on:' + f && x.v === '1'))])];
  return json({
    now: now.toISOString(),
    note,
    budget: { day_cap_usd: usd(c.day), month_cap_usd: usd(c.month), grow_usd: usd(grow), base_month_usd: usd(c.month - grow) },
    fuel: await (async () => { try { const f = await fuel95(env); const c = await env.DB.prepare("SELECT v FROM flags WHERE k = 'fuel95_check'").first(); return { ...f, last_check: c ? c.v : null }; } catch { return null; } })(),
    deals: await (async () => { try { await portalTables(env); return ((await env.DB.prepare("SELECT d.id, d.title, d.terms, d.before, d.after, d.url, d.state, d.checked, d.ends, s.name AS store, (SELECT COUNT(*) FROM deal_reports r WHERE r.id = d.id) AS reports FROM store_deals d JOIN stores s ON s.id = d.sid WHERE d.ends > ? AND (d.state != 'ok' OR d.id IN (SELECT id FROM deal_reports)) ORDER BY d.t DESC LIMIT 40").bind(Date.now()).all()).results || []); } catch { return []; } })(),
    stores: await (async () => { try { await portalTables(env); return ((await env.DB.prepare("SELECT id, slug, name, host, email, cat, verified, status, kind, items, report, created, updated FROM stores ORDER BY (status = 'pending') DESC, created DESC LIMIT 60").all()).results || []).map(r => ({ ...r, report: r.report ? JSON.parse(r.report) : null })); } catch { return []; } })(),
    partners: await partnerReport(env),
    networks: await networksReport(env).catch(() => null),
    usage_7d: await usageReport(env, 7).catch(() => []),
    serper: await (async () => { let stop = null; try { const r = await env.DB.prepare("SELECT v FROM flags WHERE k = 'serper_stop'").first(); stop = r ? r.v : null; } catch {} return { key: !!env.SERPER_KEY, today: await usageN(env, today(), 'serper'), month: await usageN(env, thisMonth(), 'serper'), answered_without_ai: await usageN(env, thisMonth(), 'gs:answer'), serpapi: { key: !!env.SERPAPI_KEY, month: await usageN(env, thisMonth(), 'serpapi') }, free_answers_all: await usageN(env, thisMonth(), 'direct:live'), second: { on: await (async () => { try { const f = await env.DB.prepare("SELECT v FROM flags WHERE k = 'serper2_on'").first(); return !!(f && f.v === '1'); } catch { return false; } })(), month: await usageN(env, thisMonth(), 'serper2') }, day_cap: Number(env.SERPER_DAY) || SERPER_DAY, month_cap: Number(env.SERPER_MONTH) || SERPER_MONTH, stopped: stop }; })(),
    fx: await (async () => { await growMicro(env); return { usd_ils: FX_USD || null, owner_cap_usd: Math.round(ownerCapUsd() * 100) / 100, worst_case_ils: Math.round(ownerCapUsd() * (FX_USD || 4.5) * 1.18 * 1.03) }; })(),
    notices: await (async () => { try { await noticeTable(env); return ((await env.DB.prepare("SELECT id, kind, url, text, contact, lang, status, note, t, done_t FROM notices ORDER BY (status = 'new') DESC, t DESC LIMIT 80").all()).results || []); } catch { return []; } })(),
    legal: await legalReport(env).catch(() => null),
    feeds: await feedsReport(env),
    flags: await (async () => { try { await flagTable(env); return ((await env.DB.prepare('SELECT q, kind, store, host, url, price, t, done, outcome FROM user_reports ORDER BY t DESC LIMIT 60').all()).results || []); } catch { return []; } })(),
    demand_missing: await (async () => { try { await qTables(env); return ((await env.DB.prepare('SELECT q, n, miss FROM demand WHERE miss > 0 ORDER BY miss DESC, n DESC LIMIT 30').all()).results || []); } catch { return []; } })(),
    source_quality: await (async () => { try { await qTables(env); const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10); return ((await env.DB.prepare('SELECT host, SUM(ok) ok, SUM(blocked) blocked, SUM(noprice) noprice, SUM(odd) odd, SUM(similar) similar FROM srcq WHERE day >= ? GROUP BY host ORDER BY (SUM(blocked) + SUM(noprice) + SUM(odd)) DESC LIMIT 30').bind(since).all()).results || []); } catch { return []; } })(),
    subscribers: { spend_usd: usd(v(m, 'spendpaid')), reserve_left_usd: usd(await subReserveLeft(env)), from_reserve_usd: usd(v(m, 'subres')), short: FEATURES.reduce((a, f) => a + v(m, 'subshort:' + f), 0), count: await one("SELECT COUNT(*) FROM subs WHERE expires > ? AND state IN ('ACTIVE','IN_GRACE_PERIOD','CANCELED')", Date.now()), billing_ready: !!(env.PLAY_SA && env.PLAY_PACKAGE) },
    tier: { req_today_est: v(d, 'req~') * TIER_SAMPLE, writes_today_est: v(d, 'dbw~') * TIER_SAMPLE, req_free: FREE_REQ_DAY, writes_free: FREE_WRITES_DAY, fixed_usd: usd(v(m, 'fixed')) },
    safety: { alerts_ready: !!(env.TG_TOKEN && env.TG_CHAT), two_step: !!env.ADMIN_TOTP, backup_ready: !!env.BACKUP_KEY, last_backup: await lastBackup(env), alerts_sent: [50, 75, 90].filter(x => v(m, 'alert:' + x) > 0) },
    free_rechecks: v(m, 'recheck:live'),
    free_direct: v(m, 'direct:live'),
    money_lock: Object.assign(moneyState(env), { blocked_today: await (async () => { let n = 0; for (const k of [...Object.keys(MONEY_VARS), 'unreadable']) n += await usageN(env, today(), 'lock:' + k); return n; })() }),
    real_bill: { usd: env.ANTHROPIC_ADMIN_KEY ? usd(v(m, 'realbill')) : null, ready: !!env.ANTHROPIC_ADMIN_KEY, stopped: v(m, 'billstop') > 0 },
    per_check: (() => { const n = v(m, 'fn:live'), c = v(m, 'fc:live'); const all = n + v(m, 'hit:live') + v(m, 'recheck:live') + v(m, 'direct:live'); return { paid_checks: n, avg_paid_usd: n ? Math.round(c / n / 1e2) / 1e4 : 0, all_answers: all, avg_all_usd: all ? Math.round(c / all / 1e2) / 1e4 : 0 }; })(),
    money: (() => { const rev = v(m, 'rev:subs') + v(m, 'rev:ads') + v(m, 'rev:aff'); const spentIls = (v(m, 'spend') + v(m, 'spendpaid')) / 1e6 * SAFE_USD_ILS; return { revenue_ils: rev, spend_ils_at_4: Math.round(spentIls * 100) / 100, profit_ils: Math.round((rev - spentIls) * 100) / 100, left_this_month_usd: usd(Math.max(0, c.month - v(m, 'spend'))) }; })(),
    spend: { today_usd: dayUsd, month_usd: monthUsd, forecast_month_usd: Math.round(monthUsd / dom * dim * 100) / 100, month_pct: Math.round(monthUsd / usd(c.month) * 100) },
    revenue_ils: { subs: v(m, 'rev:subs'), ads: v(m, 'rev:ads'), aff: v(m, 'rev:aff') },
    features: feats,
    live_cache_hits: v(m, 'hit:live'),
    users: {
      today: await one('SELECT COUNT(*) FROM active WHERE day = ?', d),
      month: await one('SELECT COUNT(DISTINCT device) FROM active WHERE day >= ?', m + '-01'),
      new_month: await one('SELECT COUNT(*) FROM devices WHERE first >= ?', m + '-01'),
      all: await one('SELECT COUNT(*) FROM devices'),
      // round 20, for the pilot: phones active today that were first seen on an earlier day (returning users)
      pulse: await (async () => { try { return Object.fromEntries(((await env.DB.prepare("SELECT who, n FROM usage WHERE day = ? AND who LIKE 'pulse:%'").bind(thisMonth()).all()).results || []).map(r => [r.who.slice(6), r.n])); } catch { return {}; } })(),
      returning_today: await one("SELECT COUNT(*) FROM active a JOIN devices v ON v.device = a.device WHERE a.day = ? AND v.first < ? AND v.first NOT LIKE 'b%'", d, d),
      returning_week: await one("SELECT COUNT(DISTINCT a.device) FROM active a JOIN devices v ON v.device = a.device WHERE a.day >= ? AND v.first < a.day AND v.first NOT LIKE 'b%'", new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10)),
    },
    feedback_month: await one('SELECT COUNT(*) FROM feedback WHERE created_at >= ?', m + '-01'),
    feedback_latest: await (async () => { try { return ((await env.DB.prepare('SELECT text, stars, lang, created_at FROM feedback ORDER BY id DESC LIMIT 10').all()).results || []); } catch { return []; } })(),
    watches: await one('SELECT COUNT(*) FROM watches'),
    off: flagRows,
  }, 200, origin);
}

// ---------- Direct store search: stores that publish an open product search (no AI, free) ----------
// Only stores whose public search answers a normal request and whose robots.txt allows it. Stores that answer with a
// bot check are not used (we never get around a block). The list grows with data/stores.py, which tests candidates monthly.
const DIRECT_STORES = [
  { host: 'goodpharm.co.il', name: 'גוד פארם', kind: 'woo' },
  { host: 'newpharm.co.il', name: 'ניו פארם', kind: 'woo' },
  { host: 'tamnoon.com', name: 'תמנון', kind: 'woo' },
  { host: 'michal-negrin.com', name: 'מיכל נגרין', kind: 'woo' },
  { host: 'kolboyehuda.co.il', name: 'כלבו יהודה', kind: 'woo' },
  { host: 'mstore.co.il', name: 'M Store', kind: 'woo' },
  { host: 'mtb.co.il', name: 'MTB', kind: 'woo' },
  { host: 'hamachsan.co.il', name: 'המחסן', kind: 'woo' },
];
let DSTORES = null, DSTORES_T = 0;
async function directStores() {
  if (DSTORES && Date.now() - DSTORES_T < 6 * 3600_000) return DSTORES;
  try {
    const r = await fetch(DATA_GEO.replace(/geo\/$/, '') + 'stores.json', { cf: { cacheTtl: 3600, cacheEverything: true }, signal: AbortSignal.timeout(5000) });
    const j = r.ok ? await r.json() : null;
    if (j && Array.isArray(j.stores) && j.stores.length) {
      DSTORES = j.stores.filter(x => x && (x.kind === 'woo' || x.kind === 'shopify') && /^[a-z0-9.-]+$/.test(x.host)).map(x => ({ ...(DIRECT_STORES.find(d => d.host === x.host) || { host: x.host, name: x.host }), kind: x.kind, base: /^https:\/\/(www\.)?[a-z0-9.-]+$/.test(x.base || '') ? x.base : 'https://www.' + x.host }));
      DSTORES_T = Date.now(); return DSTORES;
    }
  } catch {}
  return DIRECT_STORES;
}
const unHtml = (t) => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&').replace(/&#0?39;|&#8217;/g, "'").replace(/&quot;/g, '"').replace(/[‎‏]/g, '').replace(/\s+/g, ' ').trim();
// Google Shopping results through Serper (serper.dev), only when the owner put the key in the SERPER_KEY secret.
// Prepaid credits only: there is no card on the account, so it can never charge. Limits on top: SERPER_DAY searches a day
// and SERPER_MONTH a month (atomic counters), one search per product per 24 hours (memory), and a full stop as soon as
// Serper refuses (credits used up or key wrong). Only Israeli stores with a shekel price, and the same match rule as the stores.
const SERPER_DAY = 70, SERPER_MONTH = 1500;
const SERPER_FOREIGN = /\b(uk|usa|us|europe|eu|germany|china)\b|ebay|desertcart|microless|stockx|wafuu|batterymall|amazon|aliexpress|walmart|fonezone|kinetic|temu|etsy|ubuy|joom|shein|farfetch|ssense|\.ae\b|\.sa\b/i;
// More than one provider of Google Shopping results, each with its own key, limits and full stop. Tried in order;
// when one has no key, is over its limit, fails or has stopped (credits used up), the next is asked. Same cache for all.
// SERPAPI: free plan of 250 searches a month (SERPAPI_KEY); kept well under it. Neither has a card on file, so neither can charge.
// Bright Data's parsed Google Shopping answer: the list's name and fields vary, so read whichever is there.
function bdRows(j) {
  if (!j || typeof j !== 'object') return [];
  const list = [j.shopping, j.shopping_results, j.products, j.product_listings, j.organic, j.inline_shopping].find(a => Array.isArray(a) && a.length) || [];
  return list.map(x => ({ t: clean(x.title || x.name || '', 160), s: clean(x.shop || x.source || x.merchant || x.seller || x.store || '', 60),
    u: String(x.link || x.url || x.product_link || ''), p: String(x.price_str || x.price || x.extracted_price || '') })).filter(x => x.t && x.p);
}
// Take n Bright Data credits from the one shared monthly counter (all its services together). false = cap reached, don't call.
async function bdTake(env, n = 1) {
  if (!env.DB || !env.BRIGHTDATA_KEY) return false;
  await ensureUsage(env.DB);
  const cap = Math.min(4500, Number(env.BRIGHTDATA_MONTH) || 4500), dcap = Number(env.BRIGHTDATA_DAY) || 150;
  for (const [k, c] of [[today(), dcap], [thisMonth(), cap]]) {
    await env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(k, 'brightdata').run();
    if (!(await env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ? AND n + ? <= ? RETURNING n').bind(n, k, 'brightdata', n, c).first())) return false;
  }
  return true;
}
const SHOP_PROVIDERS = [
  { id: 'serper', key: 'SERPER_KEY', day: SERPER_DAY, month: SERPER_MONTH,
    ask: (env, q) => fetch('https://google.serper.dev/shopping', { method: 'POST', headers: { 'X-API-KEY': env.SERPER_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ q, gl: 'il', hl: 'iw', location: 'Israel' }), signal: AbortSignal.timeout(6000) }),
    rows: (j) => ((j && j.shopping) || []).map(x => ({ t: clean(x.title, 160), s: clean(x.source, 60), u: String(x.link || ''), p: String(x.price || '') })) },
  // Bright Data: 5,000 free credits a month shared by ALL its services (SERP, Unlocker, Browser, Scrapers). Our safety cap is
  // 4,500 a month for everything together: every Bright Data call anywhere must take from the same 'brightdata' counter (bdTake).
  { id: 'brightdata', key: 'BRIGHTDATA_KEY', day: 150, month: 4500, shared: true,
    ask: (env, q) => fetch('https://api.brightdata.com/request', { method: 'POST', headers: { Authorization: 'Bearer ' + env.BRIGHTDATA_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ zone: env.BRIGHTDATA_ZONE || 'serp_api1', format: 'raw', url: 'https://www.google.com/search?tbm=shop&gl=il&hl=iw&brd_json=1&q=' + encodeURIComponent(q) }), signal: AbortSignal.timeout(12000) }),
    rows: (j) => bdRows(j) },
  { id: 'serpapi', key: 'SERPAPI_KEY', day: 8, month: 240,
    ask: (env, q) => fetch('https://serpapi.com/search.json?engine=google_shopping&gl=il&hl=iw&q=' + encodeURIComponent(q) + '&api_key=' + encodeURIComponent(env.SERPAPI_KEY), { signal: AbortSignal.timeout(8000) }),
    rows: (j) => ((j && j.shopping_results) || []).map(x => ({ t: clean(x.title, 160), s: clean(x.source, 60), u: String(x.product_link || x.link || ''), p: String(x.price || '') })) },
];
// Public check of the search providers: which ones have a key and which have stopped (never the key itself).
// ?probe=<id>[&q=…] runs ONE real search with that provider (at most 5 a day per provider), to prove the key works and see how many rows match.
async function shopStatus(env, url) {
  const out = {};
  try { await env.DB.prepare('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run(); } catch {}
  for (const P of SHOP_PROVIDERS) {
    const stopK = P.id === 'serper' ? 'serper_stop' : P.id + '_stop';
    let stop = null; try { const r = await env.DB.prepare('SELECT v FROM flags WHERE k = ?').bind(stopK).first(); stop = r ? r.v : null; } catch {}
    out[P.id] = { key: !!env[P.key], stopped: stop, month: await usageN(env, thisMonth(), P.id), month_cap: P.month, unrelated_answers_month: await usageN(env, thisMonth(), 'shop:bad:' + P.id) };
  }
  // the last AI search failure (time and the provider's short error text; never a key), to see why a check failed
  out.ai = { last_error: await memGet(env, 'ai:lasterr', 30 * 864e5).catch(() => null), fails_today: await usageN(env, today(), 'ai:fail'), fallbacks_today: await usageN(env, today(), 'ai:fallback') };
  const pid = clean(url.searchParams.get('probe'), 20), P = SHOP_PROVIDERS.find(x => x.id === pid);
  if (P && env[P.key]) {
    await ensureUsage(env.DB); await env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(today(), 'probe:' + P.id).run();
    const ok = await env.DB.prepare('UPDATE usage SET n = n + 1 WHERE day = ? AND who = ? AND n + 1 <= 5 RETURNING n').bind(today(), 'probe:' + P.id).first() && (!P.shared || await bdTake(env, 1));
    if (!ok) out.probe = { skipped: 'already probed today' };
    else {
      const pq = clean(url.searchParams.get('q'), 80) || 'Logitech MX Master 3S'; const t0 = Date.now(); let r = null; try { r = await P.ask(env, pq); } catch (e) { out.probe = { error: String(e && e.message || e).slice(0, 80) }; }
      if (r) { const j = await r.json().catch(() => null); const rows = r.ok ? P.rows(j) : []; if (!P.shared) await bump(env, thisMonth(), P.id, 1);
        // A key that works again (a new key was put in) clears an old stop, so searches go back to it at once.
        if (r.ok) { try { await env.DB.prepare('DELETE FROM flags WHERE k = ?').bind(P.id === 'serper' ? 'serper_stop' : P.id + '_stop').run(); } catch {} }
        const sm = r.ok ? rows.filter(x => /₪|ILS|ש"ח/.test(x.p) && !SERPER_FOREIGN.test(x.s) && !SERPER_FOREIGN.test(x.u)) : []; out.probe = { q: pq, israeli: sm.length, match_exact: sm.filter(x => (storeMatch(pq, '', x.t) || {}).exact).length, match_similar: sm.filter(x => { const m = storeMatch(pq, '', x.t); return m && !m.exact; }).length, provider: P.id, keys: j && typeof j === 'object' ? Object.keys(j).slice(0, 15) : typeof j, status: r.status, results: rows.length, shekel_prices: rows.filter(x => /₪|ILS/.test(x.p)).length, ms: Date.now() - t0, sample: rows.slice(0, 3).map(x => [x.s, x.p]), error: r.ok ? undefined : String((j && (j.error || j.message)) || '').slice(0, 120) }; }
    }
  }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'Cache-Control': 'no-store' } });
}
async function serperSearch(env, q, he) {
  if (!env.DB || await isOff(env, 'serper')) return [];
  if (!SHOP_PROVIDERS.some(P => env[P.key])) return [];
  const key = 'sp2:' + unHtml(q).toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);
  // A product with results is asked once a day; an empty answer (it happens) is asked again after an hour.
  let rows = await memGet(env, key, 24 * 3600_000).catch(() => null);
  if (rows && !rows.length) rows = await memGet(env, key, 3600_000).catch(() => null);
  if (!rows) {
    await ensureUsage(env.DB);
    try { await env.DB.prepare('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run(); } catch {}
    let bad = false;
    for (const P of SHOP_PROVIDERS) {
      if (!env[P.key]) continue;
      if (await isOff(env, 'src_' + P.id)) continue;   // owner's kill switch for this source (admin page)
      const stopK = P.id === 'serper' ? 'serper_stop' : P.id + '_stop', who = P.id === 'serper' ? 'serper' : P.id;
      try { if (await env.DB.prepare('SELECT v FROM flags WHERE k = ?').bind(stopK).first()) continue; } catch {}
      // Provider health: when most of a provider's answers in the last hour were unrelated (3 or more, and more bad than good),
      // it is skipped for the rest of the hour, so credits are not spent on it while it misbehaves.
      const hr = new Date().toISOString().slice(0, 13);
      if (await usageN(env, hr, 'shop:bad:' + P.id) >= 3 && await usageN(env, hr, 'shop:bad:' + P.id) > await usageN(env, hr, 'shop:ok:' + P.id)) continue;
      const take = async (k, cap) => { await env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(k, who).run(); return env.DB.prepare('UPDATE usage SET n = n + 1 WHERE day = ? AND who = ? AND n + 1 <= ? RETURNING n').bind(k, who, cap).first(); };
      const dayCap = Number(env[P.id.toUpperCase() + '_DAY']) || P.day, monCap = P.shared ? Math.min(P.month, Number(env.BRIGHTDATA_MONTH) || P.month) : (Number(env[P.id.toUpperCase() + '_MONTH']) || P.month);
      if (!(await take(today(), dayCap))) continue;
      if (!(await take(thisMonth(), monCap))) continue;
      let r; try { r = await P.ask(env, unHtml(q)); } catch { continue; }
      if (!r.ok) {
        if ([400, 401, 402, 403].includes(r.status)) { try { await env.DB.prepare('INSERT INTO flags (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(stopK, new Date().toISOString() + ' ' + r.status).run(); } catch {} }
        continue;
      }
      const j = await r.json().catch(() => null);
      rows = P.rows(j); await bump(env, thisMonth(), 'shop:' + P.id, 1);
      // Google Shopping sometimes answers with unrelated products (checked 10.12.2026: the same search gave slippers
      // for "Logitech MX Master 3S" and the right mice 30 minutes later). An answer where not one row is even a similar
      // product is not kept for the day: the next provider is asked instead, and the bad answer is counted.
      let rel = rows.some(x => storeMatch(q, he, x.t));
      // One more try with the same provider, worded differently, before moving on: the Latin model words alone
      // ("Logitech MX Master 3S"). In a test of 10.12.2026 the other wording found the right product when the first did not.
      const latin = (unHtml(q).match(/[A-Za-z0-9][A-Za-z0-9.'+\/-]*/g) || []).join(' ');
      if (rows.length >= 8 && !rel && latin.split(' ').length >= 2 && latin !== unHtml(q).trim() && (await take(today(), dayCap)) && (await take(thisMonth(), monCap))) {
        try { const r2 = await P.ask(env, latin); if (r2.ok) { const rows2 = P.rows(await r2.json().catch(() => null)); await bump(env, thisMonth(), 'shop:' + P.id, 1); await bump(env, thisMonth(), 'shop:retry:' + P.id, 1); if (rows2.some(x => storeMatch(q, he, x.t))) { rows = rows2; rel = true; } } } catch {}
      }
      if (rows.length >= 8 && !rel) { await bump(env, thisMonth(), 'shop:bad:' + P.id, 1); await bump(env, new Date().toISOString().slice(0, 13), 'shop:bad:' + P.id, 1); bad = true; rows = null; continue; }
      await bump(env, new Date().toISOString().slice(0, 13), 'shop:ok:' + P.id, 1);
      try { await memPut(env, key, rows); } catch {}
      break;
    }
    if (!rows) { if (bad) { try { await memPut(env, key, []); } catch {} } return []; }
  }
  const out = [];
  for (const x of rows) {
    if (!/₪|ILS|ש"ח/.test(x.p) || SERPER_FOREIGN.test(x.s) || SERPER_FOREIGN.test(x.u)) continue;
    const price = Number((x.p.replace(/,/g, '').match(/\d+(?:\.\d+)?/) || [])[0]);
    if (!(price > 0) || !/^https:\/\//.test(x.u)) continue;
    if (accessoryOnly(q, he, x.t) || (/(^|\s)(ראשים|ראשי החלפה|ראש החלפה|מחסנית|מחסניות|כיסוי|נרתיק|רצועה|מגן מסך)(\s|$)/.test(x.t.split(/\s+/).slice(0, 3).join(' ')) && !/(ראש|מחסנית|כיסוי|נרתיק|רצועה|מגן)/.test(q))) continue;   // a part or accessory of the product, not the product
    const mt = storeMatch(q, he, x.t); if (!mt) continue;
    let host = ''; try { host = new URL(x.u).hostname.replace(/^www\./, ''); } catch {}
    if (/(^|\.)google\./.test(host)) host = '';
    out.push({ store: x.s, store_en: '', host, url: x.u, price: Math.round(price * 100) / 100, out: false, stock: '', how: 'google-shopping',
      page_name: clean(x.t, 120), match: mt.exact ? 'exact' : 'similar', diff: mt.vd || (mt.exact ? '' : clean(x.t, 60)), ship: null, ship_how: '', days: '', imp: '', warranty: '' });
  }
  // One offer per store: the exact one first, then the cheapest.
  out.sort((a, b) => (a.match !== 'exact') - (b.match !== 'exact') || a.price - b.price);
  const seen = new Set();
  return out.filter(o => { const k = (o.host || o.store).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
}
// One rule for "is this store's product the one searched for?", used by every source (store search, Google Shopping):
// exact only when the words, numbers and model codes of the search are in the product's name and no variant differs.
// Brands and words that stores write in Hebrew while the search is in English, or the other way round ("ליוויס" = Levi's,
// "לגו" = LEGO). The English form is added to both texts before they are compared, so the same product written in two
// languages is recognized as the same product. Hebrew synonyms are brought to one word ("טיטולים" = "חיתולים").
const ALIAS = [['לגו','lego'],['ברבי','barbie'],['פליימוביל','playmobil'],['פליידו|פליי דו|פליי-דו','play-doh playdoh'],['הוט ווילס|הוט וילס','hot wheels'],['מונופול','monopoly'],['רוביקס|רוביק','rubik rubiks'],['מגנה טיילס','magna-tiles'],
  ['פמפרס','pampers'],['האגיס','huggies'],['סימילאק','similac'],['מטרנה','materna'],['פיליפס','philips'],['אוונט','avent'],['סמסונג','samsung'],['שיאומי|שאיומי|קסיאומי','xiaomi'],['לנובו','lenovo'],['אסוס','asus'],
  ['מקיטה','makita'],['דיוולט|דה וולט|דהוולט','dewalt'],['ריובי','ryobi'],['טפאל','tefal'],["נינג'ה|נינג׳ה|נינגה",'ninja'],['דייסון','dyson'],['בראון','braun'],['אומרון','omron'],['קסיו|קאסיו','casio'],['איקאה','ikea'],
  ['ניוואה|ניבאה','nivea'],['סרווה|סראווה','cerave'],["ליוויס|ליויס|ליווייס",'levis levi\'s'],["סקצ'רס|סקצ׳רס|סקצרס",'skechers'],['הוואיאנס|הוויאנס|האוויאנס','havaianas'],['קסטרול','castrol'],['מישלן','michelin'],['קולמן','coleman'],
  ['אוספרי','osprey'],['ויקטורינוקס','victorinox'],['רויאל קנין|רויאל קאנין','royal canin'],['הילס','hills hill\'s'],['קטסן','catsan'],['גרדנה','gardena'],['אינטקס','intex'],['טמפור','tempur'],['אנקר','anker'],['סוני','sony'],
  ['נינטנדו','nintendo'],['גרמין','garmin'],['קנון','canon'],['ניקון','nikon'],['דלונגי|דה לונגי','delonghi'],['נספרסו','nespresso'],['קנווד','kenwood'],['סודה סטרים|סודהסטרים','sodastream'],['אלקטרולוקס','electrolux'],
  ['וורה','wera'],['ברילה','barilla'],['טורטל ווקס','turtle wax'],['אוולט','owlet'],['מקסי קוזי|מקסי-קוזי','maxi-cosi'],['קלאסיק','classic'],['אוריגינל','original'],['בית חלומות|בית החלומות','dreamhouse'],['קרם','creme cream']];
const ALIAS_RX = ALIAS.map(([h, l]) => [new RegExp('(?:^|[^\u05d0-\u05ea])[ובהל]?(?:' + h + ')(?![\u05d0-\u05ea])'), l]);
const HE_SYN = [[/(^|[^\u05d0-\u05ea])(ה|ו)?טיטול(ים|י)?(?![\u05d0-\u05ea])/g, '$1$2חיתולים']];
function aliasText(t) { let s = String(t || ''); for (const [rx, v] of HE_SYN) s = s.replace(rx, v); const add = ALIAS_RX.filter(([rx]) => rx.test(s)).map(([, l]) => l); return add.length ? s + ' ' + add.join(' ') : s; }
function storeMatch(q, he, name) {
  q = aliasText(q); name = aliasText(name); he = he ? aliasText(he) : he;
  const lvl = samePro(q, he, name, name); if (!lvl) return null;
  const vd = variantDiff(q, he, name);
  const W = (t) => unHtml(t).toLowerCase().split(/[^0-9a-z\u0590-\u05ff.]+/).filter(w => (w.length > 1 || /^\d$/.test(w)) && !/^(של|עם|ל|the|and|for|with)$/.test(w));
  const qw = [...new Set(W(q))], nw = new Set(W(name)), cover = qw.length ? qw.filter(w => nw.has(w)).length / qw.length : 0;
  const numMiss = qw.some(w => /\d/.test(w) && !nw.has(w));
  const lm = latinMiss(q, name); if (lm.brand) return null;
  if (cover < 0.5) return null;
  const ud = unitDiff(q, name);
  return { exact: lvl === 'exact' && !vd && !ud && !numMiss && !lm.any && cover >= 0.7, vd: vd || ud };
}
// "20 מטר" is not "20 מ״מ", "1 ליטר" is not "1 ק״ג": a number with a unit in the search must come with the same kind of unit.
const UNIT_RX = /(\d+(?:[.,]\d+)?)\s*(מ["״']?מ|מילימטר|mm|ס["״']?מ|סנטימטר|cm|מטר(?:ים)?|מ'|m\b|ליטר|ל'|l\b|מ["״']?ל|ml|ק["״']?ג|קילו(?:גרם)?|kg|גר(?:ם)?|ג'|g\b|אינץ['׳]?|inch|"|יח['׳]?|יחידות|חלקים|pcs|w\b|ואט|gb|tb|mah)/gi;
function unitKind(u) { u = u.toLowerCase().replace(/["״'׳]/g, '');
  if (/^(ממ|מילימטר|mm)$/.test(u)) return 'mm'; if (/^(סמ|סנטימטר|cm)$/.test(u)) return 'cm'; if (/^(מטר|מטרים|מ|m)$/.test(u)) return 'm';
  if (/^(ליטר|ל|l)$/.test(u)) return 'l'; if (/^(מל|ml)$/.test(u)) return 'ml'; if (/^(קג|קילו|קילוגרם|kg)$/.test(u)) return 'kg'; if (/^(גר|גרם|ג|g)$/.test(u)) return 'g';
  if (/^(אינץ|inch|)$/.test(u)) return 'in'; if (/^(יח|יחידות|חלקים|pcs)$/.test(u)) return 'pc'; if (/^(w|ואט)$/.test(u)) return 'w'; return u; }
function unitDiff(q, name) {
  const pairs = (t) => [...String(t).matchAll(UNIT_RX)].map(m => [m[1].replace(',', '.'), unitKind(m[2]), m[2]]);
  const qp = pairs(q); if (!qp.length) return '';
  const np = pairs(name);
  for (const [n, k] of qp) { const same = np.filter(x => x[0] === n); if (same.length && !same.some(x => x[1] === k)) return 'יחידת מידה אחרת: ' + same[0][0] + ' ' + same[0][2]; }
  return '';
}
// A search with no model code and no number ("מגרסת נייר", "קסדת אופניים") asks for a kind of product: several models are shown, not one.
// 'type': no brand and no number (several kinds of product); 'family': a brand but no model code (several models of it); '': one product.
function genericQ(q) { const t = unHtml(q).replace(UNIT_RX, ' '); if (/\d/.test(t)) return ''; return /[a-z]{2,}/i.test(t) ? 'family' : 'type'; }
async function directSearch(env, q, he, max, only) {
  const stores = (await directStores()).filter(x => !only || x.host === only).slice(0, max || 10);
  const one = async (st) => {
    const base = st.base || 'https://www.' + st.host;
    const ask = async (qq, n) => {
      if (st.kind === 'shopify') {
        // Shopify's public storefront search: the same answer the store's own search box gets. Prices are in the store's currency (checked: ILS).
        const url = base + '/search/suggest.json?q=' + encodeURIComponent(qq) + '&resources[type]=product&resources[limit]=' + Math.min(10, n || 6);
        if (!(await robotsOk(env, url))) return null;
        const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(6000), cf: { cacheTtl: 3600, cacheEverything: true } });
        if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) return null;
        const j = await r.json(); const l = j && j.resources && j.resources.results && j.resources.results.products;
        return Array.isArray(l) ? l.map(p => ({ name: p.title, permalink: new URL(String(p.url || '').split('?')[0], base).href, prices: { price: String(Math.round(Number(p.price) * 100)), currency_minor_unit: 2, currency_code: 'ILS' }, is_in_stock: p.available !== false, is_purchasable: true })) : null;
      }
      const url = base + '/wp-json/wc/store/v1/products?per_page=' + (n || 6) + '&search=' + encodeURIComponent(qq);
      if (!(await robotsOk(env, url))) return null;
      const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(6000), cf: { cacheTtl: 3600, cacheEverything: true } });
      if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) return null;
      const l = await r.json(); return Array.isArray(l) ? l : null;
    };
    try {
      let list = await ask(q);
      // A store's own search often wants fewer words: try again with the model number and the longest words.
      if (list && !list.length) {
        const ws = unHtml(q).split(/[^0-9a-zA-Z\u0590-\u05ff.+-]+/).filter(w => w.length > 1);
        const models = ws.filter(w => /\d/.test(w) && /[a-z]/i.test(w)), words = ws.filter(w => !/\d/.test(w) && !/^(good|pharm|the|and|של|עם)$/i.test(w)).sort((a, b) => b.length - a.length);
        for (const short of [[...models, ...words].slice(0, 3).join(' '), [...models, ...words].slice(0, 2).join(' '), words[0]]) {
          if (!short || short === q) continue;
          list = await ask(short, 20);
          if (!list || list.length) break;
        }
      }
      if (!list) return [];
      return list.map(x => {
        const pr = x.prices || {}, mu = Number(pr.currency_minor_unit) || 0;
        const price = Number(pr.price) / Math.pow(10, mu);
        const name = unHtml(x.name);
        if (!(price > 0) || x.is_purchasable === false || (pr.currency_code && pr.currency_code !== 'ILS')) return null;
        const mt = storeMatch(q, he, name); if (!mt) return null; const { exact, vd } = mt;
        return { store: st.name, store_en: '', host: st.host, url: x.permalink, price: Math.round(price * 100) / 100, out: x.is_in_stock === false, stock: x.is_in_stock === false ? 'out' : 'in',
          how: 'store-api', page_name: clean(name, 120), match: exact ? 'exact' : 'similar', diff: vd || (exact ? '' : clean(name, 60)), ship: null, ship_how: '', days: '', imp: '', warranty: '' };
      }).filter(Boolean).map(o => { const Q = new Set(unHtml(q).toLowerCase().split(/[^0-9a-z\u0590-\u05ff.]+/).filter(w => w.length > 1)); o._s = String(o.page_name).toLowerCase().split(/[^0-9a-z\u0590-\u05ff.]+/).filter(w => Q.has(w)).length; return o; })
        .sort((a, b) => (a.match !== 'exact') - (b.match !== 'exact') || b._s - a._s || a.price - b.price).slice(0, 1).map(o => { delete o._s; return o; });
    } catch { return []; }
  };
  // A slow store must not hold up the answer: the first answer uses what came back in time,
  // and .rest has every store's answer, for when the live check runs anyway (its search takes longer).
  const late = () => new Promise(r => setTimeout(() => r([]), Number(env && env.DIRECT_MS) || DIRECT_MS));
  const runs = stores.map(one);
  if (!only) runs.push(serperBoth(env, q, he).catch(() => []));
  // A store found by its own search and by Google Shopping: the store's own answer stays (it was read from the store).
  const uniq = (l) => { const own = new Set(l.filter(x => x.how !== 'google-shopping').flatMap(x => [x.host, String(x.store).toLowerCase()]).filter(Boolean)); return l.filter(x => x.how !== 'google-shopping' || !(own.has(x.host) || own.has(String(x.store).toLowerCase()))); };
  const out = uniq((await Promise.all(runs.map(p => Promise.race([p, late()])))).flat());
  out.rest = Promise.all(runs).then(a => uniq(a.flat())).catch(() => out);
  return out;
}
const DIRECT_MS = 8000;
// A second Google Shopping question in the other language (the Hebrew name when the search was in English, or the
// other way round), only when the first answer has fewer than two stores with the exact product. Off until the owner
// switches it on in the admin page ('serper2'); every question still passes the daily and monthly caps above.
async function serperBoth(env, q, he) {
  const a = await serperSearch(env, q, he);
  const alt = unHtml(he || '').trim();
  if (!alt || alt.toLowerCase() === unHtml(q).trim().toLowerCase()) return a;
  const exact = new Set(a.filter(x => x.match === 'exact').map(x => (x.host || x.store || '').toLowerCase()));
  if (exact.size >= 2) return a;
  try { const f = await env.DB.prepare("SELECT v FROM flags WHERE k = 'serper2_on'").first(); if (!f || f.v !== '1') return a; } catch { return a; }
  const b = await serperSearch(env, alt, q).catch(() => []);
  await bump(env, thisMonth(), 'serper2', 1);
  const seen = new Set(a.map(x => x.url));
  return a.concat(b.filter(x => !seen.has(x.url)));
}

// ---------- Subscriptions: only a purchase that Google confirms counts ----------
// The app never says "I am premium": it sends Google's purchase token, the server asks Google, and keeps the answer.
// Needs two Cloudflare settings from the owner: PLAY_PACKAGE (the app id) and PLAY_SA (a Google service-account key, secret).
// Without them no one is a subscriber (fail closed). Product ids in Play Console: chipi_basic_m, chipi_basic_y, chipi_premium_m, chipi_premium_y.
const PRODUCTS = { chipi_basic_m: ['basic', false], chipi_basic_y: ['basic', true], chipi_premium_m: ['premium', false], chipi_premium_y: ['premium', true] };
async function subsTable(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS subs (tok TEXT PRIMARY KEY, device TEXT NOT NULL, plan TEXT NOT NULL, yearly INTEGER NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL, test INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL, moves INTEGER NOT NULL DEFAULT 0, raw TEXT)').run();
}
async function getSub(env, device) {
  if (!env.DB || !device) return null;
  try {
    await subsTable(env);
    const r = await env.DB.prepare("SELECT plan, yearly FROM subs WHERE device = ? AND expires > ? AND state IN ('ACTIVE','IN_GRACE_PERIOD','CANCELED') ORDER BY plan = 'premium' DESC LIMIT 1").bind(device, Date.now()).first();
    if (!r || !PLANS[r.plan]) return null;
    return { plan: r.plan, yearly: !!r.yearly, checks: PLANS[r.plan].checks, cap: subCapMicro(r.plan, !!r.yearly) };
  } catch { return null; }
}
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = (str) => b64u(new TextEncoder().encode(str));
let GTOK = null;
async function googleToken(env) {
  if (GTOK && GTOK.exp > Date.now() + 60_000) return GTOK.t;
  const sa = JSON.parse(env.PLAY_SA);
  const pem = String(sa.private_key).replace(/-----[^-]+-----|\s/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64uStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64uStr(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + unsigned + '.' + b64u(sig), signal: AbortSignal.timeout(10000) });
  const j = await r.json();
  if (!j.access_token) throw new Error('google token');
  GTOK = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return GTOK.t;
}
async function sha(t) { return b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))); }
// Ask Google about one purchase token and save what it says.
async function playCheck(env, token, device) {
  const at = await googleToken(env);
  const base = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + encodeURIComponent(env.PLAY_PACKAGE) + '/purchases/';
  const r = await fetch(base + 'subscriptionsv2/tokens/' + encodeURIComponent(token), { headers: { authorization: 'Bearer ' + at }, signal: AbortSignal.timeout(10000) });
  if (r.status === 404 || r.status === 410 || r.status === 400) return { ok: false, why: 'unknown purchase' };
  if (!r.ok) return { ok: false, why: 'google ' + r.status, retry: true };
  const j = await r.json();
  const li = (j.lineItems || [])[0] || {};
  const prod = PRODUCTS[li.productId];
  if (!prod) return { ok: false, why: 'unknown product' };
  const state = String(j.subscriptionState || '').replace('SUBSCRIPTION_STATE_', '');
  const expires = Date.parse(li.expiryTime || '') || 0;
  const tok = await sha(token);
  await subsTable(env);
  const was = await env.DB.prepare('SELECT device, moves FROM subs WHERE tok = ?').bind(tok).first();
  // One purchase serves one phone. Moving it to a new phone is allowed a few times (a new phone, a reinstall), not for sharing.
  let dev = device || (was && was.device), moves = was ? was.moves : 0;
  if (was && device && was.device !== device) { if (was.moves >= 3) return { ok: false, why: 'too many phones' }; moves++; }
  await env.DB.prepare('INSERT INTO subs (tok, device, plan, yearly, expires, state, test, checked, moves, raw) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(tok) DO UPDATE SET device = excluded.device, plan = excluded.plan, yearly = excluded.yearly, expires = excluded.expires, state = excluded.state, test = excluded.test, checked = excluded.checked, moves = excluded.moves, raw = excluded.raw')
    .bind(tok, dev, prod[0], prod[1] ? 1 : 0, expires, state, j.testPurchase ? 1 : 0, Date.now(), moves, token).run();
  // Google refunds a purchase that is not acknowledged within 3 days.
  if (j.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING' && ['ACTIVE', 'IN_GRACE_PERIOD'].includes(state)) {
    try { await fetch(base + 'subscriptions/' + encodeURIComponent(li.productId) + '/tokens/' + encodeURIComponent(token) + ':acknowledge', { method: 'POST', headers: { authorization: 'Bearer ' + at, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10000) }); } catch {}
  }
  return { ok: ['ACTIVE', 'IN_GRACE_PERIOD', 'CANCELED'].includes(state) && expires > Date.now(), plan: prod[0], yearly: prod[1], expires, state, test: !!j.testPurchase };
}
async function chipiSub(env, request, origin) {
  let b = {};
  try { b = await request.json(); } catch {}
  const device = cleanDev(b.device);
  if (!env.DB) return json({ error: 'no database' }, 500, origin);
  if (b.action === 'status') { const s = await getSub(env, device); const carry = s ? Math.min(10, await usageN(env, prevMonth(), 'carry:' + device)) : 0; return json({ plan: s ? s.plan : 'free', checks: s ? s.checks + carry : LIVE_PER_MONTH, carried: carry }, 200, origin); }
  if (!env.PLAY_SA || !env.PLAY_PACKAGE) return json({ error: 'billing not set up' }, 503, origin);
  const token = String(b.token || '');
  if (!device || token.length < 20 || token.length > 2000) return json({ error: 'bad request' }, 400, origin);
  await ensureUsage(env.DB);
  const ipKey = 'subtry:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
  const tries = ((await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(today(), ipKey).first()) || { n: 0 }).n;
  if (tries >= 20) return json({ error: 'limit' }, 429, origin);
  await bump(env, today(), ipKey, 1);
  try { const r = await playCheck(env, token, device); return json(r.ok ? { plan: r.plan, yearly: r.yearly, expires: r.expires } : { error: r.why }, r.ok ? 200 : 402, origin); }
  catch (e) { return json({ error: 'check failed' }, 502, origin); }
}
// Every few hours: ask Google again about subscriptions, so a refund, a cancellation or a payment failure takes effect.
async function recheckSubs(env) {
  if (!env.DB || !env.PLAY_SA || !env.PLAY_PACKAGE) return;
  await subsTable(env);
  const rows = (await env.DB.prepare('SELECT tok, raw FROM subs WHERE checked < ? AND expires > ? LIMIT 20').bind(Date.now() - 12 * 3600_000, Date.now() - 30 * 86400_000).all()).results || [];
  for (const r of rows) {
    try { if (r.raw) await playCheck(env, r.raw, null); else await env.DB.prepare('UPDATE subs SET checked = ? WHERE tok = ?').bind(Date.now(), r.tok).run(); }
    catch { await env.DB.prepare('UPDATE subs SET checked = ? WHERE tok = ?').bind(Date.now() - 11 * 3600_000, r.tok).run(); }
  }
}

// ---------- Spending alerts: a message at 50%, 75% and 90% of the month's budget ----------
// Sent by Telegram (free): the owner makes a bot with @BotFather and puts TG_TOKEN and TG_CHAT in Cloudflare (secret).
async function notifyOwner(env, text) {
  if (!env.TG_TOKEN || !env.TG_CHAT) return false;
  const r = await fetch('https://api.telegram.org/bot' + env.TG_TOKEN + '/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: env.TG_CHAT, text }), signal: AbortSignal.timeout(8000) });
  return r.ok;
}

const FREE_REQ_DAY = 100000, FREE_WRITES_DAY = 100000, TIER_SAMPLE = 20;
let WRITES_SEEN = 0;
function sampleReq(env) { if (env.DB && Math.random() < 1 / TIER_SAMPLE) bump(env, today(), 'req~', 1).catch(() => {}); }
async function freeTierWatch(env) {
  if (!env.DB) return;
  const d = today(), req = (await usageN(env, d, 'req~')) * TIER_SAMPLE, wr = (await usageN(env, d, 'dbw~')) * TIER_SAMPLE;
  // reserve: at 75% of the day's free requests the app goes into economy mode for the rest of the day (UTC)
  if (req >= FREE_REQ_DAY * 0.75) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run(); await env.DB.prepare("INSERT INTO flags (k, v) VALUES ('eco', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(d).run(); FLAGS = null; }
  for (const [k, v, cap, name] of [['req', req, FREE_REQ_DAY, 'בקשות לשרת'], ['dbw', wr, FREE_WRITES_DAY, 'כתיבות למסד הנתונים']]) {
    if (v < cap * 0.7) continue;
    const fresh = await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO NOTHING RETURNING n').bind(d, 'tieralert:' + k).first();
    if (fresh) await notifyOwner(env, `צ׳יפי: היום כבר כ־${Math.round(v / 1000)} אלף ${name}, ${Math.round(v / cap * 100)}% מהמכסה החינמית היומית של Cloudflare. אם עוברים אותה, חלק מהבקשות ייכשלו עד חצות UTC. שום דבר לא יחויב בלי אישורך.`).catch(() => {});
  }
}

// ---------- Store portal: stores join for free, prove they own the site, and send their catalog ----------
// Nothing a store sends is shown before the owner approves it on the admin page. A store can never pay for a better place:
// results stay sorted by price only. Protections: the site must be a public https address (no IPs, no local names),
// ownership is proven with a code on the store's own site, every product link must be on that site, a sample of prices
// is compared with the store's real pages, sizes and counts are limited, and joining is limited per internet address.
const PORTAL_JOIN_DAY = 50, PORTAL_MAX_ITEMS = 5000, PORTAL_MAX_BYTES = 5_000_000, PORTAL_JOIN_PER_IP = 5, PORTAL_UPLOADS_PER_DAY = 6;
let PT_READY = null;
async function portalTables(env) {
  if (PT_READY === env.DB) return; PT_READY = env.DB;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS stores (id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT NOT NULL, host TEXT NOT NULL, site TEXT NOT NULL, email TEXT NOT NULL, cat TEXT, country TEXT, token TEXT NOT NULL, keyhash TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT \'pending\', kind TEXT, feed TEXT, report TEXT, items INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS store_deals (id TEXT PRIMARY KEY, sid TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, terms TEXT NOT NULL, before REAL, after REAL, code TEXT, club TEXT, hours TEXT, city TEXT, addr TEXT, online INTEGER NOT NULL DEFAULT 0, url TEXT, starts INTEGER NOT NULL, ends INTEGER NOT NULL, t INTEGER NOT NULL, state TEXT NOT NULL DEFAULT \'ok\', checked TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS deal_codes (code TEXT PRIMARY KEY, id TEXT NOT NULL, sid TEXT NOT NULL, device TEXT NOT NULL, net TEXT, t INTEGER NOT NULL, used INTEGER, UNIQUE (id, device))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS deal_reports (id TEXT NOT NULL, device TEXT NOT NULL, net TEXT, why TEXT, t INTEGER NOT NULL, PRIMARY KEY (id, device))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS store_items (sid TEXT NOT NULL, sku TEXT NOT NULL, name TEXT NOT NULL, nm TEXT NOT NULL, price REAL NOT NULL, url TEXT NOT NULL, stock TEXT, ship REAL, deal TEXT, t INTEGER NOT NULL, PRIMARY KEY (sid, sku))'),
  ]);
  for (const c of ["state TEXT NOT NULL DEFAULT 'ok'", 'checked TEXT', 'unique_codes INTEGER NOT NULL DEFAULT 0']) { try { await env.DB.prepare('ALTER TABLE store_deals ADD COLUMN ' + c).run(); } catch {} }
  try { await env.DB.prepare('ALTER TABLE stores ADD COLUMN fresh INTEGER').run(); } catch {}   // last successful read of the catalogue
  // Search index: one row per product word list, so a search reads only matching rows instead of every product.
  try {
    // Round 17: the index row has the same rowid as its product, so changing or removing one product touches one index row.
    // (The first index, store_fts, found rows by store and code with a full scan: 5,000 changed products read ~25 million
    // rows, five times the free daily D1 reads. It is no longer written or read; it is only an index, rebuilt from products.)
    await env.DB.prepare("CREATE VIRTUAL TABLE IF NOT EXISTS store_fts2 USING fts5(nm, sid UNINDEXED, sku UNINDEXED, tokenize = 'unicode61')").run();
    const a = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM store_fts2) f, (SELECT COUNT(*) FROM store_items) i').first();
    if (a && a.i > 0 && a.f === 0) await env.DB.prepare('INSERT INTO store_fts2 (rowid, nm, sid, sku) SELECT rowid, nm, sid, sku FROM store_items').run();
    FTS_OK = true;
  } catch { FTS_OK = false; }
}
let FTS_OK = false;
const ftsDel = (env, sid, sku) => env.DB.prepare('DELETE FROM store_fts2 WHERE rowid = (SELECT rowid FROM store_items WHERE sid = ? AND sku = ?)').bind(sid, sku);   // before the product row is deleted
const ftsAdd = (env, sid, sku, nm) => env.DB.prepare('INSERT INTO store_fts2 (rowid, nm, sid, sku) SELECT rowid, ?, sid, sku FROM store_items WHERE sid = ? AND sku = ?').bind(nm, sid, sku);   // after the product row is written
// Remove a whole catalogue (store paused, feed switched off, store deleted): products and their index rows.
async function dropItems(env, sid) {
  if (FTS_OK) try { await env.DB.prepare('DELETE FROM store_fts2 WHERE rowid IN (SELECT rowid FROM store_items WHERE sid = ?)').bind(sid).run(); } catch {}
  await env.DB.prepare('DELETE FROM store_items WHERE sid = ?').bind(sid).run();
}
const rnd = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
// A public https web site only: no IP addresses, no local or internal names, a normal domain.
function publicSite(u) {
  let x; try { x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u); } catch { return null; }
  const h = x.hostname.toLowerCase().replace(/\.$/, '');
  if (x.protocol !== 'https:' || x.port || x.username || x.password) return null;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) || /^\d+(\.\d+){3}$/.test(h) || /(^|\.)(localhost|local|internal|lan|home|corp|intranet|test|example|invalid)$/.test(h)) return null;
  if (h.length > 100) return null;
  return { origin: 'https://' + h, host: h.replace(/^www\./, '') };
}
const sameSite = (url, host) => { try { const u = new URL(url); const h = u.hostname.toLowerCase().replace(/^www\./, ''); return u.protocol === 'https:' && (h === host || h.endsWith('.' + host)); } catch { return false; } };
async function limitedText(url, maxBytes, ms) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(ms || 8000) });
  if (!r.ok) throw new Error('http ' + r.status);
  // A redirect to an internal or other address is refused too.
  if (!publicSite(r.url || url)) throw new Error('redirect');
  const reader = r.body.getReader(); const parts = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > maxBytes) { try { reader.cancel(); } catch {} throw new Error('too big'); } parts.push(value); }
  const all = new Uint8Array(size); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return { text: new TextDecoder().decode(all), type: r.headers.get('content-type') || '', url: r.url || url };
}
const normName = (t) => String(t || '').toLowerCase().replace(/[םןץףך]/g, c => FINALS[c]).replace(/["״'׳]/g, '').replace(/[^0-9a-z֐-׿Ѐ-ӿ؀-ۿ]+/g, ' ').trim();
// One product row from any source, checked and cleaned. Returns [row] or [null, reason].
function portalRow(r, host) {
  // Round 17 (attack test): a name starting like a spreadsheet formula (=, +, -, @) loses those signs, so a catalog exported to
  // Excel later cannot run a formula; a price written with a minus sign is refused (it was read as a positive number before).
  const name = clean(String(r.name || r.title || '').replace(/^[\s=+@\-]+/, ''), 160), price = /^\s*-/.test(String(r.price ?? '')) || /^\s*-/.test(String(r.sale_price ?? '')) ? NaN : toNum(r.price || r.sale_price);
  let url = String(r.url || r.link || '').trim().replace(/&amp;/g, '&');
  // an affiliate feed's link wraps the shop's page (ulp=...): keep the shop's own page; the partner link is added on the way out
  try { const u = new URL(url), ulp = u.searchParams.get('ulp'); if (ulp && !sameSite(url, host) && sameSite(ulp, host)) url = ulp; } catch {}
  if (!name) return [null, 'no name'];
  if (!(price > 0 && price < 500000)) return [null, 'bad price'];
  if (!sameSite(url, host)) return [null, 'link not on your site'];
  const sku = clean(r.sku || r.id || r.barcode || r.gtin || url, 80);
  const stock = /out|אזל|לא במלאי|false|0/i.test(String(r.stock ?? r.availability ?? '')) ? 'out' : 'in';
  const ship = r.ship === '' || r.ship == null ? null : toNum(r.ship) >= 0 ? toNum(r.ship) : null;
  const sale = toNum(r.sale_price), reg = toNum(r.regular_price || r.price);
  const deal = clean(r.deal, 60) || (sale && reg && sale < reg ? 'מבצע' : '');
  return [{ sku, name, nm: normName(name + ' ' + (r.brand || '') + ' ' + (r.model || '') + ' ' + (r.barcode || r.gtin || '')), price: sale && sale < price ? sale : price, url, stock, ship, deal }];
}
// Google Merchant style XML (<item> with title, price, link) or a simple <product> list. Parsed by hand, no entities expanded.
function parseXmlFeed(x) {
  const rows = [], get = (blk, tags) => { for (const t of tags) { const m = blk.match(new RegExp('<' + t + '(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*</' + t + '>', 'i')); if (m) return unent(m[1]); } return ''; };
  for (const m of x.matchAll(/<(item|entry|product|offer)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
    const b = m[2];
    rows.push({ name: get(b, ['g:title', 'title', 'name']), price: get(b, ['g:price', 'price']), sale_price: get(b, ['g:sale_price', 'sale_price']), url: get(b, ['g:link', 'link', 'url']), sku: get(b, ['g:id', 'id', 'sku']), gtin: get(b, ['g:gtin', 'gtin', 'barcode']), brand: get(b, ['g:brand', 'brand', 'vendor']), model: get(b, ['g:mpn', 'mpn', 'model']), availability: get(b, ['g:availability', 'availability', 'stock']), ship: get(b, ['shipping_price', 'g:shipping_price']) });
    if (rows.length > PORTAL_MAX_ITEMS) break;
  }
  return rows;
}
function parseCsv(t) {
  const lines = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"' && cell === '') q = true; else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); lines.push(row); row = []; cell = ''; if (lines.length > PORTAL_MAX_ITEMS + 1) break; } else if (c !== '\r') cell += c; }
  if (cell || row.length) { row.push(cell); lines.push(row); }
  if (lines.length < 2) return [];
  const head = lines[0].map(h => h.trim().toLowerCase());
  const col = (...names) => head.findIndex(h => names.some(n => h === n || h.includes(n)));
  const ix = { name: col('name', 'title', 'שם', 'מוצר'), price: col('price', 'מחיר'), url: col('url', 'link', 'קישור'), sku: col('sku', 'id', 'מקט', 'מק"ט'), barcode: col('barcode', 'gtin', 'ean', 'ברקוד'), stock: col('stock', 'availability', 'מלאי'), ship: col('ship', 'משלוח'), deal: col('deal', 'sale', 'מבצע') };
  return lines.slice(1).map(l => Object.fromEntries(Object.entries(ix).map(([k, i]) => [k, i >= 0 ? (l[i] || '').trim() : ''])));
}
// The store's own platform, after it proved it owns the site: WooCommerce's public product list, or Shopify's.
async function platformRows(kind, origin) {
  const rows = [];
  if (kind === 'woo') {
    for (let page = 1; page <= 50 && rows.length < PORTAL_MAX_ITEMS; page++) {
      const r = await limitedText(origin + '/wp-json/wc/store/v1/products?per_page=100&page=' + page, 3_000_000, 10000).catch(() => null);
      let l = null; try { l = r && JSON.parse(r.text); } catch {}
      if (!Array.isArray(l) || !l.length) break;
      for (const x of l) { const pr = x.prices || {}, mu = Number(pr.currency_minor_unit) || 0; rows.push({ name: unHtml(x.name), price: Number(pr.price) / Math.pow(10, mu), regular_price: Number(pr.regular_price) / Math.pow(10, mu), sale_price: pr.sale_price && pr.sale_price !== pr.price ? '' : '', url: x.permalink, sku: x.sku || x.id, stock: x.is_in_stock === false ? 'out' : 'in' }); }
    }
  } else if (kind === 'shopify') {
    for (let page = 1; page <= 20 && rows.length < PORTAL_MAX_ITEMS; page++) {
      const r = await limitedText(origin + '/products.json?limit=250&page=' + page, 4_000_000, 10000).catch(() => null);
      let j = null; try { j = r && JSON.parse(r.text); } catch {}
      const l = j && Array.isArray(j.products) ? j.products : [];
      if (!l.length) break;
      for (const p of l) { const v = (p.variants || [])[0] || {}; rows.push({ name: p.title, price: v.price, regular_price: v.compare_at_price || v.price, url: origin + '/products/' + p.handle, sku: v.sku || v.id || p.id, barcode: v.barcode, brand: p.vendor, stock: v.available === false ? 'out' : 'in' }); }
    }
  }
  return rows;
}
// A sample of prices compared with the store's own pages (when the page lets us read it).
async function priceSample(items, env) {
  // more pages checked for a bigger catalogue: 5 up to 1,000 products, then one more per 1,000, at most 12 (free, but each is a request)
  const pick = [...items].sort(() => Math.random() - 0.5).slice(0, Math.min(12, 5 + Math.floor(items.length / 1000)));
  let read = 0, same = 0;
  await Promise.all(pick.map(async it => {
    try { const r = await limitedText(it.url, 1_500_000, 8000); const p = readPagePrice(r.text); const pr = (p.structured[0] || p.visible[0] || 0); if (pr > 0) { read++; if (Math.abs(pr - it.price) <= Math.max(1, it.price * 0.02)) same++; } } catch {}
  }));
  return { checked: pick.length, read, same };
}
async function storeAuth(env, b) {
  const id = clean(b.id, 20), key = String(b.key || '');
  if (!id || key.length < 20) return null;
  const s = await env.DB.prepare('SELECT * FROM stores WHERE id = ?').bind(id).first();
  if (!s || !sameText(s.keyhash, await sha(key))) return null;
  return s;
}
async function saveItems(env, s, rows, kind, feed, part) {
  // part (round 17): one slice of a big catalogue (see 'upload' with part). Only this slice's products are read and written;
  // products missing from the whole catalogue are removed when the last slice arrives (portalFinish).
  const items = [], why = {};
  const seen = new Set(part && part.prev ? part.prev : []);
  for (const r of rows.slice(0, PORTAL_MAX_ITEMS)) { const [it, reason] = portalRow(r, s.host); if (!it) { why[reason] = (why[reason] || 0) + 1; continue; } if (seen.has(it.sku)) { why['duplicate'] = (why['duplicate'] || 0) + 1; continue; } seen.add(it.sku); items.push(it); }
  const sample = items.length && (!part || part.n === 0) ? await priceSample(items, env) : { checked: 0, read: 0, same: 0 };
  const t = Date.now();
  // Only what changed is written: new and changed products, and products that left the catalogue. An unchanged product
  // costs no write; the store's "fresh" time says when its whole catalogue was last read successfully.
  let oldRows = [];
  if (part) { const skus = items.map(x => x.sku); for (let k = 0; k < skus.length; k += 90) { const sl = skus.slice(k, k + 90); oldRows = oldRows.concat(((await env.DB.prepare('SELECT sku, name, nm, price, url, stock, ship, deal FROM store_items WHERE sid = ? AND sku IN (' + sl.map(() => '?').join(',') + ')').bind(s.id, ...sl).all()).results) || []); } }
  else oldRows = ((await env.DB.prepare('SELECT sku, name, nm, price, url, stock, ship, deal FROM store_items WHERE sid = ?').bind(s.id).all()).results || []);
  const old = new Map(oldRows.map(r => [r.sku, r]));
  const same = (a, b) => a && a.name === b.name && a.nm === b.nm && +a.price === +b.price && a.url === b.url && (a.stock || '') === (b.stock || '') && (a.ship ?? null) === (b.ship ?? null) && (a.deal || '') === (b.deal || '');
  const ops = []; let added = 0, changed = 0, removed = 0;
  for (const it of items) {
    const was = old.get(it.sku); old.delete(it.sku);
    if (same(was, it)) continue;
    if (was) changed++; else added++;
    ops.push(env.DB.prepare('INSERT INTO store_items (sid, sku, name, nm, price, url, stock, ship, deal, t) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(sid, sku) DO UPDATE SET name = excluded.name, nm = excluded.nm, price = excluded.price, url = excluded.url, stock = excluded.stock, ship = excluded.ship, deal = excluded.deal, t = excluded.t')
      .bind(s.id, it.sku, it.name, it.nm, it.price, it.url, it.stock, it.ship, it.deal, t));
    if (FTS_OK && (!was || was.nm !== it.nm)) { if (was) ops.push(ftsDel(env, s.id, it.sku)); ops.push(ftsAdd(env, s.id, it.sku, it.nm)); }
  }
  if (!part) for (const sku of old.keys()) { removed++; if (FTS_OK) ops.push(ftsDel(env, s.id, sku)); ops.push(env.DB.prepare('DELETE FROM store_items WHERE sid = ? AND sku = ?').bind(s.id, sku)); }
  for (let i = 0; i < ops.length; i += 50) await env.DB.batch(ops.slice(i, i + 50));
  const report = { ok: items.length, added, changed, removed, dropped: why, sample, at: t, warn: sample.read >= 3 && sample.same < sample.read * 0.6 ? 'prices on the site differ from the catalog' : '' };
  if (part) return Object.assign(report, { skus: items.map(x => x.sku) });
  await env.DB.prepare('UPDATE stores SET kind = ?, feed = ?, report = ?, items = ?, updated = ?, fresh = ? WHERE id = ?').bind(kind, feed || null, JSON.stringify(report), items.length, t, t, s.id).run();
  await autoApprove(env, s, sample, items.length, report);
  return report;
}
// Round 16: automatic approval, so stores can join with no work for the owner. OFF unless the owner sets flag 'portal_auto' = '1'.
// Only a store that proved it owns its site, whose prices were read on its own pages (at least 3) and matched (80% or more),
// that is not an affiliate advertiser held for the owner, and that was not paused or blocked by the owner. The owner is told,
// and can pause it on the admin page. Ranking stays by price only; approval never changes a store's place.
const RISKY_GOODS = /מרשם|רק עם מרשם|prescription|קנאביס|cannabis|\bCBD\b|THC|הימור|קזינו|casino|betting|אקדח|רובה|תחמושת|ammunition|firearm|pistol|סכין קפיצית|אלה טלסקופית|גז מדמיע|pepper spray|טייזר|taser|ויאגרה|viagra|סטרואיד|steroid/i;
async function autoApprove(env, s, sample, count, report) {
  try {
    const auto = await env.DB.prepare("SELECT v FROM flags WHERE k = 'portal_auto'").first().catch(() => null);
    let adm = null; try { const h = String(s.host || '').replace(/^www\./, ''); adm = await env.DB.prepare("SELECT id FROM adm_programs WHERE REPLACE(host, 'www.', '') = ? OR ? LIKE '%.' || REPLACE(host, 'www.', '') LIMIT 1").bind(h, h).first(); } catch {}
    // Round 17, stricter: at least 3 products, at least 5 of its pages read when it has 5 or more products, and no product of a
    // kind that needs the owner's eyes (tobacco, prescription medicine, weapons, gambling, cannabis): those always wait.
    let risky = false; try { const nm = ((await env.DB.prepare('SELECT name FROM store_items WHERE sid = ? LIMIT 5000').bind(s.id).all()).results || []).map(r => r.name).join(' | '); risky = isTobacco(nm) || RISKY_GOODS.test(nm); } catch {}
    if (risky) report.auto_wait = 'goods that need the owner to look';
    if (auto && auto.v === '1' && s.verified && s.status === 'pending' && !adm && !risky && count >= 3 && sample.read >= (count >= 5 ? 5 : 3) && sample.same >= sample.read * 0.8) {
      await env.DB.prepare("UPDATE stores SET status = 'live' WHERE id = ? AND status = 'pending' AND verified = 1").bind(s.id).run();
      report.auto = 'live';
      try { await notifyOwner(env, 'צ׳יפי: חנות אושרה אוטומטית (' + clean(s.host, 60) + '), ' + count + ' מוצרים, ' + sample.same + '/' + sample.read + ' מחירים תואמים לאתר. אפשר להשהות בעמוד הניהול.'); } catch {}
    }
  } catch {}
}
// Round 17: a big catalogue in slices of up to PORTAL_PART rows (one request stays within the free plan's CPU time).
// The slices of one upload share a batch code and arrive in order (n = 0, 1, …, of - 1). The list of product codes seen so
// far is kept per batch; after the last slice, products not in any slice are removed and the store's report is written.
const PORTAL_PART = 150;
async function uploadPart(env, s, rows, kind, p) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS upload_parts (sid TEXT NOT NULL, batch TEXT NOT NULL, n INTEGER NOT NULL, skus TEXT NOT NULL, rep TEXT, t INTEGER NOT NULL, PRIMARY KEY (sid, batch, n))').run();
  const batch = String(p.batch || ''), n = Math.floor(+p.n), of = Math.floor(+p.of);
  if (!/^[a-z0-9]{8,40}$/.test(batch) || !(n >= 0 && of >= 1 && n < of && of <= Math.ceil(PORTAL_MAX_ITEMS / PORTAL_PART))) return { error: 'part', why: 'batch, n, of' };
  if (rows.length > PORTAL_PART) return { error: 'part', why: 'at most ' + PORTAL_PART + ' rows in one part' };
  const prev = ((await env.DB.prepare('SELECT n, skus, rep, t FROM upload_parts WHERE sid = ? AND batch = ? ORDER BY n').bind(s.id, batch).all()).results) || [];
  if (prev.length !== n) return { error: 'part', why: 'parts must arrive in order', next: prev.length };
  if (n > 0 && Date.now() - prev[0].t > 2 * 3600e3) return { error: 'part', why: 'this upload is too old, start again' };
  const prevSkus = prev.flatMap(r => JSON.parse(r.skus));
  const rep = await saveItems(env, s, rows, kind, '', { n, prev: prevSkus });
  await env.DB.prepare('INSERT INTO upload_parts (sid, batch, n, skus, rep, t) VALUES (?, ?, ?, ?, ?, ?)').bind(s.id, batch, n, JSON.stringify(rep.skus), JSON.stringify({ added: rep.added, changed: rep.changed, ok: rep.ok, dropped: rep.dropped, sample: rep.sample }), Date.now()).run();
  if (n < of - 1) return { ok: true, part: n, of, report: { ok: rep.ok, added: rep.added, changed: rep.changed, dropped: rep.dropped } };
  // last part: remove what the whole catalogue no longer has, and write the store's report
  const all = new Set(prevSkus.concat(rep.skus));
  const have = ((await env.DB.prepare('SELECT sku FROM store_items WHERE sid = ?').bind(s.id).all()).results || []).map(r => r.sku);
  const ops = []; let removed = 0;
  for (const sku of have) if (!all.has(sku)) { removed++; if (FTS_OK) ops.push(ftsDel(env, s.id, sku)); ops.push(env.DB.prepare('DELETE FROM store_items WHERE sid = ? AND sku = ?').bind(s.id, sku)); }
  for (let i = 0; i < ops.length; i += 50) await env.DB.batch(ops.slice(i, i + 50));
  const reps = prev.map(r => JSON.parse(r.rep || '{}')).concat([rep]), t = Date.now();
  const dropped = {}; reps.forEach(r => Object.entries(r.dropped || {}).forEach(([k, v]) => { dropped[k] = (dropped[k] || 0) + v; }));
  const sample = reps[0].sample || { checked: 0, read: 0, same: 0 };
  const report = { ok: all.size, added: reps.reduce((a, r) => a + (r.added || 0), 0), changed: reps.reduce((a, r) => a + (r.changed || 0), 0), removed, dropped, sample, at: t, parts: of, warn: sample.read >= 3 && sample.same < sample.read * 0.6 ? 'prices on the site differ from the catalog' : '' };
  await env.DB.prepare('UPDATE stores SET kind = ?, feed = ?, report = ?, items = ?, updated = ?, fresh = ? WHERE id = ?').bind(kind, null, JSON.stringify(report), all.size, t, t, s.id).run();
  await env.DB.prepare('DELETE FROM upload_parts WHERE sid = ? AND (batch = ? OR t < ?)').bind(s.id, batch, t - 86400e3).run();   // working notes of this upload only
  await autoApprove(env, s, sample, all.size, report);
  return { ok: true, part: n, of, report };
}
async function cappedText(request, max) {
  if (!request.body) return '';
  const rd = request.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { try { await rd.cancel(); } catch {} return null; } parts.push(value); }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return new TextDecoder().decode(all);
}
async function chipiStore(env, request, origin) {
  if (!env.DB) return json({ error: 'db' }, 503, origin);
  const len = Number(request.headers.get('content-length') || 0);
  if (len > PORTAL_MAX_BYTES) return json({ error: 'too big' }, 413, origin);
  // Round 17 (attack test): a body sent without a length (chunked) is read only up to the limit, never whole into memory
  let b = {}; try { const t = await cappedText(request, PORTAL_MAX_BYTES); if (t === null) return json({ error: 'too big' }, 413, origin); b = JSON.parse(t); } catch { return json({ error: 'bad request' }, 400, origin); }
  await portalTables(env); await ensureUsage(env.DB);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown', d = today();
  // New business sign-ups stay closed until the owner opens them (staged launch); existing accounts keep working.
  if (b.action === 'join' && await isOff(env, 'portal')) return json({ error: 'off', why: 'business sign-up is not open yet' }, 503, origin);
  if (b.action === 'join') {
    if ((await usageN(env, d, 'sj:' + ip)) >= PORTAL_JOIN_PER_IP) return json({ error: 'too many', why: 'limit per day' }, 429, origin);
    // Round 16 (bot test): bots that change their address every time could add thousands of stores; at most this many new sign-ups a day for everyone
    if (!(await netShare(env, 'join', ip, 10))) return json({ error: 'too many', why: 'limit per network' }, 429, origin);
    if ((await usageN(env, d, 'sj~all')) >= PORTAL_JOIN_DAY) return json({ error: 'too many', why: 'sign-ups are full for today, please try tomorrow' }, 429, origin);
    await bump(env, d, 'sj~all', 1);
    const site = publicSite(String(b.site || '')), name = clean(b.name, 60), email = clean(b.email, 100);
    if (!site) return json({ error: 'site', why: 'a public https web address is needed' }, 400, origin);
    if (!name || !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return json({ error: 'details' }, 400, origin);
    const was = await env.DB.prepare("SELECT id FROM stores WHERE host = ? AND status IN ('pending','live')").bind(site.host).first();
    if (was) return json({ error: 'exists', why: 'this site already asked to join; use its management key' }, 409, origin);
    await bump(env, d, 'sj:' + ip, 1);
    const id = rnd(10), key = rnd(28), token = 'chipi-verify-' + rnd(16);
    let slug = site.host.replace(/\.(co\.il|org\.il|com|net|co|il|shop|store)$/, '').replace(/[^a-z0-9]+/g, '-').slice(0, 40) || id;
    if (await env.DB.prepare('SELECT 1 FROM stores WHERE slug = ?').bind(slug).first()) slug = slug + '-' + rnd(4);
    await env.DB.prepare('INSERT INTO stores (id, slug, name, host, site, email, cat, country, token, keyhash, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, slug, name, site.host, site.origin, email, clean(b.cat, 30), clean(b.country, 2) || 'IL', token, await sha(key), Date.now()).run();
    return json({ ok: true, id, key, token, file: site.origin + '/chipi-verify.txt', meta: '<meta name="chipi-verify" content="' + token + '">' }, 200, origin);
  }
  const s = await storeAuth(env, b);
  if (!s) { await bump(env, d, 'sbad:' + ip, 1); return json({ error: 'not allowed' }, 401, origin); }
  if (b.action === 'verify') {
    let ok = false;
    try { const r = await limitedText(s.site + '/chipi-verify.txt', 4096, 6000); ok = r.text.includes(s.token); } catch {}
    if (!ok) { try { const r = await limitedText(s.site + '/', 600_000, 8000); ok = new RegExp('<meta[^>]+name=["\']chipi-verify["\'][^>]+content=["\']' + s.token + '["\']', 'i').test(r.text) || new RegExp('content=["\']' + s.token + '["\'][^>]+name=["\']chipi-verify', 'i').test(r.text); } catch {} }
    if (ok) await env.DB.prepare('UPDATE stores SET verified = 1 WHERE id = ?').bind(s.id).run();
    return json({ ok, verified: ok }, 200, origin);
  }
  // The business can delete its account and everything it published, by itself (privacy law; Google Play account deletion rules).
  if (b.action === 'delete_me') {
    if (b.confirm !== 'DELETE') return json({ error: 'confirm', why: 'send confirm: DELETE' }, 400, origin);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM deal_codes WHERE sid = ?').bind(s.id),
      env.DB.prepare('DELETE FROM deal_reports WHERE id IN (SELECT id FROM store_deals WHERE sid = ?)').bind(s.id),
      env.DB.prepare('DELETE FROM store_deals WHERE sid = ?').bind(s.id),
      ...(FTS_OK ? [env.DB.prepare('DELETE FROM store_fts2 WHERE rowid IN (SELECT rowid FROM store_items WHERE sid = ?)').bind(s.id)] : []),
      env.DB.prepare('DELETE FROM store_items WHERE sid = ?').bind(s.id),
      env.DB.prepare('DELETE FROM stores WHERE id = ?').bind(s.id),
    ]);
    try { await caches.default.delete(new Request('https://chipi.cache/deals-now')); } catch {}
    return json({ ok: true, deleted: true }, 200, origin);
  }
  if (b.action === 'status') {
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const clicks = ((await env.DB.prepare("SELECT SUM(n) c FROM usage WHERE who = ? AND day >= ?").bind('go:' + s.id, since).first()) || {}).c || 0;
    // Round 20: how many times the store's page in Chipi was opened in 30 days (a plain count: no visitor, address or device)
    const views = ((await env.DB.prepare("SELECT SUM(n) c FROM usage WHERE who = ? AND day >= ?").bind('sv:' + s.id, since).first()) || {}).c || 0;
    return json({ name: s.name, site: s.site, slug: s.slug, verified: !!s.verified, status: s.status, kind: s.kind, items: s.items, report: s.report ? JSON.parse(s.report) : null, clicks30: clicks, views30: views, token: s.token }, 200, origin);
  }
  // ---- Deals near me: a business publishes its own time-limited deal (deal, food, surplus food, quiet hours, club, coupon).
  // Shown only for a verified, approved business, only between its start and end, with its terms; it ends by itself.
  if (b.action === 'deal_add') {
    if (!s.verified || s.status !== 'live') return json({ error: 'not live', why: 'deals show only after the site is verified and approved' }, 403, origin);
    const now = Date.now(), kind = String(b.kind || ''), title = clean(b.title, 80), terms = clean(b.terms, 300);
    if (!/^(deal|food|surplus|quiet|club|coupon)$/.test(kind) || !title || terms.length < 8) return json({ error: 'details', why: 'kind, title and terms are needed' }, 400, origin);
    const starts = Math.max(now - 60_000, Date.parse(b.starts || '') || now), ends = Date.parse(b.ends || '');
    if (!(ends > starts) || ends - now > 60 * 86400_000) return json({ error: 'dates', why: 'an end date is needed, at most 60 days ahead' }, 400, origin);
    const before = Number(b.before) > 0 ? Math.round(Number(b.before) * 100) / 100 : null, after = Number(b.after) > 0 ? Math.round(Number(b.after) * 100) / 100 : null;
    if (before && after && after >= before) return json({ error: 'prices', why: 'the deal price must be lower than the regular price' }, 400, origin);
    const url = b.url ? String(b.url).slice(0, 300) : '';
    if (url && !sameSite(url, s.host)) return json({ error: 'url', why: 'the link must be on your own site' }, 400, origin);
    const online = b.online ? 1 : 0, city = clean(b.city, 40), addr = clean(b.addr, 80);
    if (!online && !city) return json({ error: 'where', why: 'a city (or "online") is needed' }, 400, origin);
    const active = await env.DB.prepare('SELECT COUNT(*) n FROM store_deals WHERE sid = ? AND ends > ?').bind(s.id, now).first();
    if (active && active.n >= 20) return json({ error: 'too many', why: 'at most 20 active deals' }, 429, origin);
    // Reliability: a big discount waits for a person to look at it; a deal price on the business's own page is checked there;
    // the "regular price" the business typed is never shown as checked (it is labeled "regular price according to the business").
    const id = rnd(10);
    let state = 'ok', checked = null;
    if (before && after && after < before * 0.4) state = 'review';
    if (url && after) checked = await dealPageCheck(env, url, after);
    if (checked === 'differs') state = 'review';
    const recent = await env.DB.prepare("SELECT COUNT(*) n FROM store_deals WHERE sid = ? AND state = 'hidden' AND t > ?").bind(s.id, now - 90 * 86400_000).first();
    if (recent && recent.n >= 2) state = 'review';
    await env.DB.prepare('INSERT INTO store_deals (id, sid, kind, title, terms, before, after, code, club, hours, city, addr, online, url, starts, ends, t, state, checked, unique_codes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, s.id, kind, title, terms, before, after, b.unique ? null : (clean(b.code, 30) || null), clean(b.club, 40) || null, clean(b.hours, 40) || null, city || null, addr || null, online, url || null, starts, ends, now, state, checked, b.unique ? 1 : 0).run();
    return json({ ok: true, id, state, checked, why: state === 'review' ? 'the deal will be shown after a short check by Chipi' : undefined }, 200, origin);
  }
  if (b.action === 'deal_list') {
    const L = ((await env.DB.prepare('SELECT * FROM store_deals WHERE sid = ? AND ends > ? ORDER BY ends').bind(s.id, Date.now() - 7 * 86400_000).all()).results || []);
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    for (const x of L) { x.clicks30 = ((await env.DB.prepare('SELECT SUM(n) c FROM usage WHERE who = ? AND day >= ?').bind('dg:' + x.id, since).first()) || {}).c || 0; const k = await env.DB.prepare('SELECT COUNT(*) n, COUNT(used) u FROM deal_codes WHERE id = ?').bind(x.id).first(); x.codes = k ? k.n : 0; x.redeemed = k ? k.u : 0; }
    return json({ deals: L }, 200, origin);
  }
  // The business types the customer's personal code at the counter. A code works once, only for this business's own running deal.
  if (b.action === 'redeem') {
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if ((await usageN(env, today(), 'rdm:' + s.id)) >= 300) return json({ error: 'too many' }, 429, origin);
    await bump(env, today(), 'rdm:' + s.id, 1);
    const c = code ? await env.DB.prepare('SELECT c.code, c.used, c.id, d.title, d.ends FROM deal_codes c JOIN store_deals d ON d.id = c.id WHERE c.code = ? AND c.sid = ?').bind(code, s.id).first() : null;
    if (!c) return json({ ok: false, result: 'unknown' }, 200, origin);
    if (c.used) return json({ ok: false, result: 'used', at: Math.floor(c.used / 1000), title: c.title }, 200, origin);
    if (c.ends < Date.now() - 3600_000) return json({ ok: false, result: 'expired', title: c.title }, 200, origin);
    const stamp = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    await env.DB.prepare('UPDATE deal_codes SET used = ? WHERE code = ? AND used IS NULL').bind(stamp, code).run();
    const after = await env.DB.prepare('SELECT used FROM deal_codes WHERE code = ?').bind(code).first();
    if (!after || after.used !== stamp) return json({ ok: false, result: 'used' }, 200, origin);
    return json({ ok: true, result: 'redeemed', title: c.title }, 200, origin);
  }
  // The business says a deal that shoppers reported is valid: shown again, reports cleared; twice in 30 days at most.
  if (b.action === 'deal_confirm') {
    const did = clean(b.deal, 20);
    if ((await usageN(env, thisMonth(), 'dcf:' + s.id)) >= 2) return json({ error: 'admin', why: 'confirmed twice this month; the admin will check' }, 429, origin);
    const r = await env.DB.prepare("UPDATE store_deals SET state = 'ok', checked = 'confirmed' WHERE id = ? AND sid = ? AND state = 'hidden' RETURNING id").bind(did, s.id).first();
    if (!r) return json({ error: 'not hidden' }, 400, origin);
    await bump(env, thisMonth(), 'dcf:' + s.id, 1);
    await env.DB.prepare('DELETE FROM deal_reports WHERE id = ?').bind(did).run();
    try { await caches.default.delete(new Request('https://chipi.cache/deals-now')); } catch {}
    return json({ ok: true }, 200, origin);
  }
  if (b.action === 'deal_end') {
    await env.DB.prepare('UPDATE store_deals SET ends = ? WHERE id = ? AND sid = ?').bind(Date.now(), clean(b.deal, 20), s.id).run();
    return json({ ok: true }, 200, origin);
  }
  if (b.action === 'upload' || b.action === 'connect') {
    if (!s.verified) return json({ error: 'verify first' }, 403, origin);
    const isPart = b.action === 'upload' && b.part && typeof b.part === 'object';
    // a catalogue sent in parts counts as one upload (its first part); every part still needs the store's key
    if (!isPart || +b.part.n === 0) {
      if ((await usageN(env, d, 'sup:' + s.id)) >= PORTAL_UPLOADS_PER_DAY) return json({ error: 'too many', why: 'uploads per day' }, 429, origin);
      await bump(env, d, 'sup:' + s.id, 1);
    } else if ((await usageN(env, d, 'spart:' + s.id)) >= 40 * PORTAL_UPLOADS_PER_DAY) return json({ error: 'too many', why: 'parts per day' }, 429, origin);
    if (isPart) { await bump(env, d, 'spart:' + s.id, 1); const rows = Array.isArray(b.rows) ? b.rows.map(r => (r && typeof r === 'object') ? r : {}) : []; const r = await uploadPart(env, s, rows, b.kind === 'manual' ? 'manual' : 'file', b.part); return json(r, r.error ? 400 : 200, origin); }
    let rows = [], kind = '', feed = '';
    try {
      if (b.action === 'upload' && Array.isArray(b.rows)) { rows = b.rows.slice(0, PORTAL_MAX_ITEMS).map(r => (r && typeof r === 'object') ? r : {}); kind = b.kind === 'manual' ? 'manual' : 'file'; }
      else if (b.action === 'upload' && typeof b.csv === 'string') { rows = parseCsv(b.csv); kind = 'file'; }
      else if (b.action === 'upload' && typeof b.xml === 'string') { rows = parseXmlFeed(b.xml); kind = 'file'; }
      else if (b.action === 'connect' && b.via === 'feed') {
        const f = String(b.feed || ''); if (!publicSite(f) || !/^https:\/\//i.test(f)) return json({ error: 'feed', why: 'a public https address' }, 400, origin);
        const r = await limitedText(f, PORTAL_MAX_BYTES, 15000);
        rows = /<(item|product|entry|offer)[\s>]/i.test(r.text) ? parseXmlFeed(r.text) : parseCsv(r.text); kind = 'feed'; feed = f;
      } else if (b.action === 'connect' && (b.via === 'woo' || b.via === 'shopify')) { rows = await platformRows(b.via, s.site); kind = b.via; }
      else return json({ error: 'what' }, 400, origin);
    } catch (e) { return json({ error: 'read', why: String(e && e.message || e).slice(0, 60) }, 400, origin); }
    const report = await saveItems(env, s, rows, kind, feed);
    return json({ ok: true, report }, 200, origin);
  }
  return json({ error: 'what' }, 400, origin);
}
// Round 17: every live store's prices are checked again on its own site every 3 days (one store per run, 5 random products,
// free). If the site no longer matches the catalogue (fewer than 60% of the read pages), the store is paused at once, its
// products leave the results, and the owner gets a message. A store approved by hand is checked the same way.
// Round 18: the owner is told (once a day, Telegram) when no backup was taken in the last 36 hours, so a backup that stopped
// working is noticed within a day and a half. The admin page shows the time of the last backup too.
async function lastBackup(env) { try { const r = await env.DB.prepare("SELECT MAX(t) t FROM audit WHERE action = 'backup'").first(); return (r && r.t) || 0; } catch { return 0; } }
async function backupWatch(env, force) {
  if (!force && new Date().getUTCHours() !== 8) return;
  const last = await lastBackup(env);
  if (Date.now() - last < 36 * 3600e3) return { ok: true, last };
  const d = today(); await ensureUsage(env.DB); if ((await usageN(env, d, 'bkalert')) > 0) return { already: true };
  await bump(env, d, 'bkalert', 1);
  await notifyOwner(env, env.BACKUP_KEY ? 'צ׳יפי: לא נלקח גיבוי ב־36 השעות האחרונות. בדוק ב־GitHub › Actions › Daily backup מה נכשל.' : 'צ׳יפי: הגיבוי היומי לא פועל – BACKUP_KEY לא מוגדר ב־Cloudflare. ההוראות בדוח סבב 18.');
  return { alerted: true, last };
}
async function portalRecheck(env) {
  if (await isOff(env, 'portal')) return;
  try { await env.DB.prepare('ALTER TABLE stores ADD COLUMN rechk INTEGER').run(); } catch {}
  const s = await env.DB.prepare("SELECT * FROM stores WHERE status = 'live' AND (rechk IS NULL OR rechk < ?) ORDER BY rechk LIMIT 1").bind(Date.now() - 3 * 86400e3).first();
  if (!s) return;
  const items = ((await env.DB.prepare('SELECT sku, name, price, url FROM store_items WHERE sid = ? ORDER BY RANDOM() LIMIT 5').bind(s.id).all()).results) || [];
  const smp = items.length ? await priceSample(items, env) : { checked: 0, read: 0, same: 0 };
  await env.DB.prepare('UPDATE stores SET rechk = ? WHERE id = ?').bind(Date.now(), s.id).run();
  if (smp.read >= 3 && smp.same < smp.read * 0.6) {
    await env.DB.prepare("UPDATE stores SET status = 'paused' WHERE id = ? AND status = 'live'").bind(s.id).run();
    try { const r = JSON.parse(s.report || '{}'); r.recheck = Object.assign({ at: Date.now(), paused: true }, smp); await env.DB.prepare('UPDATE stores SET report = ? WHERE id = ?').bind(JSON.stringify(r), s.id).run(); } catch {}
    try { await notifyOwner(env, 'צ׳יפי: חנות הושהתה אוטומטית (' + clean(s.host, 60) + '): בבדיקה חוזרת רק ' + smp.same + ' מתוך ' + smp.read + ' מחירים באתר תאמו לקטלוג. המוצרים שלה לא מוצגים עד שתאשר שוב.'); } catch {}
    return { paused: s.id, smp };
  }
  return { ok: s.id, smp };
}
// Daily: approved stores with a feed or a platform connection are read again, one store per run, when a day has passed.
async function portalSync(env) {
  if (await isOff(env, 'src_stores') || await isOff(env, 'portal')) return;
  await portalTables(env);
  // a feed of more than PORTAL_PART products is read by the daily pipeline (feedApi) when FEED_KEY is set: one request cannot hold it
  const s = await env.DB.prepare("SELECT * FROM stores WHERE status = 'live' AND kind IN ('feed','woo','shopify') AND (updated IS NULL OR updated < ?) AND NOT (? AND kind = 'feed' AND COALESCE(items, 0) > ?) ORDER BY updated LIMIT 1").bind(Date.now() - 864e5, env.FEED_KEY ? 1 : 0, PORTAL_PART).first();
  if (!s) return;
  let rows = [];
  try { if (s.kind === 'feed') { const r = await limitedText(s.feed, PORTAL_MAX_BYTES, 15000); rows = /<(item|product|entry|offer)[\s>]/i.test(r.text) ? parseXmlFeed(r.text) : parseCsv(r.text); } else rows = await platformRows(s.kind, s.site); } catch { rows = []; }
  if (rows.length) await saveItems(env, s, rows, s.kind, s.feed);
  else await env.DB.prepare('UPDATE stores SET updated = ? WHERE id = ?').bind(Date.now(), s.id).run();
}
// ---------- Round 18: big catalogues (up to 100,000 products) through a free daily pipeline ----------
// A worker request on the free plan has about 10 ms of CPU, so a big feed cannot be read in one request. A GitHub Actions job
// (tools/feeds.py, free) downloads and parses each live store's feed, and sends it here 100 products at a time; it asks for the
// codes the store has and removes the ones the feed no longer has. The database's free plan allows 100,000 written rows a day:
// the catalogues may use at most FEED_WRITES_DAY of them (a product and its search entry are 2), so a first import of 100,000
// products takes a few days, and a later day writes only what changed. Nothing here costs money.
const FEED_MAX = 100000, FEED_PART = 100, FEED_WRITES_DAY = 40000;
async function feedApi(env, b) {
  await portalTables(env); await ensureUsage(env.DB);
  const d = today();
  if (b.action === 'feeds') {
    const r = await env.DB.prepare("SELECT id, host, feed, items FROM stores WHERE status = 'live' AND kind = 'feed' AND feed IS NOT NULL ORDER BY updated LIMIT 20").all();
    return { stores: r.results || [], writes_left: Math.max(0, FEED_WRITES_DAY - await usageN(env, d, 'feedw')) };
  }
  const s = await env.DB.prepare("SELECT * FROM stores WHERE id = ? AND status = 'live'").bind(String(b.id || '')).first();
  if (!s) return { error: 'store' };
  if (b.action === 'feedskus') {
    const r = await env.DB.prepare('SELECT sku FROM store_items WHERE sid = ? AND sku > ? ORDER BY sku LIMIT 5000').bind(s.id, String(b.after || '')).all();
    return { skus: (r.results || []).map(x => x.sku) };
  }
  if ((await usageN(env, d, 'feedw')) >= FEED_WRITES_DAY) return { error: 'budget', why: 'the day\'s share of database writes is used; continue tomorrow' };
  if (b.action === 'feedpart') {
    const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, FEED_PART).map(r => (r && typeof r === 'object') ? r : {});
    // the store's count from its last finished run, not COUNT(*): counting 100,000 rows on every part would read 100 million rows a day
    const have = +s.items || 0;
    if (have >= FEED_MAX + FEED_PART) return { error: 'full', why: 'at most ' + FEED_MAX + ' products' };   // a full store can still update its products
    const rep = await saveItems(env, s, rows, 'feed', s.feed, { n: b.first ? 0 : 1, prev: [] });
    await bump(env, d, 'feedw', 2 * (rep.added + rep.changed));
    return { ok: rep.ok, added: rep.added, changed: rep.changed, dropped: rep.dropped, skus: rep.skus, sample: b.first ? rep.sample : undefined };   // skus: exactly as stored, so the pipeline removes only what the feed no longer has
  }
  if (b.action === 'feeddel') {
    const skus = (Array.isArray(b.skus) ? b.skus : []).slice(0, 500).map(x => String(x).slice(0, 64));
    const ops = []; for (const sku of skus) { if (FTS_OK) ops.push(ftsDel(env, s.id, sku)); ops.push(env.DB.prepare('DELETE FROM store_items WHERE sid = ? AND sku = ?').bind(s.id, sku)); }
    for (let i = 0; i < ops.length; i += 50) await env.DB.batch(ops.slice(i, i + 50));
    await bump(env, d, 'feedw', 2 * skus.length);
    return { removed: skus.length };
  }
  if (b.action === 'feeddone') {
    const n = (await env.DB.prepare('SELECT COUNT(*) n FROM store_items WHERE sid = ?').bind(s.id).first()).n, t = Date.now();
    const rep = Object.assign({}, b.report && typeof b.report === 'object' ? { added: +b.report.added || 0, changed: +b.report.changed || 0, removed: +b.report.removed || 0, sample: b.report.sample || null } : {}, { ok: n, at: t, via: 'pipeline' });
    await env.DB.prepare('UPDATE stores SET report = ?, items = ?, updated = ?, fresh = ? WHERE id = ?').bind(JSON.stringify(rep), n, t, t, s.id).run();
    return { ok: true, items: n };
  }
  return { error: 'action' };
}
// In a price check: products from approved stores' catalogs, same model and same kind of product only.
async function portalSearch(env, q, he) {
  try {
    await portalTables(env);
    const words = [...new Set(normName(q).split(' ').filter(w => w.length >= 3 || /\d/.test(w)))].slice(0, 3);
    if (!words.length) return [];
    // kill switches: all store catalogues, or only the ones that come from affiliate feeds (id 'adm-…')
    if (await isOff(env, 'src_stores')) return [];
    const noFeeds = await isOff(env, 'src_feeds');
    // a catalogue not read successfully for 4 days is not shown as a current price
    const live = "s.status = 'live' AND " + (noFeeds ? "s.id NOT LIKE 'adm-%' AND " : '') + 'COALESCE(s.fresh, s.updated, 0) > ?', since = Date.now() - 4 * 864e5;
    let r = { results: [] };
    if (FTS_OK) {
      // the index finds products that have all the words (as whole words or word beginnings); only those rows are read
      const m = words.map(w => '"' + w.replace(/"/g, '') + '"*').join(' AND ');
      try { r = await env.DB.prepare('SELECT i.*, s.name sname, s.host FROM store_fts2 f JOIN store_items i ON i.rowid = f.rowid JOIN stores s ON s.id = i.sid WHERE store_fts2 MATCH ? AND ' + live + ' LIMIT 30').bind(m, since).all(); } catch { r = { results: [] }; }
    }
    // small catalogues: also the old substring search (finds a word inside a longer word), only while it stays cheap
    if (!(r.results || []).length) {
      const n = await env.DB.prepare('SELECT COUNT(*) n FROM store_items').first().catch(() => ({ n: 0 }));
      if (!FTS_OK || (n && n.n <= 20000)) r = await env.DB.prepare('SELECT i.*, s.name sname, s.host FROM store_items i JOIN stores s ON s.id = i.sid WHERE ' + live + ' AND ' + words.map(() => 'i.nm LIKE ?').join(' AND ') + ' LIMIT 30').bind(since, ...words.map(w => '%' + w + '%')).all();
    }
    const best = new Map();
    for (const it of (r.results || [])) {
      const lvl = samePro(q, he, it.name, it.name); if (!lvl) continue;
      const vd = variantDiff(q, he, it.name), match = lvl === 'exact' && !vd ? 'exact' : 'similar';
      const was = best.get(it.host); if (was && (was.match === 'exact' || match !== 'exact') && was.price <= it.price) continue;
      best.set(it.host, { store: it.sname, store_en: '', host: it.host, url: it.url, sid: it.sid, price: it.price, out: it.stock === 'out', stock: it.stock || '', how: 'store-feed', page_name: clean(it.name, 120), match, diff: vd || (match === 'exact' ? '' : clean(it.name, 60)), ship: it.ship, ship_how: it.ship != null ? 'store' : '', days: '', imp: '', warranty: '', feed_at: new Date(it.t).toISOString(), deal: it.deal || '' });
    }
    return [...best.values()];
  } catch { return []; }
}
// A click from Chipi to an approved store's product: counted per store per day (no person, no phone), then sent on.

// Public: the deals running now, from approved businesses only. One cached answer for everyone (5 minutes), so it costs almost nothing.
// Official maximum price of 95 petrol, self-service (Ministry of Energy, from 1.12.2026). The admin can update it (flag 'fuel95' = "price|date").
const FUEL95 = { price: 7.61, from: '2026-12-01', src: 'משרד האנרגיה והתשתיות' };
async function fuel95(env) { try { const r = await env.DB.prepare("SELECT v FROM flags WHERE k = 'fuel95'").first(); if (r && r.v) { const [p, d] = String(r.v).split('|'); if (Number(p) > 3 && Number(p) < 15) return { price: Number(p), from: d || '', src: FUEL95.src }; } } catch {} return FUEL95; }
// Official Bank of Israel representative rates, all currencies, for the trip helper. Free public API; kept for 6 hours.
async function fxAll(env, origin) {
  const ck = new Request('https://chipi.cache/fx-all');
  try { const c = await caches.default.match(ck); if (c) { const r = new Response(c.body, c); r.headers.set('Access-Control-Allow-Origin', origin || '*'); return r; } } catch {}
  let body = null;
  try {
    const r = await fetch('https://boi.org.il/PublicApi/GetExchangeRates', { signal: AbortSignal.timeout(6000) });
    const j = await r.json(); const rates = {}; let upd = '';
    for (const x of (j && j.exchangeRates) || []) { const v = Number(x.currentExchangeRate) / (Number(x.unit) || 1); if (x.key && v > 0) { rates[x.key] = Math.round(v * 1e6) / 1e6; upd = upd || x.lastUpdate || ''; } }
    if (Object.keys(rates).length > 5) { body = { rates, date: String(upd).slice(0, 10), src: 'בנק ישראל' }; try { await env.DB.prepare('INSERT INTO memory (k, v, t) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, t = excluded.t').bind('fx:all', JSON.stringify(body), Date.now()).run(); } catch {} }
  } catch {}
  if (!body) { try { const f = await env.DB.prepare("SELECT v FROM memory WHERE k = 'fx:all'").first(); if (f) body = Object.assign(JSON.parse(f.v), { stale: 1 }); } catch {} }
  if (!body) return json({ error: 'fx' }, 503, origin);
  try { await caches.default.put(ck, new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'Cache-Control': 'max-age=21600' } })); } catch {}
  return json(body, 200, origin);
}
async function dealsNow(env, origin) {
  const ck = new Request('https://chipi.cache/deals-now');
  try { const c = await caches.default.match(ck); if (c) { const r = new Response(c.body, c); r.headers.set('Access-Control-Allow-Origin', origin || '*'); return r; } } catch {}
  await portalTables(env);
  const now = Date.now();
  const L = ((await env.DB.prepare("SELECT d.id, d.kind, d.title, d.terms, d.before, d.after, d.checked, d.unique_codes, d.code, d.club, d.hours, d.city, d.addr, d.online, d.url, d.starts, d.ends, s.name AS store, s.slug, s.id AS sid FROM store_deals d JOIN stores s ON s.id = d.sid WHERE s.status = 'live' AND s.verified = 1 AND d.state = 'ok' AND d.starts <= ? AND d.ends > ? ORDER BY d.ends LIMIT 500").bind(now, now).all()).results || []);
  const fuel = await fuel95(env);
  const res = json({ deals: L, fuel, at: new Date(now).toISOString() }, 200, origin);
  try { const c = new Response(JSON.stringify({ deals: L, fuel, at: new Date(now).toISOString() }), { headers: { 'content-type': 'application/json', 'Cache-Control': 'max-age=300' } }); await caches.default.put(ck, c); } catch {}
  return res;
}

// Does the business's own page show the deal price? 'page' = yes, 'differs' = the page shows prices but not this one, null = could not read.
async function dealPageCheck(env, url, price) {
  try {
    if (!(await robotsOk(env, url))) return null;
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'user-agent': UA, 'accept': 'text/html', 'accept-language': 'he-IL,he;q=0.9' } });
    if (!r.ok) return null;
    const t = (await r.text()).slice(0, 600_000).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');
    const nums = (t.match(/\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g) || []).map(x => Number(x.replace(/,/g, '')));
    if (nums.some(n => Math.abs(n - price) < 0.01)) return 'page';
    return /₪|ש"ח|ש״ח|NIS|ILS/.test(t) ? 'differs' : null;
  } catch { return null; }
}
// A user says the deal was not honored / is misleading. 2 phones on 2 networks hide it until the business or Chipi checks.
// A shopper reports a deal (not honoured, wrong price, expired). Hard to abuse by a competitor:
// - only phones that have used Chipi for at least 2 days count (a new random phone ID counts for nothing);
// - 3 such phones on 3 different networks, within 14 days, are needed;
// - one network can report at most 3 deals a day, one phone 20;
// - the deal is then put aside for checking (not deleted). The business sees it in its portal and can confirm the deal
//   is valid, which shows it again; it can do that twice in 30 days, after that only the admin decides.
const FLAG_NEED = 3, FLAG_AGE_DAYS = 2;
async function dealFlag(env, request, origin) {
  let b; try { b = await request.json(); } catch { return json({ error: 'bad' }, 400, origin); }
  const id = clean(b.d, 20), device = clean(b.device, 64), why = clean(b.why, 20);
  if (!id || !device || !/^(not_honored|price|expired|other)$/.test(why)) return json({ error: 'bad' }, 400, origin);
  await portalTables(env);
  const ip = request.headers.get('cf-connecting-ip') || '', net = ip.includes(':') ? ip.split(':').slice(0, 3).join(':') : ip.split('.').slice(0, 3).join('.');
  await ensureUsage(env.DB);
  if ((await usageN(env, today(), 'dfl:' + device)) >= 20 || (await usageN(env, today(), 'dfn:' + net)) >= 3) return json({ error: 'too many' }, 429, origin);
  await bump(env, today(), 'dfl:' + device, 1); await bump(env, today(), 'dfn:' + net, 1);
  let first = null; try { first = await env.DB.prepare('SELECT first FROM devices WHERE device = ?').bind(await devCode(env, device)).first(); } catch {}
  if (!first) await seen(env, device, ip);   // first contact starts the 2-day clock
  const aged = first && (Date.now() - Date.parse(first.first + 'T00:00:00Z')) >= FLAG_AGE_DAYS * 86400_000;
  await env.DB.prepare('INSERT OR IGNORE INTO deal_reports (id, device, net, why, t) VALUES (?, ?, ?, ?, ?)').bind(id, device, aged ? net : 'new:' + net, why, Date.now()).run();
  const n = await env.DB.prepare("SELECT COUNT(DISTINCT device) d, COUNT(DISTINCT net) nn FROM deal_reports WHERE id = ? AND t > ? AND net NOT LIKE 'new:%'").bind(id, Date.now() - 14 * 86400_000).first();
  let hidden = false;
  if (n && n.d >= FLAG_NEED && n.nn >= FLAG_NEED) { await env.DB.prepare("UPDATE store_deals SET state = 'hidden' WHERE id = ? AND state = 'ok'").bind(id).run(); hidden = true; try { await caches.default.delete(new Request('https://chipi.cache/deals-now')); } catch {} }
  return json({ ok: true, hidden }, 200, origin);
}

// A shopper asks for a personal code for a deal: one per phone per deal; at most 5 per network per deal per day.
// The code is random (8 letters/digits, ~10^12 options), so guessing a real one is not practical, and it works once.
async function dealCode(env, request, origin) {
  let b; try { b = await request.json(); } catch { return json({ error: 'bad' }, 400, origin); }
  const id = clean(b.d, 20), device = clean(b.device, 64);
  if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(device)) return json({ error: 'bad' }, 400, origin);
  await portalTables(env);
  const d = await env.DB.prepare("SELECT d.id, d.sid, d.ends FROM store_deals d JOIN stores s ON s.id = d.sid WHERE d.id = ? AND d.unique_codes = 1 AND d.state = 'ok' AND d.starts <= ? AND d.ends > ? AND s.status = 'live'").bind(id, Date.now(), Date.now()).first();
  if (!d) return json({ error: 'not found' }, 404, origin);
  const have = await env.DB.prepare('SELECT code, used FROM deal_codes WHERE id = ? AND device = ?').bind(id, device).first();
  if (have) return json({ code: have.code, used: !!have.used }, 200, origin);
  const ip = request.headers.get('cf-connecting-ip') || '', net = ip.includes(':') ? ip.split(':').slice(0, 3).join(':') : ip.split('.').slice(0, 3).join('.');
  await ensureUsage(env.DB);
  const nk = 'dc:' + id + ':' + net;
  if ((await usageN(env, today(), nk)) >= 5) return json({ error: 'too many' }, 429, origin);
  await bump(env, today(), nk, 1);
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 4; i++) {
    const code = [...crypto.getRandomValues(new Uint8Array(8))].map(x => A[x % 31]).join('');
    try { await env.DB.prepare('INSERT INTO deal_codes (code, id, sid, device, net, t) VALUES (?, ?, ?, ?, ?, ?)').bind(code, id, d.sid, device, net, Date.now()).run(); return json({ code, used: false }, 200, origin); } catch {}
  }
  return json({ error: 'busy' }, 503, origin);
}
async function dealGo(env, url, request) {
  const id = clean(url.searchParams.get('d'), 20);
  await portalTables(env);
  const x = id ? await env.DB.prepare("SELECT d.url, s.site, s.host FROM store_deals d JOIN stores s ON s.id = d.sid WHERE d.id = ? AND s.status = 'live' AND d.ends > ?").bind(id, Date.now()).first() : null;
  if (!x) return new Response('Not found', { status: 404 });
  const to = x.url && sameSite(x.url, x.host) ? x.url : x.site;
  // A click counts once per network per day, so reloading or a script on one connection can't inflate it.
  await ensureUsage(env.DB);
  const ip = (request && request.headers.get('cf-connecting-ip')) || '', net = ip.includes(':') ? ip.split(':').slice(0, 3).join(':') : ip.split('.').slice(0, 3).join('.');
  const nk = 'dgn:' + id + ':' + net;
  if ((await usageN(env, today(), nk)) === 0) await bump(env, today(), 'dg:' + id, 1);
  await bump(env, today(), nk, 1);
  return new Response(null, { status: 302, headers: { Location: to, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } });
}
// ===== Affiliate partners: one place for every program (direct or through a network).
// Each partner: the store hosts it covers, a link template with {url}, a status. Only 'active' partners are used.
// One partner per host (no double registration): adding a second active partner for the same host is refused.
// The app asks /partners for the active hosts; a link to such a host goes through /out, which counts the click
// (no personal data: a counter per partner per day and month) and sends the user on with the partner link.
// The order of results never depends on this. Income per partner is entered by the owner from the network's report.

// ===== Admitad: the catalogue of programs, read with the API (keys only in Cloudflare secrets, never returned) =====
// Paged: one page of 100 programs per step, so each run stays small. Every 15-minute tick takes one step until the
// catalogue is read, then it starts again after 24 hours. Nothing here joins a program or accepts terms.
const ADM_API = 'https://api.admitad.com';
// Programmes the owner approved joining (10.12.2026: free, open to Israel or worldwide, useful to shoppers, no gambling,
// no cashback rivals). Joining is a request; the advertiser decides. Each is asked once; the answer is kept.
const ADM_APPLY = [6115, 17044, 15855, 13623, 15467, 14622, 18239, 33090, 19992, 23733, 38725, 44814, 40836, 142825, 29056, 20065, 18989, 20870, 15387, 130741, 21539];
async function admTable(env) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS adm_programs (id INTEGER PRIMARY KEY, name TEXT, site TEXT, host TEXT, regions TEXT, il INTEGER, cats TEXT, pay TEXT, max_pct REAL, max_fix REAL, cur TEXT, cookie INTEGER, ecpc REAL, cr REAL, deeplink INTEGER, conn TEXT, golink TEXT, feeds INTEGER, traffic TEXT, t INTEGER NOT NULL)').run(); }
async function admToken(env) {
  if (!env.ADMITAD_CLIENT_ID || !env.ADMITAD_CLIENT_SECRET) return { err: 'no_keys' };
  const c = await memGet(env, 'adm:tok2', 5 * 24 * 3600_000).catch(() => null);
  if (c && c.a) return { tok: c.a, scope: c.s };
  const r = await fetch(ADM_API + '/token/', { method: 'POST', headers: { Authorization: 'Basic ' + btoa(env.ADMITAD_CLIENT_ID + ':' + env.ADMITAD_CLIENT_SECRET), 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials&client_id=' + encodeURIComponent(env.ADMITAD_CLIENT_ID) + '&scope=' + encodeURIComponent('advcampaigns advcampaigns_for_website websites manage_advcampaigns'), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || !j.access_token) return { err: 'token ' + r.status + ' ' + String((j && (j.error_description || j.error)) || '').slice(0, 80) };
  await memPut(env, 'adm:tok2', { a: j.access_token, s: j.scope || '' });
  return { tok: j.access_token, scope: j.scope || '' };
}
const admGet = (tok, path) => fetch(ADM_API + path, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(15000) });
function admRow(x) {
  const regions = (x.regions || []).map(r => String(r.region || r).toUpperCase());
  const ac = (x.action_countries || []).map(r => String(r.code || r.region || r).toUpperCase());
  let maxPct = 0, maxFix = 0; const pay = [];
  for (const a of (x.actions_detail || x.actions || [])) { for (const t of (a.tariffs || [a])) { for (const rt of (t.rates || [t])) {
    const v = String(rt.size || rt.payment_size || ''); const n = parseFloat(v); if (!(n > 0)) continue;
    if (/%/.test(v) || rt.is_percentage === true) maxPct = Math.max(maxPct, n); else maxFix = Math.max(maxFix, n);
    if (pay.length < 4) pay.push(clean((a.name || '') + ' ' + v, 60)); } } }
  const traffic = (x.traffics || x.traffic || []).filter(t => t.enabled === false).map(t => clean(t.name, 30)).slice(0, 12);
  let host = ''; try { host = new URL(x.site_url).hostname.replace(/^www\./, '').toLowerCase(); } catch {}
  return { id: x.id, name: clean(x.name, 80), site: String(x.site_url || '').slice(0, 200), host, regions: regions.join(','),
    il: regions.includes('IL') ? 2 : (regions.includes('00') || regions.includes('WW') || regions.length >= 40) ? 1 : 0,   // action_countries lists every country for most programs, so it is not used
    cats: (x.categories || []).map(c => clean(c.name, 40)).slice(0, 6).join(' | '), pay: pay.join(' ; '), max_pct: maxPct, max_fix: maxFix, cur: String(x.currency || ''),
    cookie: Number(x.goto_cookie_lifetime) || null, ecpc: Number(x.ecpc) || null, cr: Number(x.cr) || null, deeplink: x.allow_deeplink ? 1 : 0,
    conn: x.connection_status || (x.connected ? 'active' : ''), golink: /^https:\/\//.test(x.gotolink || '') ? x.gotolink : '',
    feeds: Array.isArray(x.feeds_info) ? x.feeds_info.length : (x.products_xml_link ? 1 : 0), traffic: traffic.join(', ') };
}
// One step of the sync. Returns a short note for the admin.
async function admitadStep(env) {
  if (!env.DB) return 'no db';
  const st = (await memGet(env, 'adm:state', 400 * 24 * 3600_000).catch(() => null)) || { phase: 'all', off: 0, w: null, done: 0 };
  if (st.phase === 'idle' && Date.now() - (st.done || 0) < 24 * 3600_000) return 'up to date';
  if (st.phase === 'idle') Object.assign(st, { phase: 'all', off: 0 });
  const T = await admToken(env); if (T.err) { await memPut(env, 'adm:last', { t: Date.now(), err: T.err }); return T.err; }
  await admTable(env);
  if (st.phase === 'all') {
    const r = await admGet(T.tok, '/advcampaigns/?language=en&limit=100&offset=' + st.off);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) { if (r.status === 401) await env.DB.prepare('DELETE FROM memory WHERE k = ?').bind('adm:tok2').run(); await memPut(env, 'adm:last', { t: Date.now(), err: 'list ' + r.status }); return 'list ' + r.status; }
    const rows = (j.results || []).map(admRow);
    for (const x of rows) await env.DB.prepare('INSERT INTO adm_programs (id, name, site, host, regions, il, cats, pay, max_pct, max_fix, cur, cookie, ecpc, cr, deeplink, conn, golink, feeds, traffic, t) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, site=excluded.site, host=excluded.host, regions=excluded.regions, il=excluded.il, cats=excluded.cats, pay=excluded.pay, max_pct=excluded.max_pct, max_fix=excluded.max_fix, cur=excluded.cur, cookie=excluded.cookie, ecpc=excluded.ecpc, cr=excluded.cr, deeplink=excluded.deeplink, traffic=excluded.traffic, t=excluded.t')
      .bind(x.id, x.name, x.site, x.host, x.regions, x.il, x.cats, x.pay, x.max_pct, x.max_fix, x.cur, x.cookie, x.ecpc, x.cr, x.deeplink, '', '', x.feeds, x.traffic, Date.now()).run();
    const total = (j._meta && j._meta.count) || 0; st.total = total; st.off += 100; const seen = Math.min(st.off, total);
    if (!rows.length || st.off >= total) Object.assign(st, { phase: 'site', off: 0 });
    await memPut(env, 'adm:state', st); await memPut(env, 'adm:last', { t: Date.now(), ok: 'programs ' + seen + '/' + total, scope: T.scope });
    return 'programs ' + rows.length;
  }
  if (st.phase === 'site') {
    if (!st.w) {
      const r = await admGet(T.tok, '/websites/v2/?limit=20'); const j = await r.json().catch(() => null);
      const ws = ((j && (j.results || j)) || []).filter(w => w && w.id);
      st.sites = ws.map(w => ({ id: w.id, name: clean(w.name, 40), kind: w.kind, status: w.status }));
      if (!ws.length) { Object.assign(st, { phase: 'idle', done: Date.now(), note: 'no ad space yet' }); await memPut(env, 'adm:state', st); return 'no ad space'; }
      st.w = (ws.find(w => w.status === 'active') || ws[0]).id;
    }
    const r = await admGet(T.tok, '/advcampaigns/website/' + st.w + '/?language=en&limit=100&offset=' + st.off);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) { Object.assign(st, { phase: 'idle', done: Date.now(), note: 'site list ' + r.status }); await memPut(env, 'adm:state', st); return 'site list ' + r.status; }
    const rows = (j.results || []).map(admRow);
    // a programme that just accepted us: tell the owner (name only; never the tracking link)
    const prev = {}; try { if (rows.length) ((await env.DB.prepare('SELECT id, conn FROM adm_programs WHERE id IN (' + rows.map(x => Number(x.id) || 0).join(',') + ')').all()).results || []).forEach(r => { prev[r.id] = r.conn; }); } catch {}
    for (const x of rows) await env.DB.prepare('UPDATE adm_programs SET conn = ?, golink = ?, feeds = MAX(feeds, ?) WHERE id = ?').bind(x.conn, x.golink, x.feeds, x.id).run();
    const fresh = rows.filter(x => x.conn === 'active' && prev[x.id] !== 'active');
    if (fresh.length) await notifyOwner(env, '✅ Admitad: אושרת ל־' + fresh.map(x => x.name || x.host).slice(0, 10).join(', ') + '. בדיקת הפידים תרוץ אוטומטית. ההפעלה בצ׳יפי רק באישורך בדף הניהול.').catch(() => {});
    await admFeedsSave(env, j.results || []).catch(() => {});
    // A programme we were accepted to becomes a partner candidate ('approved'), never active by itself: switching it on is a
    // decision in the admin page, and the one-active-partner-per-site rule there prevents duplicates with other networks.
    await partnersTable(env);
    for (const x of rows) if (x.conn === 'active' && x.golink && x.host) await env.DB.prepare("INSERT INTO partners (id, name, network, hosts, template, status, note, t) VALUES (?, ?, 'admitad', ?, ?, 'approved', 'from Admitad', ?) ON CONFLICT(id) DO UPDATE SET template = excluded.template, t = excluded.t")
      .bind('adm-' + x.id, x.name, x.host, x.golink + (x.golink.includes('?') ? '&' : '?') + 'ulp={url}', Date.now()).run();
    st.off += 100; const total = (j._meta && j._meta.count) || 0;
    if (!rows.length || st.off >= total) Object.assign(st, { phase: 'probe', off: 0 });
    await memPut(env, 'adm:state', st); return 'site programs ' + rows.length;
  }
  if (st.phase === 'probe') {
    const n = await admFeedProbe(env, 2).catch(() => 0);
    if (!n) Object.assign(st, { phase: 'apply', off: 0 });
    await memPut(env, 'adm:state', st); return 'feeds checked ' + n;
  }
  // Joining programmes creates a new agreement each time, so it is never done automatically: the owner joins by hand.
  if (st.phase === 'apply' && !env.ADMITAD_AUTO_APPLY) { Object.assign(st, { phase: 'idle', done: Date.now() }); await memPut(env, 'adm:state', st); return 'apply skipped: joining is by hand only'; }
  if (st.phase === 'apply') {
    const done = (await memGet(env, 'adm:applied', 400 * 24 * 3600_000).catch(() => null)) || {};
    const conn = {}; try { ((await env.DB.prepare('SELECT id, conn FROM adm_programs WHERE id IN (' + ADM_APPLY.join(',') + ')').all()).results || []).forEach(r => { conn[r.id] = r.conn; }); } catch {}
    const todo = ADM_APPLY.filter(id => !done[id] && !['active', 'pending'].includes(conn[id] || '')).slice(0, 5);
    for (const id of todo) {
      const r = await fetch(ADM_API + '/advcampaigns/' + id + '/attach/' + st.w + '/', { method: 'POST', headers: { Authorization: 'Bearer ' + T.tok }, signal: AbortSignal.timeout(12000) });
      const j = await r.json().catch(() => null);
      done[id] = { t: Date.now(), status: r.status, msg: String((j && (j.message || j.error_description || j.error || j.status)) || '').slice(0, 120) };
      if (r.status === 401 || r.status === 403) break;   // no permission for this action: stop and report, don't retry blindly
    }
    await memPut(env, 'adm:applied', done);
    if (!todo.length || ADM_APPLY.every(id => done[id] || ['active', 'pending'].includes(conn[id] || ''))) Object.assign(st, { phase: 'idle', done: Date.now() });
    await memPut(env, 'adm:state', st); return 'applied ' + todo.length;
  }
  return 'idle';
}
/* ===== Product feeds of programmes that accepted us =====
   Feed links carry our account's code, so they stay in the database and are never shown or sent anywhere.
   A feed is only checked (a sample of the start of the file); nothing from it reaches search results until the owner
   switches it on in the admin page, and only if the check passed. Admitad refreshes feeds about every 6 hours, so a feed
   is re-checked only when its update time changes. */
async function admFeedTable(env) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS adm_feeds (prog INTEGER NOT NULL, name TEXT NOT NULL, xml TEXT, csv TEXT, upd TEXT, probe_upd TEXT, probe_t INTEGER, probe TEXT, use_ok INTEGER NOT NULL DEFAULT 0, t INTEGER NOT NULL, PRIMARY KEY (prog, name))').run(); }
async function admFeedsSave(env, raw) {
  const list = [];
  for (const x of raw || []) {
    if ((x.connection_status || '') !== 'active') continue;
    for (const f of (Array.isArray(x.feeds_info) ? x.feeds_info : [])) {
      const xml = /^https?:\/\//.test(f.xml_link || '') ? f.xml_link : '', csv = /^https?:\/\//.test(f.csv_link || '') ? f.csv_link : '';
      if (xml || csv) list.push([x.id, clean(f.name || 'feed', 80), xml, csv, String(f.admitad_last_update || f.advertiser_last_update || '').slice(0, 30)]);
    }
  }
  if (!list.length) return 0;
  await admFeedTable(env);
  for (const [p, n, xml, csv, upd] of list) await env.DB.prepare('INSERT INTO adm_feeds (prog, name, xml, csv, upd, t) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(prog, name) DO UPDATE SET xml = excluded.xml, csv = excluded.csv, upd = excluded.upd, t = excluded.t').bind(p, n, xml, csv, upd, Date.now()).run();
  return list.length;
}
// Reads at most the first 600 KB of an XML (YML) feed and measures what a comparison needs: price, link to the right shop,
// currency, barcode, stock. It never stores products.
function feedSample(text, host) {
  const offers = text.match(/<offer\b[\s\S]*?<\/offer>/g) || [];
  const tag = (o, t) => { const m = o.match(new RegExp('<' + t + '\\b[^>]*>([\\s\\S]*?)</' + t + '>')); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
  let price = 0, link = 0, own = 0, bar = 0, avail = 0; const cur = {}, prices = [], seen = new Set(), links = []; let dup = 0;
  for (const o of offers.slice(0, 300)) {
    const p = parseFloat(tag(o, 'price').replace(',', '.')); if (p > 0) { price++; prices.push(p); }
    const key = tag(o, 'name').toLowerCase().replace(/\s+/g, ' ') + '|' + p; if (seen.has(key)) dup++; else seen.add(key);
    const u = tag(o, 'url').replace(/&amp;/g, '&'); if (/^https:\/\//.test(u)) { link++; let h = '', real = u; try { const U = new URL(u); h = U.hostname; const ulp = U.searchParams.get('ulp'); if (ulp) { real = ulp; h = new URL(ulp).hostname; } } catch {} h = h.replace(/^www\./, ''); if (host && (h === host || h.endsWith('.' + host))) { own++; if (links.length < 8) links.push(real); } }
    if (/^\d{8,14}$/.test(tag(o, 'barcode') || tag(o, 'gtin') || tag(o, 'ean'))) bar++;
    if (!/available="false"/.test(o.slice(0, 200))) avail++;
    const c = tag(o, 'currencyId'); if (c) cur[c] = (cur[c] || 0) + 1;
  }
  const n = Math.min(offers.length, 300), pct = v => n ? Math.round(v / n * 100) : 0;
  // prices far from the rest of the sample (50 times above or below the middle price) are counted, never judged: a person looks at them
  const srt = [...prices].sort((a, b) => a - b), mid = srt.length ? srt[Math.floor(srt.length / 2)] : 0;
  const odd = mid ? prices.filter(p => p > mid * 50 || p < mid / 50).length : 0;
  const out = { sample: n, price_pct: pct(price), link_pct: pct(link), own_shop_pct: pct(own), barcode_pct: pct(bar), in_stock_pct: pct(avail), duplicate_pct: pct(dup), odd_price_pct: pct(odd), currencies: Object.keys(cur).slice(0, 4),
    ships_il: /\.il$/.test(host) ? 'אתר ישראלי' : 'לא ידוע מהפיד: לבדוק באתר', links };
  const ils = !out.currencies.length || out.currencies.every(c => /^(ILS|NIS)$/i.test(c));
  out.ok = n >= 10 && out.price_pct >= 90 && out.link_pct >= 90 && out.own_shop_pct >= 80 && ils && out.duplicate_pct <= 20 && out.odd_price_pct <= 5;
  out.why = out.ok ? '' : n < 10 ? 'פחות מ־10 מוצרים בדגימה' : out.duplicate_pct > 20 ? 'יותר מ־20% כפילויות' : out.odd_price_pct > 5 ? 'מחירים חריגים ביותר מ־5% מהמוצרים' : !ils ? 'המחירים לא בשקלים (' + out.currencies.join(', ') + '). צריך לייצא את הפיד בשקלים' : out.price_pct < 90 ? 'חסרים מחירים' : out.link_pct < 90 ? 'חסרים קישורים' : 'הקישורים לא מובילים לאתר של החנות';
  return out;
}
async function admFeedProbe(env, max) {
  await admFeedTable(env);
  const due = ((await env.DB.prepare("SELECT f.prog, f.name, f.xml, f.upd, p.host, p.name pname FROM adm_feeds f LEFT JOIN adm_programs p ON p.id = f.prog WHERE f.xml != '' AND (f.probe_upd IS NULL OR f.probe_upd != f.upd) AND (f.probe_t IS NULL OR f.probe_t < ?) LIMIT ?").bind(Date.now() - 3600_000, max).all()).results || []);
  for (const f of due) {
    let res;
    try {
      const r = await fetch(f.xml, { signal: AbortSignal.timeout(20000) });
      if (!r.ok || !r.body) res = { ok: false, why: 'הקובץ לא נפתח (' + r.status + ')' };
      else { const rd = r.body.getReader(), dec = new TextDecoder(); let t = '';
        while (t.length < 600_000) { const { done, value } = await rd.read(); if (done) break; t += dec.decode(value, { stream: true }); }
        try { await rd.cancel(); } catch {}
        res = feedSample(t, String(f.host || ''));
        // a few product pages opened for real: a broken link counts against the feed
        const L = (res.links || []).slice(0, 5); let broken = 0;
        await Promise.all(L.map(async u => { try { const q = await fetch(u, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000) }); if (q.status >= 400) broken++; try { q.body && q.body.cancel(); } catch {} } catch { broken++; } }));
        res.links_checked = L.length; res.broken_links = broken; delete res.links;
        if (L.length && broken * 2 > L.length) { res.ok = false; res.why = 'רוב הקישורים שנבדקו שבורים'; }
        const age = Date.parse(String(f.upd || '').replace(' ', 'T')); if (age && Date.now() - age > 7 * 864e5) { res.ok = false; res.why = 'הפיד לא עודכן יותר משבוע'; res.stale = true; }
      }
    } catch (e) { res = { ok: false, why: 'שגיאה: ' + String(e && e.message || e).slice(0, 60) }; }
    await env.DB.prepare('UPDATE adm_feeds SET probe = ?, probe_t = ?, probe_upd = ? WHERE prog = ? AND name = ?').bind(JSON.stringify(res), Date.now(), f.upd, f.prog, f.name).run();
    await notifyOwner(env, '📦 פיד של ' + (f.pname || f.prog) + ': ' + (res.ok ? 'תקין בבדיקה (' + res.sample + ' מוצרים בדגימה, ברקוד ב־' + res.barcode_pct + '%). אפשר לאשר שילוב בדף הניהול.' : 'לא עבר בדיקה: ' + res.why)).catch(() => {});
  }
  return due.length;
}
async function feedsReport(env) {
  try { await admFeedTable(env);
    return ((await env.DB.prepare('SELECT f.prog, f.name, f.upd, f.probe, f.probe_t, f.use_ok, p.name pname, p.host FROM adm_feeds f LEFT JOIN adm_programs p ON p.id = f.prog ORDER BY f.use_ok DESC, p.name LIMIT 200').all()).results || [])
      .map(r => ({ prog: r.prog, name: r.name, program: r.pname, host: r.host, updated: r.upd, checked: r.probe_t, check: (() => { try { return JSON.parse(r.probe || 'null'); } catch { return null; } })(), use_ok: r.use_ok }));
  } catch { return []; }
}

// Public, read-only summary of the catalogue (program names and terms only; no keys, no tokens, no tracking links).
async function admitadStatus(env, url) {
  const out = { keys: !!(env.ADMITAD_CLIENT_ID && env.ADMITAD_CLIENT_SECRET) };
  out.last = await memGet(env, 'adm:last', 400 * 24 * 3600_000).catch(() => null);
  const st = await memGet(env, 'adm:state', 400 * 24 * 3600_000).catch(() => null);
  if (st) out.state = { phase: st.phase, off: st.off, total: st.total, sites: st.sites, note: st.note, done: st.done };
  out.applied = await memGet(env, 'adm:applied', 400 * 24 * 3600_000).catch(() => null);
  // ?step=1 runs one sync step now, at most 40 times an hour (each step is one small API page)
  if (url.searchParams.get('redo') && out.keys) { const s0 = (await memGet(env, 'adm:state', 400 * 24 * 3600_000).catch(() => null)) || {}; if (s0.phase === 'idle') await memPut(env, 'adm:state', Object.assign(s0, { phase: 'all', off: 0 })); }
  if (url.searchParams.get('step') && out.keys && await isOff(env, 'src_admitad')) out.step = 'off: Admitad sync is switched off';
  else if (url.searchParams.get('step') && out.keys) {
    await ensureUsage(env.DB); const hk = new Date().toISOString().slice(0, 13);
    await env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(hk, 'admstep').run();
    out.step = (await env.DB.prepare('UPDATE usage SET n = n + 1 WHERE day = ? AND who = ? AND n + 1 <= 40 RETURNING n').bind(hk, 'admstep').first()) ? await admitadStep(env).catch(e => 'error ' + String(e && e.message || e).slice(0, 80)) : 'hourly limit';
  }
  try { await admTable(env);
    const c = await env.DB.prepare("SELECT COUNT(*) n, SUM(il=2) il, SUM(il=1) world, SUM(feeds>0) feeds, SUM(conn='active') joined, SUM(deeplink) deeplink FROM adm_programs").first();
    out.count = c;
    try { await admFeedTable(env); out.feeds = await env.DB.prepare('SELECT COUNT(*) n, SUM(probe_t IS NOT NULL) checked, SUM(probe LIKE \'%"ok":true%\') ok, SUM(use_ok) used FROM adm_feeds').first(); } catch {}
    if (url.searchParams.get('list')) {
      const where = url.searchParams.get('list') === 'all' ? '1=1' : 'il > 0';
      out.programs = ((await env.DB.prepare('SELECT id, name, host, regions, il, cats, pay, max_pct, max_fix, cur, cookie, ecpc, cr, deeplink, conn, feeds, traffic FROM adm_programs WHERE ' + where + ' ORDER BY il DESC, name LIMIT 1000').all()).results || [])
        .map(x => Object.assign(x, { regions: String(x.regions || '').split(',').length > 12 ? String(x.regions).split(',').length + ' regions' : x.regions }));
    }
  } catch (e) { out.dbErr = String(e && e.message || e).slice(0, 80); }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// Anonymous usage counts: event names only (no device, no text, no location), one counter per event per day.
const UM_RX = /^(tool|world|today|tab|srch|rt|buy|ret|open|src|shr):[a-z0-9_]{1,24}$/;
async function usageMetric(env, request) {
  const ok = new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } });
  if (!env.DB) return ok;
  let j = null; try { j = JSON.parse((await request.text()).slice(0, 4000)); } catch { return ok; }
  const ev = (Array.isArray(j && j.e) ? j.e : []).slice(0, 30).filter(e => typeof e === 'string' && UM_RX.test(e));
  if (!ev.length) return ok;
  await ensureUsage(env.DB); const d = today();
  // a ceiling for the whole day, so a misbehaving client cannot fill the table
  await env.DB.prepare('INSERT OR IGNORE INTO usage (day, who, n) VALUES (?, ?, 0)').bind(d, 'm:_all').run();
  if (!(await env.DB.prepare('UPDATE usage SET n = n + ? WHERE day = ? AND who = ? AND n + ? <= 300000 RETURNING n').bind(ev.length, d, 'm:_all', ev.length).first())) return ok;
  const c = {}; ev.forEach(e => { c[e] = (c[e] || 0) + 1; });
  for (const [e, n] of Object.entries(c)) await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = n + excluded.n').bind(d, 'm:' + e, n).run();
  return ok;
}
async function usageReport(env, days = 7) {
  try { await ensureUsage(env.DB);
    const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
    const r = (await env.DB.prepare("SELECT who, SUM(n) n FROM usage WHERE who LIKE 'm:%' AND who != 'm:_all' AND day >= ? AND length(day) = 10 GROUP BY who ORDER BY n DESC").bind(since).all()).results || [];
    return { days, since, events: r.map(x => [x.who.slice(2), x.n]) };
  } catch (e) { return { err: String(e && e.message || e).slice(0, 80) }; }
}
async function partnersTable(env) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS partners (id TEXT PRIMARY KEY, name TEXT NOT NULL, network TEXT, hosts TEXT NOT NULL, template TEXT NOT NULL, status TEXT NOT NULL, note TEXT, t INTEGER NOT NULL)').run(); }
let PARTNERS = null, PARTNERS_T = 0;
async function activePartners(env) {
  if (PARTNERS && Date.now() - PARTNERS_T < 300_000) return PARTNERS;
  try { await partnersTable(env); PARTNERS = ((await env.DB.prepare("SELECT id, name, network, hosts, template FROM partners WHERE status = 'active'").all()).results || []).map(r => ({ ...r, hosts: String(r.hosts).split(',').map(h => h.trim().toLowerCase()).filter(Boolean) })); }
  catch { PARTNERS = []; }
  PARTNERS_T = Date.now(); return PARTNERS;
}
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const hostIn = (h, list) => list.some(x => h === x || h.endsWith('.' + x));
// A link that already carries another affiliate's tracking (CJ afsrc=1 / cjevent, Impact, Awin, Admitad, Rakuten, Amazon tag...)
// is never re-wrapped: we pass it through as it is.
const AFF_KEEP = /[?&](afsrc=1|cjevent=|cjdata=|irclickid=|clickref=|awc=|admitad_uid=|ranMID=|ranSiteID=|ranEAID=|aff_?id=|affiliate_?id=|tag=[^&]+-2\d\b)/i;
async function partnerOut(env, url) {
  const pid = clean(url.searchParams.get('p'), 40), to = String(url.searchParams.get('u') || '');
  const P = (await activePartners(env)).find(x => x.id === pid), h = hostOf(to);
  if (!P || !/^https:\/\//.test(to) || !hostIn(h, P.hosts)) return new Response('Not found', { status: 404 });
  if (AFF_KEEP.test(to)) { await ensureUsage(env.DB); await bump(env, today(), 'out:keep', 1); return new Response(null, { status: 302, headers: { Location: to, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } }); }
  await ensureUsage(env.DB); await bump(env, today(), 'out:' + P.id, 1); await bump(env, thisMonth(), 'out:' + P.id, 1);
  const dest = P.template.split('{url}').join(encodeURIComponent(to));
  return new Response(null, { status: 302, headers: { Location: dest, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } });
}
async function partnerAdmin(env, b) {
  await partnersTable(env);
  if (b.action === 'partner_set') {
    const id = clean(b.id, 40).toLowerCase().replace(/[^a-z0-9_-]/g, ''), hosts = String(b.hosts || '').split(',').map(h => h.trim().toLowerCase().replace(/^www\./, '')).filter(h => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
    const status = /^(found|checked|applied|approved|active|off)$/.test(String(b.status)) ? b.status : 'found';
    const template = String(b.template || '');
    if (!id || !hosts.length) return 'חסר מזהה או אתר';
    if (status === 'active' && !/^https:\/\/[^\s]+\{url\}/.test(template)) return 'קישור שותפים חייב להתחיל ב־https ולכלול {url}';
    if (status === 'active') {
      const others = ((await env.DB.prepare("SELECT id, hosts FROM partners WHERE status = 'active' AND id != ?").bind(id).all()).results || []);
      const clash = others.find(o => String(o.hosts).split(',').some(x => hosts.includes(x.trim())));
      if (clash) return 'כבר יש שותף פעיל לאותו אתר: ' + clash.id + '. אי אפשר שניים (כפילות).';
      // Admitad §4.15: while the Admitad agreement runs and 6 months after, no paid cooperation with an Admitad advertiser
      // outside Admitad without Admitad's written consent. An advertiser we joined through Admitad is not activated through
      // another network or directly unless the owner confirms that written consent exists. Others are only warned about.
      const net = clean(b.network, 40).toLowerCase();
      if (net !== 'admitad') { const c = await noncircCheck(env, hosts); if (c.joined.length && b.admitad_ok !== true) return 'לא הופעל: ' + c.joined.join(', ') + ' מחובר דרך Admitad. לפי סעיף 4.15 בהסכם Admitad צריך אישור כתוב מ־Admitad לפני הפעלה דרך רשת אחרת או ישירות. אם יש אישור כתוב, סמן "יש אישור כתוב מ־Admitad" ושמור שוב.'; if (c.listed.length) b.note = (clean(b.note, 140) + ' · ⚠️ מופיע בקטלוג Admitad (סעיף 4.15, לבדוק עם עו״ד)').trim(); }
    }
    await env.DB.prepare('INSERT INTO partners (id, name, network, hosts, template, status, note, t) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, network = excluded.network, hosts = excluded.hosts, template = excluded.template, status = excluded.status, note = excluded.note, t = excluded.t')
      .bind(id, clean(b.name, 60) || id, clean(b.network, 40), hosts.join(','), template, status, clean(b.note, 200), Date.now()).run();
    PARTNERS = null; return 'נשמר';
  }
  if (b.action === 'feed_set') {
    const prog = Math.round(Number(b.prog) || 0), name = clean(b.name, 80), on = b.use_ok === true ? 1 : 0;
    if (!prog || !name) return 'חסר פיד';
    await admFeedTable(env); const f = await env.DB.prepare('SELECT probe FROM adm_feeds WHERE prog = ? AND name = ?').bind(prog, name).first();
    if (!f) return 'פיד לא נמצא';
    let ok = false; try { ok = !!JSON.parse(f.probe || 'null').ok; } catch {}
    if (on && !ok) return 'לא הופעל: הפיד לא עבר את הבדיקה';
    await env.DB.prepare('UPDATE adm_feeds SET use_ok = ? WHERE prog = ? AND name = ?').bind(on, prog, name).run();
    // an approved feed is read like a store's own catalogue: same checks (name, price, link to the shop's site, a sample
    // of prices compared with the live page) and the same daily refresh; switching it off removes its products at once
    await portalTables(env);
    const p = await env.DB.prepare('SELECT name, host FROM adm_programs WHERE id = ?').bind(prog).first().catch(() => null);
    const sid = 'adm-' + prog, fx = await env.DB.prepare('SELECT xml FROM adm_feeds WHERE prog = ? AND name = ?').bind(prog, name).first();
    if (on && p && p.host) await env.DB.prepare("INSERT INTO stores (id, slug, name, host, site, email, token, keyhash, verified, status, kind, feed, created) VALUES (?, ?, ?, ?, ?, '', ?, '', 1, 'live', 'feed', ?, ?) ON CONFLICT(id) DO UPDATE SET status = 'live', kind = 'feed', feed = excluded.feed, updated = NULL")
      .bind(sid, sid, clean(p.name, 80) || p.host, p.host, 'https://' + p.host + '/', crypto.randomUUID(), fx.xml, Date.now()).run();
    if (!on) { await env.DB.prepare("UPDATE stores SET status = 'paused' WHERE id = ?").bind(sid).run(); await dropItems(env, sid); }
    return on ? 'אושר לשילוב. המוצרים ייקלטו בסבב הבא (עד כמה שעות), אחרי בדיקת מחירים מול האתר' : 'כובה, המוצרים הוסרו מהחיפוש';
  }
  if (b.action === 'notice_set') {
    const id = Math.round(Number(b.id) || 0), st = /^(new|waiting|handled|rejected)$/.test(String(b.status)) ? b.status : '';
    if (!id || !st) return 'חסר מספר פנייה או מצב';
    await noticeTable(env); await env.DB.prepare('UPDATE notices SET status = ?, note = ?, done_t = ? WHERE id = ?').bind(st, clean(b.note, 300), st === 'new' ? null : Date.now(), id).run(); return 'נשמר';
  }
  if (b.action === 'legal_set') {
    const id = clean(b.id, 30).toLowerCase().replace(/[^a-z0-9_-]/g, ''), f = String(b.field || '');
    if (!id || !/^(signup|agreed|connected|active|risk|cap|notes|law|version|approved|limits|deletion|mobile|compare|images|store|ai)$/.test(f)) return 'שדה לא מוכר';
    const o = (await memGet(env, 'legal:svc', 4000 * 864e5).catch(() => null)) || {}; o[id] = Object.assign({}, o[id] || {}, { [f]: clean(b.value, 300) }); await memPut(env, 'legal:svc', o); return 'נשמר';
  }
  if (b.action === 'terms_check') { await termsWatch(env, true); return 'נבדק'; }
  if (b.action === 'network_set') {
    const id = clean(b.id, 30).toLowerCase().replace(/[^a-z0-9_-]/g, ''), f = String(b.field || ''); if (!id || !/^(name|signup|approval|api|rights|cost|legal|commercial)$/.test(f)) return 'שדה לא מוכר';
    const o = (await memGet(env, 'aff:networks', 4000 * 864e5).catch(() => null)) || {}; o[id] = Object.assign({}, o[id] || {}, { [f]: clean(b.value, 200) }); await memPut(env, 'aff:networks', o); return 'נשמר';
  }
  if (b.action === 'partner_income') {
    // States are kept apart: pending and approved are never money; only paid counts, minus reversals, minus a reserve.
    const id = clean(b.id, 40), ils = Math.max(0, Math.round(Number(b.ils) || 0)), orders = Math.max(0, Math.round(Number(b.orders) || 0)), m = /^\d{4}-\d{2}$/.test(String(b.month)) ? b.month : thisMonth();
    const key = { pending: 'affpend:', approved: 'affappr:', reversed: 'affrevx:', paid: 'affrev:' }[String(b.state || 'paid')] || 'affrev:';
    await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = excluded.n').bind(m, key + id, ils).run();
    if (key === 'affrev:') await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = excluded.n').bind(m, 'afford:' + id, orders).run();
    if (ils > 0) await memPut(env, 'afflast:' + id, { t: Date.now(), state: key });
    const sum = async (k) => (((await env.DB.prepare('SELECT SUM(n) s FROM usage WHERE day = ? AND who LIKE ?').bind(m, k + '%').first()) || {}).s) || 0;
    const paid = await sum('affrev:'), rx = await sum('affrevx:');
    // A reserve of AFF_RESERVE of the paid money is kept back against later cancellations (a network can take back commission).
    // Reserve by risk: at least AFF_RESERVE, more when reversals in the last 3 months were high (their rate + 10 points, at most 60%).
    let p3 = 0, r3 = 0; for (let i = 0; i < 3; i++) { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); const mm = d.toISOString().slice(0, 7);
      p3 += (((await env.DB.prepare("SELECT SUM(n) s FROM usage WHERE day = ? AND who LIKE 'affrev:%'").bind(mm).first()) || {}).s) || 0;
      r3 += (((await env.DB.prepare("SELECT SUM(n) s FROM usage WHERE day = ? AND who LIKE 'affrevx:%'").bind(mm).first()) || {}).s) || 0; }
    const reserve = Math.min(0.6, Math.max(AFF_RESERVE, p3 > 0 ? r3 / p3 + 0.1 : AFF_RESERVE));
    await memPut(env, 'aff:reserve', { rate: reserve, paid3: p3, reversed3: r3, t: Date.now() });
    const usable = Math.max(0, Math.floor((paid - rx) * (1 - reserve)));
    await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = excluded.n').bind(m, 'rev:aff', usable).run();
    return 'נשמר';
  }
  return null;
}
// ---------- Legal and money control centre (admin page) ----------
// What we know about every supplier and network: sign-up, agreement, connection, activity, law and courts, caps, risk.
// Defaults are what was checked in the agreements on 10.12.2026; the admin page can change any field (legal_set).
// "risk" is an estimate for the owner and his lawyer, not a legal opinion.
const LEGAL = {
  anthropic: { permission: 'תנאים מסחריים של Anthropic: שימוש עסקי מותר (ספק, לא מקור מידע)', name: 'Anthropic (AI)', kind: 'ספק', signup: 'כן', agreed: 'כן (תנאי API מסחריים)', connected: 'כן', active: 'כן', law: 'לפי תנאי Anthropic', risk: '🟡', cap: 'תקרה בקוד', notes: 'לוודא בקונסול שאין טעינה אוטומטית (Auto-reload)', terms: 'https://www.anthropic.com/legal/commercial-terms' },
  cloudflare: { permission: 'תנאי שירות Cloudflare (תשתית)', name: 'Cloudflare', kind: 'אחסון', signup: 'כן', agreed: 'כן', connected: 'כן', active: 'כן', law: 'לפי תנאי Cloudflare', risk: '🟢', cap: 'מסלול חינמי: מעבר למכסה = שגיאה, לא חיוב', notes: 'לוודא שהמסלול Workers Free ואין כרטיס', terms: 'https://www.cloudflare.com/terms/' },
  github: { permission: 'תנאי שירות GitHub (תשתית)', name: 'GitHub', kind: 'אחסון קוד', signup: 'כן', agreed: 'כן', connected: 'כן', active: 'כן', law: 'לפי תנאי GitHub', risk: '🟢', cap: 'חינם', notes: 'מאגר ציבורי: אין מפתחות בקוד', terms: 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service' },
  serper: { permission: '', name: 'Serper', kind: 'חיפוש', signup: 'כן', agreed: 'כן', connected: 'כן', active: 'כן', law: 'אנגליה', risk: '🟡', cap: 'קרדיטים חד־פעמיים, בלי כרטיס', notes: 'שיפוי הדדי; שירות לעסקים. להחליף מפתח שנחשף', terms: 'https://serper.dev/terms' },
  brightdata: { permission: '', name: 'Bright Data', kind: 'חיפוש', signup: 'כן', agreed: 'כן', connected: 'כן', active: 'כן', law: 'ישראל, תל אביב (§11.4)', risk: '🟡', cap: '4,500 בחודש, 150 ביום (בקוד)', notes: '§8 שיפוי שלנו; §7 אחריותם עד חודש דמים; §4.1 אחרי ניסיון צריך אמצעי תשלום', terms: 'https://brightdata.com/license' },
  serpapi: { permission: '', name: 'SerpApi', kind: 'חיפוש', signup: 'כן', agreed: 'כן', connected: 'כן', active: 'כן', law: 'טקסס (§18)', risk: '🟡', cap: '240 בחודש, 8 ביום (בקוד)', notes: '§14 שיפוי שלנו; ההגנה המשפטית שלהם לא חלה על המסלול החינמי', terms: 'https://serpapi.com/legal' },
  admitad: { permission: '', name: 'Admitad', kind: 'שותפים', signup: 'כן', agreed: 'כן', connected: 'כן (קטלוג)', active: 'לא (אין תוכנית פעילה)', law: 'גרמניה, שטוטגרט (§14.3)', risk: '🟡', cap: 'חינם', notes: '§4.15 אי־עקיפה + 6 חודשים, קנס = תגמול 6 חודשים; §5.12 קנס 500 €; §8.4 חשבון לא פעיל 9 חודשים נמחק עם היתרה', terms: 'https://www.admitad.com/terms-for-publishers/' },
  travelpayouts: { permission: '', name: 'Travelpayouts', kind: 'שותפים', signup: 'כן', agreed: 'כן', connected: 'לא', active: 'לא', law: 'הונג קונג, בוררות HKIAC (§6.1, §6.5)', risk: '🟡', cap: 'חינם', notes: '§5.2.1 פיצוי מוגבל לעמלה שלא שולמה; אין סעיף שיפוי כללי; §6.4 העברה לחברה רק באישור כתוב', terms: 'https://support.travelpayouts.com/hc/en-us/articles/203956053' },
  cj: { permission: '', name: 'CJ Affiliate', kind: 'שותפים', signup: 'בתהליך', agreed: 'לבדוק בחשבון', connected: 'לא', active: 'לא', law: 'לא נקרא (האתר חוסם קריאה אוטומטית)', risk: '⚪', cap: 'חינם', notes: 'לקרוא את ההסכם מתוך החשבון לפני הפעלה', terms: 'https://www.cj.com/legal/publisher-service-agreement' },
  impact: { permission: '', name: 'impact.com', kind: 'שותפים', signup: 'לא ידוע', agreed: 'לא ידוע', connected: 'לא', active: 'לא', law: 'לא נקרא (האתר חוסם קריאה אוטומטית)', risk: '⚪', cap: '-', notes: 'לפי מקור משני: קליפורניה, שיפוי רחב', terms: 'https://impact.com/legal/partner-service-and-program-agreements.pdf' },
  affiracle: { permission: '', name: 'Affiracle', kind: 'שותפים', signup: 'כן', agreed: 'כן', connected: 'לא', active: 'לא', law: 'לא נמצא נוסח ציבורי', risk: '⚪', cap: 'חינם', notes: 'לבקש את ההסכם מהחשבון או מהתמיכה', terms: '' },
  osm: { permission: 'רישיון ODbL עם קרדיט', name: 'OpenStreetMap', kind: 'מידע', signup: '-', agreed: 'רישיון ODbL', connected: 'כן', active: 'כן', law: 'רישיון פתוח', risk: '🟢', cap: 'חינם', notes: 'קרדיט מוצג', terms: 'https://www.openstreetmap.org/copyright' },
  prices_law: { permission: 'פרסום חובה לציבור לפי תקנות שקיפות המחירים; שימוש מסחרי לפי סעיף 30(ה) לחוק המזון', name: 'קובצי מחירים (חוק שקיפות)', kind: 'מידע', signup: '-', agreed: '-', connected: 'כן', active: 'כן', law: 'ישראל', risk: '🟢', cap: 'חינם', notes: 'פרסום חובה של הרשתות', terms: '' }
};
const TERMS_WATCH = { admitad: 'https://www.admitad.com/terms-for-publishers/', brightdata: 'https://brightdata.com/license', serper: 'https://serper.dev/terms', serpapi: 'https://serpapi.com/legal', travelpayouts: 'https://support.travelpayouts.com/hc/en-us/articles/203956053', anthropic: 'https://www.anthropic.com/legal/commercial-terms', cloudflare: 'https://www.cloudflare.com/terms/' };
// Once a week each terms page is read once (robots.txt respected). If its text changed, the owner gets one message.
// Nothing else happens: no agreement is accepted or refused automatically.
async function termsWatch(env, force) {
  const n = new Date(); if (!force && !(n.getUTCDay() === 1 && n.getUTCHours() === 5 && n.getUTCMinutes() < 15)) return;
  const o = (await memGet(env, 'legal:terms', 4000 * 864e5).catch(() => null)) || {}, changed = [];
  for (const [id, u] of Object.entries(TERMS_WATCH)) {
    const prev = o[id] || {}; let txt = '';
    try { if (await robotsOk(env, u)) { const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; ChipiTermsCheck/1.0)' } }); if (r.ok) txt = (await r.text()).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/[A-Za-z0-9_+\/=-]{24,}|\d{6,}/g, ' ').replace(/\s+/g, ' ').trim(); } else { o[id] = { ...prev, checked: Date.now(), ok: false, why: 'robots' }; continue; } } catch {}
    if (txt.length < 500) { o[id] = { ...prev, checked: Date.now(), ok: false }; continue; }
    const h = await sha(txt);
    if (prev.h && prev.h !== h) { changed.push(LEGAL[id] ? LEGAL[id].name : id); o[id] = { h, checked: Date.now(), ok: true, changed: Date.now() }; }
    else o[id] = { ...prev, h, checked: Date.now(), ok: true, first: prev.first || Date.now() };
  }
  await memPut(env, 'legal:terms', o);
  // a source whose terms changed is switched off until the owner reads the change and switches it on again
  const TERMS_SRC = { serper: ['src_serper'], brightdata: ['src_brightdata'], serpapi: ['src_serpapi'], admitad: ['src_admitad', 'src_feeds'] }, offNow = [];
  for (const [id, x] of Object.entries(o)) if (x && x.changed && Date.now() - x.changed < 3600_000 && TERMS_SRC[id]) for (const f of TERMS_SRC[id]) {
    await env.DB.prepare("INSERT INTO flags (k, v) VALUES (?, '1') ON CONFLICT(k) DO UPDATE SET v = '1'").bind('off:' + f).run();
    await env.DB.prepare("INSERT INTO flags (k, v) VALUES (?, '0') ON CONFLICT(k) DO UPDATE SET v = '0'").bind('on:' + f).run(); offNow.push(f); }
  if (offNow.length) FLAGS = null;
  if (changed.length) await notifyOwner(env, 'צ׳יפי: התנאים השתנו אצל ' + changed.join(', ') + '. ' + (offNow.length ? 'המקור כובה אוטומטית עד שתקרא את השינוי ותדליק אותו שוב בדף הניהול.' : 'כדאי לקרוא את השינוי לפני שממשיכים.')).catch(() => {});
}
async function noncircCheck(env, hosts) {
  const out = { joined: [], listed: [] };
  try { await admTable(env); for (const h of hosts) { const r = await env.DB.prepare("SELECT name, conn FROM adm_programs WHERE host = ? OR host = ? LIMIT 1").bind(h, 'www.' + h).first(); if (r) (r.conn === 'active' ? out.joined : out.listed).push(r.name || h); } } catch {}
  return out;
}
async function legalReport(env) {
  const o = (await memGet(env, 'legal:svc', 4000 * 864e5).catch(() => null)) || {}, t = (await memGet(env, 'legal:terms', 4000 * 864e5).catch(() => null)) || {};
  const m = thisMonth(), list = {};
  for (const k of Object.keys(LEGAL)) list[k] = Object.assign({}, LEGAL[k], o[k] || {}, { terms_watch: t[k] || null });
  // Live state, read from the switches and the stored keys, not from the text above (which can go stale).
  const flagOf = { serper: 'src_serper', brightdata: 'src_brightdata', serpapi: 'src_serpapi' };
  const keyOf = { serper: env.SERPER_KEY, brightdata: env.BRIGHTDATA_KEY, serpapi: env.SERPAPI_KEY };
  for (const [k, f] of Object.entries(flagOf)) { const off = await isOff(env, f); list[k].live = off ? 'כבוי' + (keyOf[k] ? ' (יש מפתח שמור)' : ' (אין מפתח)') : (keyOf[k] ? 'פעיל' : 'מופעל בהגדרה, אבל אין מפתח: לא פועל'); list[k].active = list[k].live; }
  let activePartners = 0; try { await partnersTable(env); activePartners = ((await env.DB.prepare("SELECT COUNT(*) n FROM partners WHERE status = 'active'").first()) || { n: 0 }).n; } catch {}
  for (const k of ['admitad', 'travelpayouts', 'cj', 'impact', 'affiracle']) list[k].live = activePartners ? 'יש ' + activePartners + ' שותפים פעילים בטבלת השותפים: לבדוק' : 'אין קישורי שותפים פעילים';
  for (const k of Object.keys(list)) list[k].in_use = !!(list[k].live ? /^פעיל|^יש /.test(list[k].live) : String(list[k].active).startsWith('כן'));
  const c = caps(env, true, 0);
  list.anthropic.used = Math.round((await usageN(env, m, 'spend')) / 1e4) / 100 + ' $ מתוך ' + Math.round(c.month / 1e4) / 100 + ' $ החודש';
  list.serper.used = (await usageN(env, m, 'serper')) + ' החודש';
  list.brightdata.used = (await usageN(env, m, 'brightdata')) + ' מתוך 4,500 החודש';
  list.serpapi.used = (await usageN(env, m, 'serpapi')) + ' מתוך 240 החודש';
  let conflicts = [];
  try { await partnersTable(env); const act = ((await env.DB.prepare("SELECT id, network, hosts FROM partners WHERE status = 'active'").all()).results || []).filter(p => String(p.network || '').toLowerCase() !== 'admitad'); for (const p of act) { const c2 = await noncircCheck(env, String(p.hosts).split(',')); if (c2.joined.length || c2.listed.length) conflicts.push({ id: p.id, network: p.network, joined: c2.joined, listed: c2.listed }); } } catch {}
  return { checked_on: '2026-12-10', list, conflicts };
}
const AFF_RESERVE = 0.2;
// Every affiliate network in one table: where we stand on each step. Defaults are what is known today; the admin page can
// change any field (network_set). Nothing here signs, pays or activates anything.
const NETWORKS = {
  admitad: { name: 'Admitad', signup: 'done', approval: 'account approved; programmes need joining by hand (API join retired, 410)', api: 'connected (catalogue read daily)', rights: 'program terms per advertiser', cost: 'free', legal: 'to review', commercial: 'off until a programme approves' },
  travelpayouts: { name: 'Travelpayouts', signup: 'done', approval: 'waiting for support (Drive question)', api: 'not yet', rights: 'per brand', cost: 'free', legal: 'to review', commercial: 'off' },
  cj: { name: 'CJ Affiliate', signup: 'in progress', approval: 'needed (app property)', api: 'not yet (CJ_TOKEN, CJ_CID after approval)', rights: 'per advertiser; check app, comparison, Israel', cost: 'free; inactivity fees possible after 6 months', legal: 'agreement: liability, indemnity, tax, privacy to review', commercial: 'off until approval' },
  affiracle: { name: 'Affiracle', signup: 'done', approval: 'per programme (some automatic)', api: 'waiting for API documentation', rights: 'per programme', cost: 'free', legal: 'to review', commercial: 'off' },
  awin: { name: 'Awin', signup: 'not started', approval: '-', api: '-', rights: '-', cost: 'refundable deposit 1-5 (needs owner approval)', legal: '-', commercial: 'off' }
};
async function networksReport(env) { const o = (await memGet(env, 'aff:networks', 4000 * 864e5).catch(() => null)) || {}; const out = {}; for (const k of Object.keys(NETWORKS)) out[k] = Object.assign({}, NETWORKS[k], o[k] || {}); for (const k of Object.keys(o)) if (!out[k]) out[k] = o[k]; return { list: out, reserve: await memGet(env, 'aff:reserve', 4000 * 864e5).catch(() => null) }; }   // 20% of affiliate money received stays as a reserve for reversals
async function partnerReport(env) {
  await partnersTable(env); const m = thisMonth();
  const list = (await env.DB.prepare('SELECT id, name, network, hosts, status, note, t FROM partners ORDER BY status, id').all()).results || [];
  for (const p of list) { p.clicks_month = await usageN(env, m, 'out:' + p.id); p.clicks_today = await usageN(env, today(), 'out:' + p.id); p.income_month = await usageN(env, m, 'affrev:' + p.id); p.orders_month = await usageN(env, m, 'afford:' + p.id);
    p.pending_month = await usageN(env, m, 'affpend:' + p.id); p.approved_month = await usageN(env, m, 'affappr:' + p.id); p.reversed_month = await usageN(env, m, 'affrevx:' + p.id);
    // inactivity: an active partner with no recorded commission for 150+ days may be closed by its network (some charge inactivity fees)
    if (p.status === 'active') { const l = await memGet(env, 'afflast:' + p.id, 4000 * 864e5).catch(() => null); const since = l ? l.t : p.t; p.days_no_income = Math.floor((Date.now() - (since || Date.now())) / 864e5); p.inactive_warn = p.days_no_income >= 150; p.inactive_level = p.days_no_income >= 150 ? 2 : p.days_no_income >= 25 ? 1 : 0; } }
  return list;
}
async function portalGo(env, url) {
  const sid = clean(url.searchParams.get('s'), 20), to = String(url.searchParams.get('u') || '');
  await portalTables(env);
  const s = sid ? await env.DB.prepare("SELECT host FROM stores WHERE id = ? AND status = 'live'").bind(sid).first() : null;
  if (!s || !sameSite(to, s.host)) return new Response('Not found', { status: 404 });
  await ensureUsage(env.DB); await bump(env, today(), 'go:' + sid, 1);
  return new Response(null, { status: 302, headers: { Location: to, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } });
}
const hesc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// The store's public page in Chipi: its products and deals, a QR code to it, and a link into the app.
async function portalPage(env, slug) {
  await portalTables(env);
  const s = await env.DB.prepare("SELECT * FROM stores WHERE slug = ? AND status = 'live'").bind(clean(slug, 50)).first();
  if (!s) return new Response('<!doctype html><meta charset="utf-8"><p dir="rtl">החנות לא נמצאה.</p>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  try { await ensureUsage(env.DB); await bump(env, today(), 'sv:' + s.id, 1); } catch {}   // round 20: page views, a plain daily count
  const items = ((await env.DB.prepare('SELECT name, price, url, stock, deal, t FROM store_items WHERE sid = ? ORDER BY (deal IS NULL OR deal = \'\'), t DESC LIMIT 80').bind(s.id).all()).results || []);
  // The first 100 businesses that joined are "founding businesses": a badge on their own page only. It never changes price order.
  const rank = await env.DB.prepare('SELECT COUNT(*) n FROM stores WHERE created < ?').bind(s.created).first();
  const founding = rank && rank.n < 100;
  const deals = ((await env.DB.prepare("SELECT id, title, terms, after, before, ends FROM store_deals WHERE sid = ? AND state = 'ok' AND starts <= ? AND ends > ? ORDER BY ends LIMIT 20").bind(s.id, Date.now(), Date.now()).all()).results || []);
  const app = 'https://live-prices.chipiapp1.workers.dev/';
  const page = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${hesc(s.name)} בצ׳יפי</title><meta name="description" content="המוצרים והמבצעים של ${hesc(s.name)} בצ׳יפי">
<style>body{font:16px/1.5 system-ui,Arial;margin:0;background:#0f1f1d;color:#eaf4f2}main{max-width:720px;margin:auto;padding:18px}h1{margin:0 0 4px}a{color:#7fe3d4}.it{display:flex;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid #24413c}.p{font-weight:800;white-space:nowrap}.d{background:#ffd23f;color:#222;border-radius:8px;padding:0 6px;font-size:13px;margin-inline-start:6px}.mut{color:#9bbab4;font-size:14px}#qr{background:#fff;padding:10px;border-radius:12px;width:max-content;margin:12px 0}.btn{display:inline-block;background:#ffd23f;color:#222;border-radius:12px;padding:10px 16px;font-weight:800;text-decoration:none}</style></head>
<body><main><h1>${hesc(s.name)}</h1>${founding ? '<p class="d">⭐ עסק מייסד בצ׳יפי</p>' : ''}<p class="mut"><a href="${hesc(s.site)}" rel="noopener nofollow">${hesc(s.host)}</a> · ${items.length} מוצרים · עודכן ${new Date(s.updated || s.created).toLocaleDateString('he-IL')}</p>
<a class="btn" href="${app}">להשוות מחירים בצ׳יפי</a><div id="qr" aria-label="קוד QR לעמוד הזה"></div>
${deals.length ? '<h2>🔥 מבצעים עכשיו</h2>' + deals.map(d => `<div class="it"><span><b>${hesc(d.title)}</b><br><span class="mut">${hesc(d.terms)} · בתוקף עד ${new Date(d.ends).toLocaleDateString('he-IL')}</span></span><span>${d.after ? hesc(String(d.after)) + ' ₪' : ''}</span></div>`).join('') : ''}
${items.map(i => `<div class="it"><span><a href="${hesc(app + '?q=' + encodeURIComponent(i.name))}">${hesc(i.name)}</a>${i.deal ? '<span class="d">' + hesc(i.deal) + '</span>' : ''}${i.stock === 'out' ? ' <span class="mut">(אזל)</span>' : ''}</span><span class="p">${Number(i.price).toFixed(2)} ₪</span></div>`).join('')}
<p class="mut">המחירים מהקטלוג שהחנות שלחה לצ׳יפי. לפני קנייה המחיר הקובע הוא המחיר באתר החנות. צ׳יפי לא מקבלת תשלום על מיקום בתוצאות.</p></main>
<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script><script>try{new QRCode(document.getElementById('qr'),{text:location.href,width:160,height:160})}catch(e){}</script></body></html>`;
  return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline' https://cdnjs.cloudflare.com; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'" } });
}

async function spendAlert(env) {
  const m = thisMonth();
  const row = await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND who = ?').bind(m, 'spend').first();
  const c = caps(env, true, await growMicro(env));
  const pct = row ? row.n / c.month * 100 : 0;
  for (const at of [90, 75, 50]) {
    if (pct < at) continue;
    const fresh = await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, 1) ON CONFLICT(day, who) DO NOTHING RETURNING n').bind(m, 'alert:' + at).first();
    if (fresh) {
      const sent = await notifyOwner(env, `צ׳יפי: ההוצאה החודשית הגיעה ל־${Math.round(pct)}% מהתקרה ($${(row.n / 1e6).toFixed(2)} מתוך $${(c.month / 1e6).toFixed(2)}). בבדיקות מחיר העצירה היא ב־85%, ובעוזר ב־100%.`).catch(() => false);
      if (!sent) await env.DB.prepare('UPDATE usage SET n = 0 WHERE day = ? AND who = ?').bind(m, 'alert:' + at).run();
    }
    break;
  }
}

// ---------- Admin two-step login: a 6-digit code from an authenticator app ----------
async function sha256hex(t) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(t))))].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function adminSig(AK, exp) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('chipi-admin-session|' + AK), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(String(exp))))].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function adminSession(AK) { const exp = Date.now() + 8 * 3600e3; return exp + '.' + await adminSig(AK, exp); }
async function adminSessionOk(AK, s) { const [exp, sig] = String(s).split('.'); if (!/^\d{13}$/.test(exp || '') || +exp < Date.now() || +exp > Date.now() + 8 * 3600e3 + 6e4) return false; return sameText(sig, await adminSig(AK, exp)); }
// The owner puts a random base32 secret in Cloudflare as ADMIN_TOTP (secret) and adds the same secret to Google Authenticator.
async function totpOk(secret, code) {
  const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of String(secret).toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += B.indexOf(ch).toString(2).padStart(5, '0');
  const bytes = new Uint8Array(Math.floor(bits.length / 8)).map((_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
  const key = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const step = Math.floor(Date.now() / 30000);
  for (const w of [-1, 0, 1]) {
    const msg = new ArrayBuffer(8); new DataView(msg).setUint32(4, step + w);
    const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
    const o = h[19] & 15;
    const n = (((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6;
    if (String(n).padStart(6, '0') === String(code || '').trim()) return true;
  }
  return false;
}

// ---------- Backup: the tables that matter, without internet addresses ----------
async function backupData(env) {
  const out = { at: new Date().toISOString(), tables: {} };
  const take = async (name, q) => { try { out.tables[name] = (await env.DB.prepare(q).all()).results || []; } catch { out.tables[name] = []; } };
  await take('subs', 'SELECT tok, device, plan, yearly, expires, state, test, checked, moves FROM subs');
  await take('watches', 'SELECT * FROM watches');
  await take('flags', 'SELECT * FROM flags');
  await take('usage_months', "SELECT * FROM usage WHERE length(day) = 7 AND who NOT LIKE 'liveip:%' AND who NOT LIKE 'adminbad:%'");
  await take('devices', 'SELECT * FROM devices');
  await take('feedback', 'SELECT * FROM feedback');
  await take('prices', 'SELECT * FROM prices WHERE t > ' + (Date.now() - 90 * 86400_000));
  // Round 17 (restore test): business accounts and catalogs, legal notices, user reports, agreement evidence and the access
  // record were not in the backup, so losing the database would have lost them. Store keys are kept only as their hash.
  // The old 'reports' table (privacy incident evidence, with locations) is NOT copied: it stays where it is, untouched.
  for (const t of ['stores', 'store_deals', 'notices', 'user_reports', 'audit', 'adm_programs', 'adm_feeds', 'partners', 'deal_codes', 'deal_reports']) await take(t, 'SELECT * FROM ' + t + ' LIMIT 50000');
  await take('store_items', 'SELECT * FROM store_items LIMIT 200000');
  return out;
}

// ---------- The real bill from Anthropic, compared with our own count ----------
// Optional: the owner adds ANTHROPIC_ADMIN_KEY (an Admin key, Cloudflare secret). Once an hour the server reads this month's
// cost report. If the real bill is above the cap, or far above our own count, every paid feature is switched off at once
// and the owner gets a message. Without the key this check is skipped and the admin page says so.
async function realBill(env) {
  if (!env.ANTHROPIC_ADMIN_KEY) return null;
  const now = new Date(), start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  let page = '', cents = 0;
  for (let i = 0; i < 5; i++) {
    const u = 'https://api.anthropic.com/v1/organizations/cost_report?starting_at=' + start.toISOString() + '&ending_at=' + new Date(now.getTime() + 86400_000).toISOString().slice(0, 10) + 'T00:00:00Z' + (page ? '&page=' + encodeURIComponent(page) : '');
    const r = await fetch(u, { headers: { 'x-api-key': env.ANTHROPIC_ADMIN_KEY, 'anthropic-version': '2026-10-21' }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return { error: r.status };
    const j = await r.json();
    for (const b of j.data || []) for (const x of b.results || []) cents += Number(x.amount) || 0;
    if (!j.has_more) break; page = j.next_page;
  }
  return { usd: Math.round(cents) / 100 };
}
async function billGuard(env) {
  if (!env.DB || !env.ANTHROPIC_ADMIN_KEY) return;
  const b = await realBill(env).catch(() => null);
  if (!b || b.error) return;
  const m = thisMonth();
  await env.DB.prepare('INSERT INTO usage (day, who, n) VALUES (?, ?, ?) ON CONFLICT(day, who) DO UPDATE SET n = excluded.n').bind(m, 'realbill', Math.round(b.usd * 1e6)).run();
  const ours = ((await env.DB.prepare("SELECT SUM(n) s FROM usage WHERE day = ? AND who IN ('spend','spendpaid')").bind(m).first()) || {}).s || 0;
  const cap = caps(env, true, await growMicro(env)).month + (((await env.DB.prepare("SELECT n FROM usage WHERE day = ? AND who = 'spendpaid'").bind(m).first()) || {}).n || 0);
  const real = b.usd * 1e6;
  if (real > cap || (real > 2e6 && real > ours * 1.25)) {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run();
    await env.DB.prepare("INSERT INTO flags (k, v) VALUES ('off:all', '1') ON CONFLICT(k) DO UPDATE SET v = '1'").run(); FLAGS = null;
    const fresh = await env.DB.prepare("INSERT INTO usage (day, who, n) VALUES (?, 'billstop', 1) ON CONFLICT(day, who) DO NOTHING RETURNING n").bind(m).first();
    if (fresh) await notifyOwner(env, `צ׳יפי: עצירת חירום. החיוב האמיתי ב־Anthropic החודש הוא $${b.usd.toFixed(2)}, והספירה שלנו $${(ours / 1e6).toFixed(2)} (תקרה $${(cap / 1e6).toFixed(2)}). כל הפונקציות שעולות כסף כובו. אפשר להדליק אותן בלוח הבקרה אחרי בדיקה.`).catch(() => {});
  }
}

// Privacy: the worker never sees the visitor's IP address in the clear. It is replaced at the door by a keyed code
// that changes every month, so limits and abuse checks still work, but stored counters cannot be turned back into IPs.
let IPK = null, IPK_M = '';
async function ipCode(env, ip) {
  const m = thisMonth();
  if (!IPK || IPK_M !== m) {
    const secret = env.PLATE_KEY || env.ADMIN_KEY || env.ANTHROPIC_API_KEY || 'chipi';
    IPK = await crypto.subtle.importKey('raw', new TextEncoder().encode('chipi-ip|' + m + '|' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    IPK_M = m;
  }
  const hx = async (s, n) => [...new Uint8Array(await crypto.subtle.sign('HMAC', IPK, new TextEncoder().encode(s)))].slice(0, n).map(x => x.toString(16).padStart(2, '0')).join('');
  // Shaped like an IPv4 address so the existing per-network limits keep working: the first three parts are a code of
  // the network (the first three parts of an IPv4 address, or of an IPv6 address), the last part a code of the address.
  const net = ip.includes(':') ? ip.split(':').slice(0, 3).join(':') : ip.split('.').slice(0, 3).join('.');
  const n = await hx('net|' + net, 6);
  // Round 17: the first part is a code of the wider network (IPv4 /16, IPv6 /32), so one provider block can be given a fair share of shared pools
  const wide = ip.includes(':') ? ip.split(':').slice(0, 2).join(':') : ip.split('.').slice(0, 2).join('.');
  const w = await hx('wide|' + wide, 2);
  return 'n' + w + '.' + n.slice(0, 4) + '.' + n.slice(4, 12) + '.h' + await hx('ip|' + ip, 5);
}
export default {
  async fetch(request, env, ctx) {
    MONEY_ENV = env;
    dataReady();   // not awaited: the first requests use the old place, which works until the repository goes private
    const rawIp = request.headers.get('CF-Connecting-IP');
    if (rawIp) { const h = new Headers(request.headers); h.set('CF-Connecting-IP', await ipCode(env, rawIp)); h.delete('X-Forwarded-For'); h.delete('True-Client-IP'); request = new Request(request, { headers: h }); }
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'POST' && env.DB && new URL(request.url).pathname === '/m') return usageMetric(env, request);
    // The app's own files (index.html, admin page, icons).
    if (request.method === 'GET' && env.DB) {
      const u = new URL(request.url);
      if (u.pathname.startsWith('/s/')) return portalPage(env, decodeURIComponent(u.pathname.slice(3)));
      if (u.pathname === '/go') return portalGo(env, u);
      if (u.pathname === '/out') return partnerOut(env, u);
      // Status pages (search providers, Admitad sync) need the admin key: without it they showed account state and could
      // start an Admitad sync step.
      if (u.pathname === '/search-status' || u.pathname === '/admitad-status') {
        const k = request.headers.get('x-admin-key') || '';
        if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 16 || !sameText(k, env.ADMIN_KEY)) return new Response('not found', { status: 404 });
        return u.pathname === '/search-status' ? shopStatus(env, u) : admitadStatus(env, u);
      }
      if (u.pathname === '/partners') return new Response(JSON.stringify((await activePartners(env)).map(p => ({ id: p.id, name: p.name, hosts: p.hosts }))), { headers: { 'content-type': 'application/json', 'Cache-Control': 'public, max-age=600', 'Access-Control-Allow-Origin': '*' } });
      if (u.pathname === '/dgo') return dealGo(env, u, request);
    }
    if ((request.method === 'GET' || request.method === 'HEAD') && env.ASSETS) {
      const r = await env.ASSETS.fetch(request);
      const h = new Headers(r.headers);
      h.set('X-Content-Type-Options', 'nosniff');
      h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
      h.set('X-Frame-Options', 'DENY');
      // round 12: browsers keep to HTTPS for this site for a year (no subdomains: the workers.dev address is Cloudflare's)
      h.set('Strict-Transport-Security', 'max-age=31536000');
      // no plugins (object/embed), no <base> hijack, forms only to this site; scripts stay as they are (the app is one file with inline script)
      h.set('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'");
      h.set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self), payment=()');
      if (/admin/.test(new URL(request.url).pathname)) { h.set('Cache-Control', 'no-store'); h.set('X-Robots-Tag', 'noindex, nofollow'); }
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
    }

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405, origin);
    if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: 'origin not allowed' }, 403, origin);
    const FEAT = { '/osm': 'osm', '/route': 'route', '/live': 'live', '/identify': 'identify', '/assist': 'assist', '/abroad2': 'abroad', '/branches': 'branches', '/watch': 'watch' };
    const fp = FEAT[new URL(request.url).pathname];
    if (fp && await isOff(env, fp)) return json({ error: 'off', feature: fp }, 503, origin);
    // AI features answer 'off' while the money lock is closed for AI (no call, no cost, a clear message in the app).
    if ((fp === 'identify' || fp === 'assist') && !moneyOpen(env, 'anthropic')) return json({ error: 'off', feature: fp, why: 'ai paused' }, 503, origin);
    // Round 17 (bot test): AI questions from one network: at most 375 a day, about a quarter of what the day's AI money covers (~1,500). A quarter, not less: Israeli mobile networks put many real users behind few addresses (CGNAT)
    // Round 18: the share per network applies only to NEW phones. A phone first seen before today (and not part of a bulk
    // burst of new phones from one network) is established: it is limited by its own daily quota, never by the network it
    // is on, so many real users behind one mobile carrier address are not blocked. New phones together may use at most
    // half of the day's AI answers, so established users always keep at least half.
    if ((fp === 'identify' || fp === 'assist') && env.DB) {
      let dev = ''; try { const bb = await request.clone().json(); dev = cleanDev(bb && bb.device) || ''; } catch {}
      let est = false; if (dev) { try { const r = await env.DB.prepare('SELECT first FROM devices WHERE device = ?').bind(await devCode(env, dev)).first(); est = !!(r && /^\d{4}-\d{2}-\d{2}$/.test(r.first) && r.first < today()); } catch {} }
      if (!est) {
        // Round 19: one network's new phones may use up to two thirds of the new-phones pool (500 of 750), up from 375: many new
        // users behind one mobile carrier address on a launch day get more answers, and new users on other networks still keep
        // 250. A bot network and a busy carrier look the same by address, so this is a balance, not a perfect answer.
        if (!(await netShare(env, 'ai', request.headers.get('CF-Connecting-IP'), 500))) return json({ error: 'busy', why: 'too many questions from new phones on your network today' }, 429, origin);
        if (!(await dayCeiling(env, 'ai~new', 750))) return json({ error: 'busy', why: 'new phones: try again tomorrow' }, 429, origin);
      }
    }
    if (new URL(request.url).pathname === '/admin') return chipiAdmin(env, request, origin);
    if (new URL(request.url).pathname === '/osm') return env.OSM_LIVE === '1' ? osmProxy(request, origin, ctx) : json({ error: 'off', why: 'map data comes from the daily extract' }, 503, origin);
    if (new URL(request.url).pathname === '/route') return chipiRoute(env, request, origin);
    // Notices (rights, takedown, wrong or old information) must reach the owner even when the AI key is missing.
    if (new URL(request.url).pathname === '/notice') return addNotice(env, request, origin);
    if (new URL(request.url).pathname === '/car') return carLookup(env, request, origin);
    // Round 15 (load test): a missing AI key used to break every free feature after this line (deals, rates, places, the right
    // to be forgotten). The owner is told to delete unused keys, so without the key only the AI features answer 'off'.
    if (!env.ANTHROPIC_API_KEY && /^\/(identify|assist)$/.test(new URL(request.url).pathname)) return json({ error: 'off', why: 'ai not set up' }, 503, origin);

    sampleReq(env);
    const path = new URL(request.url).pathname;
    if (path === '/feedback') return chipiFeedback(env, request, origin);
    if (path === '/pulse') return chipiPulse(env, request, origin);
    if (path === '/identify') return chipiIdentify(env, request, origin);
    if (path === '/live') return chipiLive(env, request, origin, ctx);
    if (path === '/branches') return chipiBranches(env, request, origin, ctx);
    if (path === '/abroad2') return chipiAbroad(env, request, origin, ctx);
    // The old /price and /abroad endpoints are closed: the app no longer uses them, and every AI call must pass the daily budget.
    if (path === '/quota') return json({ error: 'gone' }, 410, origin);   // old, unused by the app
    if (path === '/watch') return chipiWatch(env, request, origin);
    if (path === '/assist') return chipiAssist(env, request, origin);
    if (path === '/sub') return chipiSub(env, request, origin);
    if (path === '/history') return chipiHistory(env, request, origin);
    if (path === '/store') return chipiStore(env, request, origin);
    if (path === '/deals') return dealsNow(env, origin);
    if (path === '/fx') return fxAll(env, origin);
    if (path === '/geo') return geoLookup(env, request, origin);
    if (path === '/deal_flag') return dealFlag(env, request, origin);
    if (path === '/deal_code') return dealCode(env, request, origin);
    if (path === '/flag') return addFlag(env, request, origin);
    // Old crowd price reports (with the reporter's location): the app no longer uses them, so they are closed (code kept).
    if (path === '/report' || path === '/reports') return json({ error: 'gone' }, 410, origin);
    // The user's right to have their data deleted (Privacy Protection Law, section 14): everything the server keeps
    // under this phone's random ID is deleted. The phone deletes its own data itself.
    if (path === '/forget') return forgetDevice(env, request, origin);
    // Unknown address: nothing here. (The old photo endpoint lived here and skipped the daily budget.)
    return json({ error: 'not found' }, 404, origin);
  },
  // Daily job (see wrangler.toml): price alerts and old data clean-up.
  // Free plan limits (Cloudflare, Dec 2026): 100,000 requests a day, 100,000 database rows written a day.
  // Counted by sampling (1 in 20), so watching costs almost nothing. The owner is told at 70%, before anything stops.
  async scheduled(event, env, ctx) {
      MONEY_ENV = env;
      await dataReady();
      try { await freeTierWatch(env); } catch (e) { console.log('tier', e && e.message); }
      try { await portalSync(env); } catch (e) { console.log('portal', e && e.message); }
      try { await portalRecheck(env); } catch (e) { console.log('recheck', e && e.message); }
      try { await backupWatch(env); } catch (e) { console.log('backupwatch', e && e.message); }
      try { if (env.ADMITAD_CLIENT_ID && !(await isOff(env, 'src_admitad'))) await admitadStep(env); } catch (e) { console.log('admitad', e && e.message); }
      try { if (new Date().getUTCHours() === 6 && new Date().getUTCMinutes() < 15) await fxUpdate(env); } catch (e) { console.log('fx', e && e.message); }
      // Petrol: the Ministry publishes at the end of the month; check on days 1-6 of each month.
      try { const n = new Date(); if (n.getUTCDate() <= 6 && n.getUTCHours() === 7 && n.getUTCMinutes() < 15) await fuelUpdate(env); } catch (e) { console.log('fuel', e && e.message); }
    ctx.waitUntil((async () => {
      try { await recheckWatches(env); } catch (e) { console.log('watch', e && e.message); }
      try { await recheckSubs(env); } catch (e) { console.log('subs', e && e.message); }
      try { await noteSubCaps(env); } catch (e) { console.log('subcaps', e && e.message); }
      try { if (new Date().getUTCMinutes() < 15) await billGuard(env); } catch (e) { console.log('bill', e && e.message); }
      try { await termsWatch(env, false); } catch (e) { console.log('terms', e && e.message); }
      // keep as little as possible, for as short as possible: the device id only for 30 days (it is there for the limits),
      // contact details a year after the notice is closed, and the whole closed notice after two years
      try { await noticeTable(env); await env.DB.prepare("UPDATE notices SET contact = '' WHERE status != 'new' AND done_t < ? AND contact != ''").bind(Date.now() - 365 * 864e5).run();
        await env.DB.prepare("UPDATE notices SET device = '' WHERE t < ? AND device != ''").bind(Date.now() - 30 * 864e5).run();
        await env.DB.prepare("DELETE FROM notices WHERE status != 'new' AND done_t < ?").bind(Date.now() - 730 * 864e5).run(); } catch {}
      try { await env.DB.prepare('DELETE FROM prices WHERE t < ?').bind(Date.now() - 400 * 24 * 3600_000).run(); } catch {}
    })());
  },
};
export const __test = { cleanup, seen, backupWatch, portalRecheck, dropBlocked, isOff, devCode, moneyKind, moneyOpen, moneyState, resetFlags: () => { FLAGS = null; } };
