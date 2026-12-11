// Everyday supermarket searches as people type them in 4 languages (incl. typos and slang). Checked: the product found
// must contain the Hebrew words that the search means. Written by hand, 11.12.2026.
const { spFind, spNorm } = await import('./sp.mjs?' + Date.now());
const T = [
 ['молоко 1%','חלב 1'],['желтый сыр','גבינה צהובה'],['йогурт','יוגורט'],['вода 1.5','מים 1.5'],['печенье','עוגיות'],['курица','עוף'],['бананы','בננות'],['мед','דבש'],['малоко 3%','חלב 3'],['шоколат','שוקולד'],['мыло','סבון'],['шампунь','שמפו'],
 ['جبنة صفراء','גבינה צהובה'],['لبن','לבן'],['زبدة','חמאה'],['عسل','דבש'],['البطاطا','תפוחי אדמה'],['دجاج','עוף'],['شامبو','שמפו'],['صابون','סבון'],['عصير','מיץ'],['الحليب 1%','חלב 1'],['حليب ٣٪','חלב 3'],['جبنه بيضا','גבינה לבנה'],
 ['yogurt','יוגורט'],['butter','חמאה'],['honey','דבש'],['shampoo','שמפו'],['chicken breast','חזה עוף'],['salmon','סלמון'],['potatoes','תפוחי אדמה'],['milk 1%','חלב 1'],['choclate','שוקולד'],['tahina','טחינה'],['humus','חומוס'],['nescafe','נס קפה'],
 ['שוקו','שוקו'],['חלב סויה','חלב סויה'],['בייגלה','בייגלה'],['קוטג 9%','קוטג 9'],['פתיתים','פתיתים'],['מים מינרלים','מים'],['ביצים L','ביצים'],['שמן קנולה','שמן קנולה'],
];
let ok = 0; const byL = {}; const bad = [];
for (const [q, want] of T) {
  const L = /[а-я]/i.test(q) ? 'ru' : /[؀-ۿ]/.test(q) ? 'ar' : /[a-z]/i.test(q) ? 'en' : 'he';
  const b = await spFind(q, null).catch(() => null); const nn = spNorm(b ? b.n + ' ' + (b.s || '') : '');
  const good = !!b && spNorm(want).split(' ').every(w => nn.includes(w));
  (byL[L] ||= [0, 0])[1]++; if (good) { byL[L][0]++; ok++; } else bad.push(q + ' → ' + (b ? b.n : 'לא נמצא'));
}
console.log(Object.entries(byL).map(([l, [a, n]]) => `${l} ${a}/${n}`).join(' · '), `· total ${ok}/${T.length}`);
if (process.env.V) console.log(bad.join('\n'));
