import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const BASE = 'https://live-prices.chipiapp1.workers.dev/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const open = async (vp, extra) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addInitScript((x) => { localStorage.setItem('mh_onb', '1'); localStorage.setItem('mh_tourSeen', '1'); if (x) localStorage.setItem('mh_set', JSON.stringify(x)); }, extra || null);
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  if (process.env.LOCAL) await p.route(BASE, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.LOCAL) }));
  await p.goto(BASE); await p.waitForTimeout(1500); const st = p.locator('button:visible', { hasText: /התחל/ }).first(); if (await st.count()) { await st.click().catch(() => {}); await p.waitForTimeout(800); } return [ctx, p]; };
// 1. keyboard: Tab 60 times on the home screen
{ const [ctx, p] = await open({ width: 1280, height: 800 });
  const seen = []; for (let i = 0; i < 60; i++) { await p.keyboard.press('Tab'); seen.push(await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
    const name = (e.getAttribute('aria-label') || e.innerText || e.value || e.getAttribute('title') || e.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return { tag: e.tagName, id: e.id, name, ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 || cs.boxShadow !== 'none', vis: r.width > 0 && r.height > 0 && r.bottom > 0 }; })); }
  const L = seen.filter(Boolean); const uniq = [...new Map(L.map(x => [x.tag + x.id + x.name, x])).values()];
  console.log('KEYBOARD: distinct stops', uniq.length, '· no name', uniq.filter(x => !x.name).length, '· no visible focus ring', uniq.filter(x => !x.ring).length, '· off-screen/hidden focus', uniq.filter(x => !x.vis).length);
  console.log('  first stops:', uniq.slice(0, 12).map(x => x.name || ('[' + x.tag + '#' + x.id + ']')).join(' › '));
  console.log('  no ring:', uniq.filter(x => !x.ring).slice(0, 8).map(x => x.name || x.tag + '#' + x.id).join(' | '));
  console.log('  hidden focus:', uniq.filter(x => !x.vis).slice(0, 8).map(x => x.name || x.tag + '#' + x.id).join(' | '));
  // 2. what a screen reader announces: controls without an accessible name, images without alt
  const ax = await p.evaluate(() => { const out = { unnamed: [], imgs: 0, headings: [] }; for (const e of document.querySelectorAll('button,a[href],input,select,textarea,[role=button]')) { const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
      const lab = e.id && document.querySelector('label[for="' + e.id + '"]'); const n = (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (lab && lab.innerText) || e.innerText || e.getAttribute('title') || e.getAttribute('alt') || (e.tagName == 'INPUT' && e.placeholder) || '').trim();
      if (!n || /^[^\p{L}\p{N}]+$/u.test(n)) out.unnamed.push(e.tagName + (e.id ? '#' + e.id : '') + ' "' + (e.innerText || '').trim().slice(0, 6) + '"'); }
    out.imgs = [...document.querySelectorAll('img')].filter(i => i.getBoundingClientRect().width && !i.hasAttribute('alt')).length;
    out.headings = [...document.querySelectorAll('h1,h2,h3')].filter(h => h.getBoundingClientRect().width).map(h => h.tagName + ':' + h.innerText.trim().slice(0, 25)); return out; });
  console.log('SCREEN READER: visible controls named only by an emoji or nothing:', ax.unnamed.length, ax.unnamed.slice(0, 10).join(', '), '· images without alt:', ax.imgs);
  console.log('  headings:', ax.headings.slice(0, 8).join(' | '));
  await ctx.close(); }
// 3. small old phone 320px, and 200% text
for (const [nm, vp, set, zoom] of [['320px', { width: 320, height: 568 }, null, 1], ['big text setting', { width: 360, height: 740 }, { big: 1 }, 1], ['200% browser text', { width: 360, height: 740 }, null, 2]]) {
  const [ctx, p] = await open(vp, set);
  if (zoom > 1) await p.evaluate(z => { document.documentElement.style.fontSize = (z * 100) + '%'; document.body.style.zoom = z; }, zoom);
  for (const t of ['scan', 'tools', 'me']) { await p.evaluate(t => go(t), t); await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const W = document.documentElement.clientWidth; const over = [...document.querySelectorAll('button,a,p,h1,h2,label,span,b,small')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 2 || r.left < -2) && getComputedStyle(e).position !== 'fixed'; }).length;
      const cut = [...document.querySelectorAll('button,a,label')].filter(e => e.getBoundingClientRect().width && (e.scrollWidth > e.clientWidth + 2) && getComputedStyle(e).overflow === 'hidden').length;
      const tiny = [...document.querySelectorAll('button,a,input,select')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && (r.width < 24 || r.height < 24) && e.id !== 'cam' && e.id !== 'gal'; }).length;
      return { hscroll: document.documentElement.scrollWidth > W + 2, over, cut, tiny }; });
    console.log(nm.padEnd(18), t.padEnd(6), JSON.stringify(r)); }
  await p.screenshot({ path: 'shots/a11y_' + nm.replace(/\W+/g, '_') + '.png' }); await ctx.close(); }
await b.close();
