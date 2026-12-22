// Full-page shots for WP0 M2 (1440 × 900): SHOOT_PORT=4601 node qa/v2/wp0/m2/shots.mjs (after `npm run build`).
// The committed PNGs were then reduced to 256 colours (convert -dither None -colors 256 PNG8:…) to keep the repo small.
// Chapters after the first use content-visibility: auto, which Chromium
// leaves unpainted in a full-page capture; the shots force it visible so every chapter is in the picture.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withServer, browser, closeBrowser, ROUTES } from '../../../../tools/shoot.mjs';
const OUT = path.dirname(fileURLToPath(import.meta.url));
await withServer(async (base) => {
  const b = await browser();
  for (const r of ROUTES) {
    const name = r === '/' ? 'home' : r.slice(1);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const pg = await ctx.newPage();
    const errors = [];
    pg.on('pageerror', (e) => errors.push(e.message));
    pg.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(m.text()); });
    const resp = await pg.goto(base + r, { waitUntil: 'networkidle', timeout: 90000 });
    await pg.addStyleTag({ content: '*{content-visibility:visible!important}' });
    const H = await pg.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < H; y += 700) { await pg.mouse.wheel(0, 700); await pg.waitForTimeout(100); }
    await pg.waitForTimeout(2000);
    await pg.evaluate(() => scrollTo(0, 0));
    await pg.waitForTimeout(800);
    await pg.screenshot({ path: `${OUT}/${name}-1440-full.png`, fullPage: true });
    const sw = await pg.evaluate(() => document.documentElement.scrollWidth);
    console.log(r, resp.status(), 'h', H, 'scrollWidth', sw, 'errors', errors.length, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
}, undefined);
await closeBrowser();
