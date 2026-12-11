import fs from 'fs';
const { spFind } = await import('./sp.mjs?' + Date.now());
const L = JSON.parse(fs.readFileSync('/home/claude/live-prices/tools/lists/fixed150.json'));
const qs = ['айфон 16','ايفون 16','телевизор самсунг 55','كنبة','кроссовки найк','سماعات سوني','16','PS5','מקלדת 2'].concat(Object.values(L).flat()).concat(Object.values(JSON.parse(fs.readFileSync('/home/claude/live-prices/tools/lists/round2_64.json'))).flat());
let hit = 0; const out = [];
for (const q of qs) { const b = await spFind(q, null).catch(() => null); if (b) { hit++; out.push(q + ' → ' + b.n); } }
console.log('non-grocery queries', qs.length, 'returned a supermarket product', hit); console.log(out.join('\n'));
