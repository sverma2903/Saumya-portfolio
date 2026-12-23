// WP0 M2 review fixes (round 2): SHOOT_PORT=4632 node qa/v2/wp0/m2/shots-r2.mjs (after `npm run build`).
//   pff-{320,390,767}-phones.png  the PFF "Mobile" phone row below 768: a scrollable row of 160 px phones (it measured
//                                 0 × 0 before the fix). Layout check: every image in the row is wider than 100 px, else
//                                 the script exits 1.
//   pff-1440-full.png             re-shot (the phone row at 1440 is unchanged)
//   fun-1440-sound-focus.png      Teachable's "Play video with sound, 0:48" with keyboard focus: base.css's ring
//   cloudflare-390-strip.png      re-shot: a pan strip window with keyboard focus (base.css's ring; the edge fade steps
//                                 aside while it holds focus)
// The PNGs were then reduced to 256 colours (convert -dither None -colors 256 PNG8:…), as for shots.mjs.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withServer, browser, closeBrowser } from '../../../../tools/shoot.mjs';
const OUT = path.dirname(fileURLToPath(import.meta.url));
const settle = async (pg) => {
  await pg.addStyleTag({ content: '*{content-visibility:visible!important}' });
  const H = await pg.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < H; y += 700) { await pg.mouse.wheel(0, 700); await pg.waitForTimeout(80); }
  await pg.waitForTimeout(1200);
  await pg.evaluate(() => scrollTo(0, 0));
  await pg.waitForTimeout(600);
};
/** Tab until `sel` holds focus (a real keyboard path, so :focus-visible applies) */
const tabTo = async (pg, sel, max = 400) => {
  for (let i = 0; i < max; i++) {
    await pg.keyboard.press('Tab');
    if (await pg.evaluate((s) => !!document.activeElement?.matches(s), sel)) return true;
  }
  return false;
};
const centre = (pg) => pg.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); scrollBy(0, r.top - (innerHeight - r.height) / 2); });
let bad = 0;
await withServer(async (base) => {
  const b = await browser();
  for (const w of [320, 390, 767]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 } });
    const pg = await ctx.newPage();
    await pg.goto(base + '/pff', { waitUntil: 'networkidle', timeout: 90000 });
    await settle(pg);
    const m = await pg.evaluate(async () => {
      const ul = document.querySelector('ul.gallery--phones');
      const imgs = [...ul.querySelectorAll('img')];
      await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.addEventListener('load', r, { once: true }); setTimeout(r, 4000); }))));
      ul.closest('figure').scrollIntoView({ block: 'center' });
      return { sizes: imgs.map((i) => { const b = i.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }), sw: document.documentElement.scrollWidth };
    });
    await pg.waitForTimeout(800);
    await pg.evaluate(() => document.querySelector('ul.gallery--phones').closest('figure').scrollIntoView({ block: 'center' })); // again, once the plates above have settled
    await pg.waitForTimeout(600);
    const ok = m.sizes.length === 6 && m.sizes.every(([iw]) => iw > 100);
    if (!ok || m.sw !== w) bad++;
    console.log('/pff', w, ok ? 'ok' : 'FAIL', 'phones', JSON.stringify(m.sizes), 'scrollWidth', m.sw);
    await pg.screenshot({ path: `${OUT}/pff-${w}-phones.png` });
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const pg = await ctx.newPage();
    await pg.goto(base + '/pff', { waitUntil: 'networkidle', timeout: 90000 });
    await settle(pg);
    await pg.screenshot({ path: `${OUT}/pff-1440-full.png`, fullPage: true });
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const pg = await ctx.newPage();
    await pg.goto(base + '/fun', { waitUntil: 'networkidle', timeout: 90000 });
    await settle(pg);
    const got = await tabTo(pg, '.plate__sound');
    await centre(pg);
    await pg.waitForTimeout(600);
    const s = await pg.evaluate(() => { const a = document.activeElement; const c = getComputedStyle(a); return { name: a.getAttribute('aria-label') ?? a.textContent.trim(), outline: `${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor}` }; });
    if (!got || s.outline.startsWith('none')) bad++;
    console.log('/fun sound focus', got ? 'reached' : 'NOT REACHED', JSON.stringify(s));
    await pg.screenshot({ path: `${OUT}/fun-1440-sound-focus.png` });
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const pg = await ctx.newPage();
    await pg.goto(base + '/cloudflare', { waitUntil: 'networkidle', timeout: 90000 });
    await settle(pg);
    const got = await tabTo(pg, '[data-strip-win][role="region"]');
    await pg.evaluate(async () => {
      const img = document.activeElement.querySelector('img');
      if (img && !img.complete) await new Promise((r) => { img.addEventListener('load', r, { once: true }); setTimeout(r, 4000); });
    });
    await centre(pg);
    await pg.waitForTimeout(800);
    await centre(pg);
    await pg.waitForTimeout(600);
    const s = await pg.evaluate(() => { const a = document.activeElement; const c = getComputedStyle(a); return { name: a.getAttribute('aria-label'), outline: `${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor} offset ${c.outlineOffset}` }; });
    if (!got || s.outline.startsWith('none')) bad++;
    console.log('/cloudflare 390 strip focus', got ? 'reached' : 'NOT REACHED', JSON.stringify(s));
    await pg.screenshot({ path: `${OUT}/cloudflare-390-strip.png` });
    await ctx.close();
  }
}, undefined);
await closeBrowser();
if (bad) { console.error(`${bad} check(s) failed`); process.exit(1); }
