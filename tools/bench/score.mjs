// Search scorecard by category, free mode (no paid search): the 150 fixed products (tools/lists/fixed150.json).
// Four separate measures, as the owner asked (11.12.2026):
//  identified  = the app knows what kind of product it is (CAT pattern) or found the exact product in the supermarket files
//  verified    = a price from an official source: the supermarket price-transparency files (the only verified source on in free mode)
//  compared    = that price exists in 2 or more chains
//  total cost  = the full price to pay is known (shelf price in a store: no shipping); online/abroad shipping is not known in free mode
// A supermarket hit counts only if the found product shares a real word with the query (otherwise it is a wrong match).
import fs from 'fs';
const html = fs.readFileSync(process.env.HTML, 'utf8');
const i = html.indexOf('const CAT=[['), j = html.indexOf('CAT.unshift(...L)})()', i) + 22;
const CAT = new Function(html.slice(i, j) + ';return CAT;')();
const { spFind, spNorm } = await import('./sp.mjs?' + Date.now());
const L = JSON.parse(fs.readFileSync(new URL('../lists/fixed150.json', import.meta.url)));
const words = s => (spNorm ? spNorm(s) : s.toLowerCase()).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3 && !/^\d+$/.test(w));
const rows = []; let T = { n: 0, id: 0, ver: 0, cmp: 0, tot: 0, wrong: 0 };
for (const [cat, items] of Object.entries(L)) {
  const r = { cat, n: 0, id: 0, ver: 0, cmp: 0, tot: 0, wrong: 0 };
  for (const q of items) {
    r.n++;
    const c = CAT.find(x => x[0].test(q));
    let b = null; try { b = await spFind(q, null); } catch {}
    const ok = b && words(q).some(w => words(b.n + ' ' + (b.m || '')).includes(w));
    if (b && !ok) r.wrong++;
    const chains = ok ? Object.keys(b.c || {}).length : 0;
    if (c || ok) r.id++;
    if (ok) { r.ver++; r.tot++; }
    if (chains >= 2) r.cmp++;
  }
  rows.push(r); for (const k in T) T[k] += r[k];
}
const pct = (a, n) => Math.round(a / n * 100) + '%';
console.log('קטגוריה | זוהה | מחיר מאומת | השוואה (2+ רשתות) | עלות כוללת | התאמה שגויה שנחסמה');
for (const r of rows.concat([Object.assign({ cat: 'סה״כ' }, T)])) console.log([r.cat, pct(r.id, r.n), pct(r.ver, r.n), pct(r.cmp, r.n), pct(r.tot, r.n), r.wrong].join(' | '));
