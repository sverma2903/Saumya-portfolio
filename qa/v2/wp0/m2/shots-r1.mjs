// WP0 M2 review fixes (round 1): SHOOT_PORT=4633 node qa/v2/wp0/m2/shots-r1.mjs (after `npm run build`).
//   about-{320,390,768}.png   the About head at phone/tablet widths (her headline and portrait inside the gutter)
//   about-1440-full.png        re-shot (the head's overflow clip is gone)
//   cloudflare-390-strip.png   a pan strip focused at 390, its region name printed to the console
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
await withServer(async (base) => {
  const b = await browser();
  for (const [w, h, full] of [[320, 640, false], [390, 844, false], [768, 1024, false], [1440, 900, true]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    const pg = await ctx.newPage();
    await pg.goto(base + '/about', { waitUntil: 'networkidle', timeout: 90000 });
    await settle(pg);
    const name = full ? `about-${w}-full.png` : `about-${w}.png`;
    await pg.screenshot({ path: `${OUT}/${name}`, fullPage: full });
    const sw = await pg.evaluate(() => document.documentElement.scrollWidth);
    console.log('/about', w, 'scrollWidth', sw, '→', name);
    await ctx.close();
  }
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const pg = await ctx.newPage();
  await pg.goto(base + '/cloudflare', { waitUntil: 'networkidle', timeout: 90000 });
  await settle(pg);
  // keyboard focus on the first strip region (focus-visible ring), centred in the viewport once its image has loaded
  await pg.keyboard.press('Tab');
  await pg.evaluate(async () => {
    const w = document.querySelector('[data-strip-win][role="region"]');
    w.focus({ preventScroll: true });
    const img = w.querySelector('img');
    if (img && !img.complete) await new Promise((r) => { img.addEventListener('load', r, { once: true }); setTimeout(r, 4000); });
    const r = w.getBoundingClientRect();
    scrollTo(0, scrollY + r.top - (innerHeight - r.height) / 2);
  });
  await pg.waitForTimeout(800);
  // again, once the plates above have settled
  await pg.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); scrollBy(0, r.top - (innerHeight - r.height) / 2); });
  await pg.waitForTimeout(600);
  console.log('focused:', await pg.evaluate(() => document.activeElement?.getAttribute('aria-label')));
  const names = await pg.$$eval('[data-strip-win][role="region"]', (els) => els.map((e) => e.getAttribute('aria-label')));
  console.log('/cloudflare 390 strip regions:', JSON.stringify(names));
  await pg.screenshot({ path: `${OUT}/cloudflare-390-strip.png` });
  await ctx.close();
}, undefined);
await closeBrowser();
