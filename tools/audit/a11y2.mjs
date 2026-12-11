import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const BASE = 'https://live-prices.chipiapp1.workers.dev/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const open = async (vp, z) => { const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 }); await ctx.addInitScript(() => { localStorage.setItem('mh_onb', '1'); localStorage.setItem('mh_tourSeen', '1'); });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  if (process.env.LOCAL) await p.route(BASE, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.LOCAL) }));
  await p.goto(BASE); await p.waitForTimeout(1500); const st = p.locator('button:visible', { hasText: /התחל/ }).first(); if (await st.count()) { await st.click().catch(() => {}); await p.waitForTimeout(800); }
  if (z) { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 }); await p.evaluate(z => { document.body.style.zoom = z }, z); } return [ctx, p]; };
{ const [ctx, p] = await open({ width: 1280, height: 800 });
  console.log('unnamed buttons:', await p.evaluate(() => [...document.querySelectorAll('button')].filter(e => e.getBoundingClientRect().width && !(e.getAttribute('aria-label') || e.innerText.trim() || e.title)).map(e => e.outerHTML.slice(0, 160))));
  await ctx.close(); }
for (const [nm, vp, z] of [['320px', { width: 320, height: 568 }, 0], ['200% on 640px (=320 CSS px, WCAG reflow)', { width: 640, height: 900 }, 2]]) {
  const [ctx, p] = await open(vp, z);
  for (const t of ['scan', 'tools', 'me']) { await p.evaluate(t => go(t), t); await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const W = document.documentElement.clientWidth / (parseFloat(document.body.style.zoom) || 1); return { hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2, over: [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > W + 2 && getComputedStyle(e).position !== 'fixed' && e.offsetParent; }).slice(0, 6).map(e => e.tagName + '.' + (e.className || '').toString().slice(0, 20) + ' "' + (e.innerText || '').trim().slice(0, 20) + '" r=' + Math.round(e.getBoundingClientRect().right)) }; });
    console.log(nm, t, JSON.stringify(r)); }
  await ctx.close(); }
await b.close();
