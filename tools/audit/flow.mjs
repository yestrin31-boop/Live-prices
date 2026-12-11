// Real use in the browser: pass the splash, visit every tab, run text searches (supermarket + electronics), axe on each screen.
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const BASE = 'https://live-prices.chipiapp1.workers.dev/';
const LOCAL = process.env.LOCAL, TAG = process.env.TAG || 'live', LANG = process.env.LNG || 'he';
const axe = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: LANG });
await ctx.addInitScript((l) => { try { const s = JSON.parse(localStorage.getItem('mh_set') || '{}'); s.lang = l; localStorage.setItem('mh_set', JSON.stringify(s)); localStorage.setItem('mh_onb', '1'); localStorage.setItem('mh_tourSeen', '1'); } catch (e) {} }, LANG);
const page = await ctx.newPage();
if (process.env.LOCAL) { await page.route(BASE, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.LOCAL) })); await page.route(/\/i18n-(en|ru|ar)\.js/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync('/home/claude/live-prices/' + new URL(r.request().url()).pathname.slice(1)) })); }
const errs = [], api = [];
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
page.on('pageerror', e => errs.push('PAGEERROR ' + String(e).slice(0, 200)));
page.on('response', r => { const u = r.url(); if (u.startsWith(BASE) && u !== BASE) api.push(r.status() + ' ' + u.replace(BASE, '/').slice(0, 60)); });
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForTimeout(1500);
const start = page.locator('button:visible', { hasText: /התחל|Start|Начать|ابدأ/ }).first();
if (await start.count()) { await start.click().catch(() => {}); await page.waitForTimeout(1200); }
await page.addScriptTag({ content: axe });
const A = async (name) => { const v = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(v => v.id + '(' + v.impact + ')x' + v.nodes.length + ' ' + v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | '))); await page.screenshot({ path: `shots/${TAG}_${LANG}_${name}.png` }); console.log('--', name, v.length ? '\n   ' + v.join('\n   ') : 'no WCAG violations'); };
await A('home');
for (const tab of ['scan', 'saved', 'tools', 'me']) { await page.evaluate(t => { try { go(t) } catch (e) { console.error('go ' + t + ' ' + e) } }, tab); await page.waitForTimeout(900); await A(tab); }
const searches = (process.env.QS || 'קוקה קולה 1.5 ליטר|קוקהקולה 1.5 ליטר|במבה 80 גרם|אוזניות Sony WH-1000XM5').split('|');
for (const q of searches) {
  await page.evaluate(() => { go('scan'); try { setMode('txt') } catch (e) {} }); await page.waitForTimeout(500);
  const t0 = Date.now();
  await page.evaluate(q => ask(q), q);
  let txt = '';
  for (let i = 0; i < 40; i++) { await page.waitForTimeout(500); txt = await page.evaluate(() => { const e = document.querySelector('#rs.on, #rs, .res.on'); return e ? e.innerText : ''; }); if (/₪/.test(txt) && !/מחפש|בודק|Searching/i.test(txt.slice(0, 80))) break; }
  console.log('== SEARCH', q, (Date.now() - t0) + 'ms', '\n   ' + txt.replace(/\s+/g, ' ').slice(0, 330));
  await page.screenshot({ path: `shots/${TAG}_${LANG}_q_${searches.indexOf(q)}.png` });
  await page.evaluate(() => { try { closeRes() } catch (e) {} });
}
console.log('console errors', [...new Set(errs)]); console.log('api', [...new Set(api)].join(' , '));
await browser.close();
