import fs from 'fs';
const { spFind } = await import('./sp.mjs?' + Date.now());
for (const q of process.argv.slice(2)) { const b = await spFind(q, null); console.log(q, '→', b && b.n, b && b.s, b && b._sc && b._sc.toFixed(2), b && Object.keys(b.c).length + ' chains'); }
