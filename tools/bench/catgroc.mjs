import fs from 'fs';
const html = fs.readFileSync(process.env.HTML, 'utf8');
const i = html.indexOf('const CAT=[['), j = html.indexOf(';\n', i);
const j2 = html.slice(j, j + 40).includes('Checked before') ? html.indexOf('CAT.unshift(...L)})()', j) + 22 : j;
const CAT = new Function(html.slice(i, j2) + ';return CAT;')();
const BLOCK = /^(סלולר|אלקטרוניקה|מוצרי חשמל|הנעלה|ביגוד|ריהוט|ספורט)$/;
let n = 0, blocked = 0; const ex = {};
for (const f of fs.readdirSync('/tmp/spdata/p')) for (const v of Object.values(JSON.parse(fs.readFileSync('/tmp/spdata/p/' + f)))) {
  if (Object.keys(v.c).length < 8) continue; n++;
  const c = CAT.find(x => x[0].test(v.n)); if (c && BLOCK.test(c[1])) { blocked++; (ex[c[1]] ||= []).push(v.n); } }
console.log('popular supermarket products', n, 'classified as non-grocery (supermarket price hidden)', blocked);
for (const [k, l] of Object.entries(ex)) console.log(' ', k, l.length, '·', l.slice(0, 12).join(' | '));
