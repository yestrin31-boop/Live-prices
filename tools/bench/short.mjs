// Short everyday searches (word + number), answer checked by hand: the found product must have every word and number.
const { spFind, spNorm } = await import('./sp.mjs?' + Date.now());
const Q = ['חלב 3%', 'חלב 1%', 'קוטג 5%', 'שמנת 15%', 'יוגורט 3%', 'במבה 80', 'ביסלי 70', 'קוקה קולה 1.5', 'פסטה 500', 'אורז 1 קג', 'קמח 1 קג', 'סוכר 1 קג', 'שמן קנולה 1 ליטר', 'ביצים L 12', 'נייר טואלט 32', 'מים 1.5', 'קפה 200', 'טחינה 500', 'חומוס 400', 'לחם אחיד', 'חלב 3% 1 ליטר', 'גבינה צהובה 28%', 'לבן 4.5%', 'מעדן 2%', 'שוקו 1 ליטר'];
let ok = 0, any = 0;
for (const q of Q) { const b = await spFind(q, null); const nn = spNorm((b ? b.n + ' ' + b.s : '')); const words = spNorm(q).replace(/%/g, '').split(/\s+/).filter(w => w.length > 1 || /\d/.test(w)); const all = b && words.every(w => nn.includes(w)); if (b) any++; if (all) ok++; console.log((all ? 'OK  ' : b ? 'PART' : 'NONE'), q, '→', b ? b.n + ' (' + Object.keys(b.c).length + ' רשתות)' : ''); }
console.log(`found ${any}/${Q.length}, with all words and numbers ${ok}/${Q.length}`);
