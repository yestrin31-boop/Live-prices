// The full supermarket decision as the app makes it (spFind + the category guard), for every popular product name as a search,
// and for non-grocery searches. Counts popular products whose supermarket price would be hidden.
import fs from 'fs';
const html = fs.readFileSync(process.env.HTML, 'utf8');
const i = html.indexOf('const CAT=[['), j = html.indexOf(';\n', i);
const j2 = html.slice(j, j + 40).includes('Checked before') ? html.indexOf('CAT.unshift(...L)})()', j) + 22 : j;
const CAT = new Function(html.slice(i, j2) + ';return CAT;')();
const { spFind } = await import('./sp.mjs?' + Date.now());
const BLOCK = /^(סלולר|אלקטרוניקה|מוצרי חשמל|הנעלה|ביגוד|ריהוט|ספורט)$/;
const newGuard = !!process.env.NEW;
const decide = async (q) => { const c = CAT.find(x => x[0].test(q)); if (!newGuard && c && BLOCK.test(c[1])) return null; const b = await spFind(q, null).catch(() => null); if (!b) return null; if (newGuard && c && BLOCK.test(c[1]) && !c[0].test(b.n + ' ' + (b.m || ''))) return null; return b; };
const names = []; for (const f of fs.readdirSync('/tmp/spdata/p')) for (const v of Object.values(JSON.parse(fs.readFileSync('/tmp/spdata/p/' + f)))) if (Object.keys(v.c).length >= 8) { const c = CAT.find(x => x[0].test(v.n)); if (c && BLOCK.test(c[1])) names.push(v.n); }
let hidden = 0; for (const n of names) if (!(await decide(n))) hidden++;
const NG = ['מכונת קפה','מכונת קפה נספרסו','айфон 16','ايفون 16','סניקרס','שוופס לימונייד','קניידלך','פיניש למדיח','מיקרוגל','אוזניות','נעלי ריצה','מגבונים','סיר טיגון באוויר','מטען לאייפון'];
console.log('popular grocery names caught by a non-grocery category:', names.length, '· supermarket price hidden for', hidden);
for (const q of NG) { const b = await decide(q); console.log('  ', q.padEnd(20), '→', b ? b.n : '—'); }
