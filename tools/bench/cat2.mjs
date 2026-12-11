// Product-type recognition (CAT in index.html) on everyday non-grocery searches: 4 languages, slang, typos, partial names.
import fs from 'fs';
const html = fs.readFileSync(process.env.HTML, 'utf8');
const i = html.indexOf('const CAT=[['), j = html.indexOf(';\n', i);
const j2 = html.indexOf(')()', j) > 0 && html.slice(j, j + 40).includes('Checked before') ? html.indexOf('CAT.unshift(...L)})()', j) + 22 : j; const CAT = new Function(html.slice(i, j2) + ';return CAT;')();
const T = [
 ['גלקסי A55','סלולר'],['שיאומי רדמי נוט 13','סלולר'],['iphone 16 pro max','סלולר'],['телефон самсунг','סלולר'],['جوال سامسونج','סלולר'],['איפון 13 משומש','סלולר'],
 ['מחשב גיימינג','אלקטרוניקה'],['מסך מחשב 27','אלקטרוניקה'],['מקבוק פרו','אלקטרוניקה'],['אוזניות סוני','אלקטרוניקה'],['jbl רמקול','אלקטרוניקה'],['планшет самсунг','אלקטרוניקה'],['ساعة ذكية','אלקטרוניקה'],['steam deck','אלקטרוניקה'],
 ['מקרר סמסונג','מוצרי חשמל'],['שואב אבק אלחוטי','מוצרי חשמל'],['קומקום חשמלי','מוצרי חשמל'],['מייבש כביסה','מוצרי חשמל'],['кондиционер','מוצרי חשמל'],['ثلاجة','מוצרי חשמל'],['nespresso machine','מוצרי חשמל'],
 ['נעלי בית','הנעלה'],['מגפי גשם','הנעלה'],['adidas samba','הנעלה'],['туфли','הנעלה'],
 ['מעיל גשם','ביגוד'],['פיג׳מה','ביגוד'],['שמלה','ביגוד'],['платье','ביגוד'],
 ['ארון בגדים','ריהוט'],['מיטה זוגית','ריהוט'],['кровать','ריהוט'],['خزانة','ריהוט'],
 ['פאזל 1000','צעצועים'],['משחק קופסה','צעצועים'],['игрушки','צעצועים'],
 ['כדורגל','ספורט'],['מזרן יוגה','ספורט'],['гантели','ספורט'],
];
let ok = 0; const bad = [];
for (const [q, want] of T) { const c = CAT.find(x => x[0].test(q)); const got = c ? c[1] : 'כללי'; if (got === want) ok++; else bad.push(q + ' → ' + got + ' (צריך ' + want + ')'); }
console.log(`recognised ${ok}/${T.length}`); if (process.env.V) console.log(bad.join('\n'));
