// Builds a fixed query set from real products (seeded, so before/after use the same queries).
import fs from 'fs';
// round 18: SEED and EXCLUDE (query files, comma-separated) build a fresh set of products never used before
let s = +(process.env.SEED || 12345); const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const all = [];
for (const f of fs.readdirSync((process.env.SPDATA||'/tmp/spdata/')+'p')) { const j = JSON.parse(fs.readFileSync((process.env.SPDATA||'/tmp/spdata/')+'p/' + f)); for (const [c, v] of Object.entries(j)) if (Object.keys(v.c).length >= 4 && /[א-ת]{3}/.test(v.n) && v.n.split(/\s+/).length >= 2 && !/^p\d\d$/.test(c)) all.push({ c, ...v }); }
all.sort((x, y) => x.c < y.c ? -1 : 1);
const EX = new Set(process.env.EXCLUDE ? process.env.EXCLUDE.split(',').flatMap(f => JSON.parse(fs.readFileSync(f)).map(x => x.c)) : []);
const pick = []; while (pick.length < 300) { const p = all[Math.floor(rnd() * all.length)]; if (!pick.includes(p) && !EX.has(p.c)) pick.push(p); }
const heb = 'אבגדהוזחטיכלמנסעפצקרשת';
const typo = (w) => { const i = 1 + Math.floor(rnd() * (w.length - 1)); const k = rnd(); if (k < 0.4) return w.slice(0, i) + w.slice(i + 1); if (k < 0.8) return w.slice(0, i) + heb[Math.floor(rnd() * heb.length)] + w.slice(i + 1); return w.slice(0, i - 1) + w[i] + w[i - 1] + w.slice(i + 1); };
const Q = [];
for (const p of pick) {
  const ws = p.n.split(/\s+/).filter(Boolean);
  Q.push({ kind: 'exact', q: p.n, c: p.c, n: p.n });
  Q.push({ kind: 'short', q: ws.slice(0, 3).join(' '), c: p.c, n: p.n });
  const hw = ws.map((w, i) => [w, i]).filter(([w]) => /^[א-ת]{4,}$/.test(w));
  if (hw.length) { const [w, i] = hw[Math.floor(rnd() * hw.length)]; const t = ws.slice(); t[i] = typo(w); Q.push({ kind: 'typo', q: t.join(' '), c: p.c, n: p.n }); }
  if (ws.length >= 2) { const i = Math.floor(rnd() * (ws.length - 1)); const t = ws.slice(); t.splice(i, 2, ws[i] + ws[i + 1]); Q.push({ kind: 'joined', q: t.join(' '), c: p.c, n: p.n }); }
  const hw2 = ws.filter(w => /^[א-ת]{3,}$/.test(w)); if (hw2.length) { const t = ws.map(w => w === hw2[0] ? 'ה' + w : w); Q.push({ kind: 'prefix', q: t.join(' '), c: p.c, n: p.n }); }
}
fs.writeFileSync(process.env.QOUT||'/tmp/bench/queries.json', JSON.stringify(Q));
console.log(Q.length, Object.entries(Q.reduce((m, x) => (m[x.kind] = (m[x.kind] || 0) + 1, m), {})));
