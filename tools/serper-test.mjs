// One-off quality test of Serper (Google Shopping results) on Chipi's two fixed product samples.
// Runs only by hand from GitHub Actions (workflow "Serper test"), with the owner's key in the secret SERPER_KEY.
// Uses the free trial credits only: 2 lists = 210 products, 1 query each (Serper gives 2,500 free queries once).
// Scoring uses exactly the live engine's rule (storeMatch from worker.js) and keeps Israeli stores only,
// so the numbers are comparable with the engine's own tests (12% exact, 8% in 2+ stores on 210 products).
import fs from 'fs';
const KEY = process.env.SERPER_KEY;
if (!KEY) { console.log('No SERPER_KEY secret: nothing was run and nothing was charged.'); process.exit(0); }
const src = fs.readFileSync(new URL('../worker/worker.js', import.meta.url), 'utf8');
const w = await import('data:text/javascript,' + encodeURIComponent(src + '\nexport { storeMatch, SERPER_FOREIGN };'));
const MAX = Number(process.env.MAX_QUERIES || 220);   // hard stop, well under the free 2,500
const ALL = { fixed150: 'lists/fixed150.json', holdout60: 'lists/holdout60.json', round2_64: 'lists/round2_64.json', probe10: 'lists/probe10.json', phrasing20: 'lists/phrasing20.json' };
const lists = Object.fromEntries((process.env.LISTS || 'fixed150,holdout60').split(',').map(x => x.trim()).filter(x => ALL[x]).map(x => [x, ALL[x]]));
const ils = (s) => { const m = String(s || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/); return m && /₪|ILS|ש"ח|NIS/.test(String(s)) ? Number(m[1]) : 0; };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
let used = 0; const out = [];
for (const [name, file] of Object.entries(lists)) {
  const L = JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
  for (const [cat, items] of Object.entries(L)) for (const it of items) {
    // An item is a search, or {q, score, hl, gl, location} to try other search settings (score: the product name the rows are judged against).
    const q = typeof it === 'string' ? it : it.q, score = (typeof it === 'object' && it.score) || q;
    const body = { q, gl: 'il', hl: 'iw' };   // the same settings as the live engine (no 'location': see the 10.12.2026 test) if (typeof it === 'object') { for (const k of ['hl', 'gl', 'location']) if (k in it) { if (it[k] === null) delete body[k]; else body[k] = it[k]; } }
    if (used >= MAX) break;
    used++; const t0 = Date.now(); let j = null, err = '';
    try {
      const r = await fetch('https://google.serper.dev/shopping', { method: 'POST', headers: { 'X-API-KEY': KEY, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      if (r.status === 402 || r.status === 403) { console.log('Serper refused (' + r.status + '): stopping. No paid use.'); process.exit(0); }
      j = await r.json();
    } catch (e) { err = String(e.message || e); }
    const ms = Date.now() - t0;
    const rows = ((j && j.shopping) || []).map(s => ({ title: s.title, price: ils(s.price), store: s.source || host(s.link), link: s.link }));
    const israeli = rows.filter(x => x.price > 0 && !w.SERPER_FOREIGN.test(x.store) && !w.SERPER_FOREIGN.test(String(x.link)));
    const m = israeli.map(x => { const r = w.storeMatch(score, '', x.title); return { ...x, m: r ? (r.exact ? 'exact' : 'similar') : 'false' }; });
    const exact = m.filter(x => x.m === 'exact');
    // Price sanity: an exact offer under half or over double the product's median is counted as doubtful.
    const ps = exact.map(x => x.price).sort((a, b) => a - b), med = ps.length ? ps[Math.floor(ps.length / 2)] : 0;
    const sane = exact.filter(x => x.price >= med / 2 && x.price <= med * 2);
    const stores = new Set(sane.map(x => x.store.toLowerCase()));
    out.push({ list: name, cat, q, ms, err, all: rows.length, ils: israeli.length, exact: exact.length, doubtful: exact.length - sane.length, stores: stores.size, min: ps[0] || 0, med, sample: sane.slice(0, 4).map(x => [x.store, x.price, x.title]), rows: m.map(x => [x.store, x.price, x.m, x.title]) });
    await new Promise(r => setTimeout(r, 300));
  }
}
fs.writeFileSync('serper-results.json', JSON.stringify(out, null, 1));
// Summary per category and overall.
const sum = (a) => ({ n: a.length, any: a.filter(x => x.ils > 0).length, exact: a.filter(x => x.exact > 0).length, two: a.filter(x => x.stores >= 2).length, doubtful: a.reduce((s, x) => s + x.doubtful, 0), stores: a.reduce((s, x) => s + x.stores, 0), ms: a.map(x => x.ms).sort((p, q) => p - q)[Math.floor(a.length / 2)] || 0 });
const pct = (k, n) => n ? Math.round(100 * k / n) + '%' : '-';
const lines = ['| list | category | products | any ILS price | exact | exact in 2+ stores | doubtful prices | stores found | median ms |', '|---|---|---|---|---|---|---|---|---|'];
for (const list of Object.keys(lists)) {
  const cats = [...new Set(out.filter(x => x.list === list).map(x => x.cat))];
  for (const c of cats) { const s = sum(out.filter(x => x.list === list && x.cat === c)); lines.push(`| ${list} | ${c} | ${s.n} | ${s.any} | ${s.exact} (${pct(s.exact, s.n)}) | ${s.two} (${pct(s.two, s.n)}) | ${s.doubtful} | ${s.stores} | ${s.ms} |`); }
  const s = sum(out.filter(x => x.list === list)); lines.push(`| ${list} | **total** | ${s.n} | ${s.any} | ${s.exact} (${pct(s.exact, s.n)}) | ${s.two} (${pct(s.two, s.n)}) | ${s.doubtful} | ${s.stores} | ${s.ms} |`);
}
const t = sum(out);
lines.push('', `Queries used: ${used} (free trial). At the paid rate of $1 per 1,000: cost per product with an exact price = $${t.exact ? (used / 1000 / t.exact).toFixed(4) : '-'}; per product in 2+ stores = $${t.two ? (used / 1000 / t.two).toFixed(4) : '-'}.`);
fs.writeFileSync('serper-summary.md', lines.join('\n') + '\n');
console.log(lines.join('\n'));
