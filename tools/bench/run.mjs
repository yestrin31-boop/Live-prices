import fs from 'fs';
const { spFind, spNorm } = await import('./sp.mjs?' + Date.now());
const Q = JSON.parse(fs.readFileSync('/tmp/bench/queries.json'));
const res = {}; const t0 = Date.now(); const fails = [];
const same = (a, b) => spNorm(a).replace(/\s+/g, ' ').trim() === spNorm(b).replace(/\s+/g, ' ').trim();
for (const x of Q) {
  const r = res[x.kind] ||= { n: 0, ok: 0, none: 0, wrong: 0 };
  r.n++;
  const b = await spFind(x.q, null).catch(() => null);
  if (!b) { r.none++; fails.push(['none', x.kind, x.q, x.n]); }
  else if (b.code === x.c || same(b.n, x.n)) r.ok++;
  else { r.wrong++; fails.push(['wrong', x.kind, x.q, x.n, '→', b.n]); }
}
let N = 0, OK = 0, W = 0;
for (const [k, r] of Object.entries(res)) { N += r.n; OK += r.ok; W += r.wrong; console.log(k.padEnd(7), 'n', r.n, 'found', (100 * r.ok / r.n).toFixed(1) + '%', 'none', r.none, 'wrong', r.wrong); }
console.log('TOTAL', N, 'found', (100 * OK / N).toFixed(1) + '%', 'wrong', W, 'ms/query', ((Date.now() - t0) / N).toFixed(1));
fs.writeFileSync(process.argv[2] || '/tmp/bench/fails.json', JSON.stringify(fails, null, 0));
