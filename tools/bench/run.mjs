import fs from 'fs';
const { spFind, spNorm } = await import('./sp.mjs?' + Date.now());
const Q = JSON.parse(fs.readFileSync(process.env.QIN || '/tmp/bench/queries.json'));
const res = {}; const t0 = Date.now(); const fails = [];
const same = (a, b) => spNorm(a).replace(/\s+/g, ' ').trim() === spNorm(b).replace(/\s+/g, ' ').trim();
for (const x of Q) {
  const r = res[x.kind] ||= { n: 0, ok: 0, none: 0, wrong: 0 };
  r.n++;
  const b = await spFind(x.q, null).catch(() => null);
  if (!b) { r.none++; fails.push(['none', x.kind, x.q, x.n]); }
  else if (b.code === x.c || same(b.n, x.n)) r.ok++;
  else {
    r.wrong++;
    // round 18: a separate, looser count. A wrong answer whose name holds every word of the query is another product that
    // fits what was typed ("לחם אחיד פרוס" → 750 g instead of 900 g): the query itself cannot tell them apart. Reported
    // beside the strict figure, never instead of it.
    const qt = spNorm(x.q).split(/\s+/).filter(Boolean), bn = ' ' + spNorm(b.n) + ' ';
    if (x.kind === 'short' && qt.length && qt.every(t => bn.includes(t))) r.amb = (r.amb || 0) + 1;
    // the same name written another way by another chain ("600 גר" / "600 גרם", "בשקית80" / "בשקית 80"): a different barcode
    const U = t => spNorm(t).replace(/(\d)\s*/g, '$1 ').replace(/\b(גרם|גר|ג)\b/g, 'ג').replace(/\b(מל|מ)\b/g, 'מל').replace(/[^א-תa-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    if (U(b.n) === U(x.n) || U(b.n).startsWith(U(x.n) + ' ') && /^\s*\d*\s*(ג|גרם|מל|ליטר|קג)?\s*$/.test(U(b.n).slice(U(x.n).length))) r.same = (r.same || 0) + 1;
    fails.push(['wrong', x.kind, x.q, x.n, '→', b.n]);
  }
}
let N = 0, OK = 0, W = 0;
for (const [k, r] of Object.entries(res)) { N += r.n; OK += r.ok; W += r.wrong; console.log(k.padEnd(7), 'n', r.n, 'found', (100 * r.ok / r.n).toFixed(1) + '%', 'none', r.none, 'wrong', r.wrong); }
const AMB = Object.values(res).reduce((a, r) => a + (r.amb || 0), 0), SAMEN = Object.values(res).reduce((a, r) => a + (r.same || 0), 0);
console.log('TOTAL', N, 'found', (100 * OK / N).toFixed(1) + '%', 'wrong', W, 'ms/query', ((Date.now() - t0) / N).toFixed(1));
console.log('SAME NAME, OTHER BARCODE (counted wrong above):', SAMEN, '→ strict + these:', (100 * (OK + SAMEN) / N).toFixed(1) + '%');
console.log('LOOSE (short queries answered with another product holding every typed word counted as fitting):', (100 * (OK + AMB) / N).toFixed(1) + '%', 'such answers', AMB);
fs.writeFileSync(process.argv[2] || '/tmp/bench/fails.json', JSON.stringify(fails, null, 0));
