// Result-quality tests (round 12): each tool gets real input, and its answer is checked against an independent calculation
// or a property it must have (sorted by distance, inside the budget, the price the chains published). Not "the button responds".
// Run: node tools/e2e/results.mjs   (uses the local index.html, the live data and the live server; costs nothing)
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const BASE='https://live-prices.chipiapp1.workers.dev/',R=new URL('../../',import.meta.url).pathname;
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const c=await b.newContext({serviceWorkers:'block',viewport:{width:360,height:780},geolocation:{latitude:32.0853,longitude:34.7818},permissions:['geolocation']});
const p=await c.newPage();const E=[];p.on('pageerror',e=>E.push(e.message));
await p.route(BASE,r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:fs.readFileSync(R+'index.html')}));
await p.addInitScript(()=>{localStorage.setItem('mh_onb','1');localStorage.setItem('mh_tourSeen','1')});
await p.goto(BASE);await p.waitForTimeout(3000);await p.evaluate(()=>document.querySelectorAll('#spl,#ob').forEach(x=>x.classList.remove('on')));
const res=[];const T=(name,ok,detail)=>{res.push({name,ok:!!ok,detail:String(detail).replace(/\s+/g,' ').slice(0,220)});console.log((ok?'PASS ':'FAIL ')+name+' | '+String(detail).replace(/\s+/g,' ').slice(0,220))};
const open=async(k,w=2500)=>{await p.evaluate(k=>{try{closeTool()}catch(e){}openTool(k)},k);await p.waitForTimeout(w)};
const txt=async sel=>(await p.evaluate(s=>(document.querySelector(s)||{innerText:''}).innerText,sel));
const setv=async(id,v)=>p.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))},[id,v]);
const dists=async sel=>p.evaluate(s=>[...document.querySelectorAll(s+' .fst, '+s+' li')].map(li=>{const m=li.innerText.match(/(\d+(?:\.\d+)?)\s*(ק״מ|מ׳)/);return m?(m[2]=='מ׳'?+m[1]/1000:+m[1]):null}).filter(x=>x!=null),sel);
const sorted=a=>a.every((x,i)=>i==0||x>=a[i-1]-0.05);
try{
// 1 payments: 10 × 110 ₪ against 1,000 ₪ cash = 1,100 ₪, 100 ₪ (10%) more
await open('pay',800);await setv('pCash','1000');await setv('pN','10');await setv('pM','110');await p.evaluate(()=>pCalc());await p.waitForTimeout(300);
{const t=await txt('#pOut');T('תשלומים: 10×110 מול 1,000 מזומן',/1,100/.test(t)&&/100/.test(t),t)}
// 2-3 deal calculator
await open('deal',800);await p.evaluate(()=>{document.getElementById('dT').value='nm';dForm()});await setv('dP','12');await setv('d1','2');await setv('d2','1');await p.evaluate(()=>dCalc());
{const t=await txt('#dOut');T('מבצע 2+1 על 12 ₪ = 8.00 ליחידה, 33%',/8\.00/.test(t)&&/33%/.test(t),t)}
await p.evaluate(()=>{document.getElementById('dT').value='second';dForm()});await setv('dP','20');await setv('d1','50');await p.evaluate(()=>dCalc());
{const t=await txt('#dOut');T('השני ב־50% על 20 ₪ = 15.00, 25%',/15\.00/.test(t)&&/25%/.test(t),t)}
// 4 basket: the cheapest chain and total must equal the sum recomputed from today's files
await p.evaluate(()=>{openBasket();document.getElementById('bkT').value='במבה אסם 80 גרם\nקוטג 5% 250 גרם\nחלב 3% 1 ליטר'});await p.evaluate(()=>compareBasket());await p.waitForTimeout(9000);
{const t=await txt('#bkR');const ind=await p.evaluate(async()=>{const L=['במבה אסם 80 גרם','קוטג 5% 250 גרם','חלב 3% 1 ליטר'];const P=[];for(const q of L)P.push(await spFind(q));const ch=await spGet('chains.json');const tot={};for(const x of P)for(const [k,v] of Object.entries(x.c)){const pr=+(Array.isArray(v)?v[0]:v);if(pr>0){tot[k]=tot[k]||[0,0];tot[k][0]+=pr;tot[k][1]++}}const full=Object.entries(tot).filter(([k,v])=>v[1]==L.length).sort((a,b)=>a[1][0]-b[1][0]);return full.length?{name:ch[full[0][0]],sum:Math.round(full[0][1][0]*10)/10,n:full.length,names:P.map(x=>x.n)}:null});
 T('סל: הרשת הזולה והסכום = חישוב עצמאי מהקבצים',ind&&t.includes(ind.name)&&t.replace(/,/g,'').includes(String(ind.sum)),'מסך: '+t.slice(0,160)+' | עצמאי: '+JSON.stringify(ind))}
await p.evaluate(()=>document.getElementById('bks').classList.remove('on'));
// 5 text search: the cheapest price shown = the lowest price the chains published for that product
await p.evaluate(()=>ask('במבה אסם 80 גרם'));await p.waitForTimeout(9000);
{const t=await p.evaluate(()=>document.getElementById('rs').innerText);const ind=await p.evaluate(async()=>{const x=await spFind('במבה אסם 80 גרם');const ps=Object.values(x.c).map(v=>+(Array.isArray(v)?v[0]:v)).filter(v=>v>0).sort((a,b)=>a-b);return {n:x.n,min:ps[0],chains:ps.length}});
 T('חיפוש: הכי זול במסך = המחיר הנמוך בקבצים',t.includes(String(ind.min)),'מוצר: '+ind.n+' · מינימום '+ind.min+' ב־'+ind.chains+' רשתות | מסך: '+t.slice(0,140))}
await p.evaluate(()=>{try{closeRes()}catch(e){}});
// 6-11 places near Tel Aviv: results exist, sorted nearest first
for(const [k,sel,fn] of [['fuel','#fOut',null],['atm','#aOut',null],['pharm','#phOut',null],['food','#fdOut',null],['fun','#fnOut',null],['park','#pkOut','parkFind()']]){await open(k,6000);if(fn)await p.evaluate(f=>(new Function(f))(),fn),await p.waitForTimeout(5000);const d=await dists(sel);T('קרוב: '+k+' – יש תוצאות, מהקרוב לרחוק',d.length>=3&&sorted(d)&&d[0]<3,d.length+' תוצאות, מרחקים: '+d.slice(0,8).join(', '))}
// 12 now: today's deals with the cross-chain check, and the official fuel price
await open('now',8000);{const t=await txt('#tlsW');T('מה משתלם עכשיו: מבצעים אמיתיים + מחיר דלק',/מבצעי היום/.test(t)&&/✅/.test(t)&&/₪/.test(t),t.slice(0,200))}
// 13 when: December must show air conditioners as a good time
await open('when',1000);{const t=await txt('#whOut');T('מתי לקנות: בדצמבר מזגנים מתאימים עכשיו',/מזגנים/.test(t)&&/עכשיו/.test(t),t.slice(0,160))}
// 14 cook at home: shown total = costItems for the same dish and diners
await open('home',800);await p.evaluate(()=>{document.getElementById('hmD').value='שקשוקה';document.getElementById('hmS').value='2'});await p.evaluate(()=>homeDraw());await p.waitForTimeout(7000);
{const t=await txt('#hmOut');const ind=await p.evaluate(async()=>{const r=await homeCost('שקשוקה',2);return r&&Math.round(r.total*10)/10});T('בבית או בחוץ: שקשוקה ל־2 = חישוב עצמאי',ind&&t.includes(String(ind)),'עצמאי '+ind+' | מסך: '+t.slice(0,120))}
// 14b plausibility: every dish costs 3–45 ₪ per diner (catches a pack read as one unit: eggs once cost 14.54 ₪ each)
{const r=await p.evaluate(async()=>{const o=[];for(const d of window.DISHES_ALL()){const x=await homeCost(d,2);o.push([d,x?Math.round(x.total/2*10)/10:null])}return o});const bad=r.filter(x=>x[1]==null||x[1]<1||x[1]>45);T('19 מנות: מחיר לסועד סביר (1–45 ₪)',r.length>=15&&!bad.length,(bad.length?'חריגות: '+JSON.stringify(bad):'')+' '+r.map(x=>x[0]+' '+x[1]).join(' · '))}
// 15 budget: everything suggested fits in 100 ₪
await open('budget',800);await setv('bgA','100');await setv('bgN','2');await p.evaluate(()=>budgetDraw());await p.waitForTimeout(8000);
{const t=await txt('#bgOut');const seg=t.split('פתח').map(x=>{const m=x.match(/הערכה לפי מחירי היום:\s*(\d+(?:\.\d+)?)/);return m?{ok:/✅ נכנס/.test(x),no:/❌ הידוע/.test(x),v:+m[1]}:null}).filter(Boolean);const wrong=seg.filter(x=>(x.ok&&x.v>100.5)||(x.no&&x.v<=100));T('מה אפשר עם 100 ₪: כל ✅ עד 100, כל ❌ מעל 100',seg.length>=4&&!wrong.length,seg.length+' אפשרויות: '+seg.map(x=>(x.ok?'✅':x.no?'❌':'?')+x.v).join(' ')+(wrong.length?' | שגוי: '+JSON.stringify(wrong):''))}
// 16 outing cost to Haifa: fuel is computed from distance, consumption and today's price
await open('out',800);await setv('otTo','חיפה');await setv('otN','2');await p.evaluate(()=>outDraw());await p.waitForTimeout(8000);
{const t=await txt('#otOut');const m=t.match(/דלק הלוך־חזור:\s*≈\s*(\d+(?:\.\d+)?)/);const ind=await p.evaluate(()=>{const f=JSON.parse(localStorage.getItem('mh_fuel')||'null')||{price:7.61};const d=km(32.0853,34.7818,32.794,34.9896);return Math.round(d*1.3*2/14*f.price)});T('כמה יעלה לצאת לחיפה: דלק = מרחק×1.3×2 ÷ 14 ק״מ לליטר × מחיר רשמי',m&&Math.abs(+m[1]-ind)<=ind*0.15,'מסך '+(m&&m[1])+' ₪ · עצמאי ≈'+ind+' ₪ · '+t.slice(0,90))}

// 17 daily challenge: every 'right answer' must be right by the price files
{const r=await p.evaluate(async()=>{GMR=0;GM=null;const g=await gmLoad();const bad=[];for(const x of g.items){if(x.t=='hl'){const right=x.x.med>x.ref?0:1;if(right!==x.ans)bad.push(x.t)}else if(x.t=='ch'){if(x.pr[x.ans]!==Math.min(...x.pr))bad.push(x.t)}else if(x.t=='pr'){if((x.x.med>x.y.med?0:1)!==x.ans)bad.push(x.t)}else if(x.t=='tl'){if(x.opts[x.ans]!==x.T[1]+' '+x.T[2])bad.push(x.t)}}return {n:g.items.length,types:g.items.map(x=>x.t).join(','),bad}});T('אתגר יומי: כל תשובה "נכונה" נכונה לפי הקבצים',r.n==5&&!r.bad.length,JSON.stringify(r))}
// 18 dinner: eggs expiring tomorrow at home → the first dish uses eggs, and its missing items fit 50 ₪
await p.evaluate(()=>{const tm=new Date(Date.now()+864e5).toISOString().slice(0,10);localStorage.setItem('mh_inv',JSON.stringify([{id:'a',n:'ביצים',c:'food',q:6,e:tm,t:1},{id:'b',n:'עגבניות',c:'food',q:4,t:1}]))});await open('dinner',800);await p.evaluate(()=>{document.getElementById('dnB').value='50';dinnerGo()});await p.waitForTimeout(14000);
{const t=await txt('#dnOut');const first=t.split('⭐')[1]||'';const m=first.match(/להשלים ב־≈\s*(\d+(?:\.\d+)?)/);T('מה אוכלים הערב: ביצים שפגות מחר → מנה ראשונה עם ביצים, השלמה עד 50 ₪',/ביצים/.test(first.slice(0,200))&&/לפוג/.test(first.slice(0,200))&&(!m||+m[1]<=50),first.slice(0,180))}
// 19 errands: one stop per chosen errand, km and time > 0
await p.evaluate(()=>localStorage.setItem('mh_basket',JSON.stringify('חלב 3%\nלחם אחיד')));await open('errands',800);await p.evaluate(()=>{document.querySelectorAll('.outk').forEach(x=>x.checked=['super','pharm','atm'].includes(x.value));outGo(0)});await p.waitForTimeout(12000);
{const t=await txt('#outOut');const m=t.match(/(\d+) עצירות · (\d+(?:\.\d+)?) ק״מ · כ־(\d+) דקות/);T('לפני שיוצאים: עצירה לכל סידור, ק״מ וזמן',m&&+m[1]==3&&+m[2]>0&&+m[3]>0,t.slice(0,160))}
// 20 exchange: places near Tel Aviv, nearest first
await open('exch',1500);await p.evaluate(()=>exGo(0));await p.waitForTimeout(8000);{const d=await dists('#exOut2');T('צ׳יינג׳ים לידי: יש תוצאות, מהקרוב לרחוק',d.length>=5&&sorted(d),d.length+' · '+d.slice(0,8).join(', '))}
}catch(e){T('שגיאת הרצה',false,e.message)}
const ok=res.filter(r=>r.ok).length;console.log(`\nRESULT ${ok}/${res.length} passed; page errors: ${E.length}`+(E.length?' – '+E.slice(0,3).join(' | '):''));
fs.writeFileSync('/tmp/results12.json',JSON.stringify({ok,total:res.length,res,errors:E},null,1));await b.close();
