// Real barcode scan: pick an image from the "gallery" as a phone would, and read what the app shows.
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const BASE = 'https://live-prices.chipiapp1.workers.dev/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true });
await ctx.addInitScript(() => { localStorage.setItem('mh_onb', '1'); localStorage.setItem('mh_tourSeen', '1'); });
const p = await ctx.newPage(); const logs = []; p.setDefaultTimeout(20000); p.on('dialog', d => { logs.push('DIALOG ' + d.message().slice(0, 100)); d.dismiss(); });
p.on('console', m => { if (m.type() === 'error') logs.push(m.text().slice(0, 120)); });
p.on('request', r => { if (/jsdelivr|barcode/.test(r.url())) logs.push('REQ ' + r.url().slice(0, 90)); });
if (process.env.LOCAL) await p.route(BASE, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.LOCAL) })); p.on('crash', () => console.log('PAGE CRASHED')); await p.goto(BASE); await p.waitForTimeout(1500); { const st = p.locator('button:visible', { hasText: /התחל/ }).first(); if (await st.count()) { await st.click().catch(() => {}); await p.waitForTimeout(1000); } }
console.log('native BarcodeDetector:', await p.evaluate(() => 'BarcodeDetector' in window));
for (const f of process.argv.slice(2)) {
  await p.evaluate(() => { go('scan'); try { setMode('bar') } catch (e) {} }); await p.waitForTimeout(500);
  const t0 = Date.now();
  await p.setInputFiles('#gal', f);
  let txt = '';
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(250); txt = await p.evaluate(() => ((document.querySelector('#rs') || {}).innerText || '') + ' ' + ((document.querySelector('#toast') || {}).innerText || '')); if (/₪|לא מצאנו|לא זוהה|לא הצלחתי|לא נמצא|מחיר מאומת|מושהות|זמנית/.test(txt)) break; }
  console.log(f.split('/').pop(), (Date.now() - t0) + 'ms', '→', txt.replace(/\s+/g, ' ').slice(0, 220));
  await p.evaluate(() => { try { closeRes() } catch (e) {} });
}
console.log([...new Set(logs)].slice(0, 6).join('\n'));
await b.close();
