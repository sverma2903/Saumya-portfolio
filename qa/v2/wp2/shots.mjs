#!/usr/bin/env node
/**
 * qa/v2/wp2/shots.mjs · v2 WP2 acceptance screenshots of the home page (SPEC-V2 §9 WP2 item 3), from dist/.
 *
 *   node qa/v2/wp2/shots.mjs [--out=DIR] [--port=N] [--png] [--only=name,…]
 *
 * Every shot is taken at device scale 2, scrolled so #work (her "Selected Projects ↓") sits at the top, and written as
 * WebP (sharp, q 88) unless --png. Shots:
 *   work-{1440,1280,834,390}        the viewport at #work
 *   work-{1440,834,390}-full        the whole of section#work and the footer (clip from #work to the page end)
 *   hover-cloudflare-1440           the pointer over the Cloudflare card (title underlined; the GIF plays once WP4's
 *                                   [data-hover-play] lands)
 *   focus-card-1440                 keyboard focus on the PFF card (the ring around the whole card)
 *   csbs-still-noimagedecoder-1440  the CSBS card with window.ImageDecoder deleted (its still frame needs WP4's
 *                                   gifuct-js fallback; until then the first frame shows)
 *   minis-{1280,390,360,320}        the two further projects: side by side with level titles (1280), beside their
 *                                   thumbnails (390), under them on narrow phones (360, 320)
 *   reflow-320                      320 px wide, #work (no horizontal scroll)
 *
 * The preview-with-wp4-wip--*.webp files beside them were taken with this script from a throwaway build (never
 * committed) of this branch with WP4's work-in-progress media files laid over it (Plate, gif.ts, gifuct.ts …, as of
 * this package's last day): they show what this branch's cards become once WP4 merges — Cloudflare's 'shot' fit, the
 * hover-play, and the CSBS "Before" still decoded by gifuct-js without ImageDecoder.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, closeBrowser, withServer } from '../../../tools/shoot.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v = '1'] = a.slice(2).split('='); return [k, v]; }));
const OUT = path.resolve(args.out ?? HERE);
const PNG = !!args.png;
const ONLY = args.only ? new Set(args.only.split(',')) : null;
if (args.port) process.env.SHOOT_PORT = args.port;
const sharp = (await import('sharp')).default;

async function page(base, w, h, { init, reduced } = {}) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  if (init) await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  await pg.goto(`${base}/`, { waitUntil: 'networkidle' });
  await pg.evaluate(() => document.fonts.ready);
  return { ctx, pg };
}
/** scroll through #work so every lazy plate mounts and posters decode, then park at `y` */
async function settle(pg, y) {
  const H = await pg.evaluate(() => document.documentElement.scrollHeight);
  for (let s = 0; s < H; s += 500) { await pg.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), s); await pg.waitForTimeout(90); }
  await pg.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y);
  await pg.waitForTimeout(1800);
}
/** the minis, with the last card's meta line above them */
async function minis(pg, w) {
  const my = await pg.evaluate(() => Math.round(document.querySelector('.minis').getBoundingClientRect().top + scrollY - 200));
  await pg.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), my);
  await pg.waitForTimeout(400);
  await save(pg, `minis-${w}`);
}
const workTop = (pg) => pg.evaluate(() => Math.round(document.querySelector('#work').getBoundingClientRect().top + scrollY));

async function save(pg, name, opts = {}) {
  if (ONLY && !ONLY.has(name)) return;
  const buf = await pg.screenshot(opts);
  const file = path.join(OUT, `${name}.${PNG ? 'png' : 'webp'}`);
  fs.mkdirSync(OUT, { recursive: true });
  if (PNG) fs.writeFileSync(file, buf);
  else await sharp(buf).webp({ quality: 88, effort: 5 }).toFile(file);
  console.log(`${path.relative(process.cwd(), file)}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}

await withServer(async (base) => {
  for (const [w, h] of [[1440, 900], [1280, 720], [834, 1112], [390, 844]]) {
    const { ctx, pg } = await page(base, w, h);
    const y = await workTop(pg);
    await settle(pg, y);
    await save(pg, `work-${w}`);
    if (w !== 1280) {
      const H = await pg.evaluate(() => document.documentElement.scrollHeight);
      await pg.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await pg.waitForTimeout(300);
      await save(pg, `work-${w}-full`, { fullPage: true, clip: { x: 0, y, width: w, height: H - y } });
      await pg.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y);
    }
    if (w === 390 || w === 1280) await minis(pg, w);
    if (w === 1440) {
      // hover the Cloudflare card (pointer on its media)
      const r = await pg.evaluate(() => { const b = document.querySelectorAll('article.card')[0].querySelector('.card__media').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
      await pg.mouse.move(r.x, r.y);
      await pg.waitForTimeout(2500);
      await save(pg, 'hover-cloudflare-1440');
      await pg.mouse.move(5, 5);
      // keyboard focus on the PFF card
      await pg.evaluate(() => { document.activeElement?.blur?.(); });
      await pg.focus('article.card >> nth=0 >> a.card__link');
      await pg.keyboard.press('Tab');
      await pg.waitForTimeout(300);
      await save(pg, 'focus-card-1440');
    }
    await ctx.close();
  }
  {
    const { ctx, pg } = await page(base, 1440, 900, { init: () => { delete window.ImageDecoder; } });
    const y = await pg.evaluate(() => Math.round(document.querySelectorAll('article.card')[2].getBoundingClientRect().top + scrollY - 40));
    await settle(pg, y);
    await save(pg, 'csbs-still-noimagedecoder-1440');
    await ctx.close();
  }
  for (const [w, h] of [[360, 780], [320, 640]]) {
    const { ctx, pg } = await page(base, w, h);
    await settle(pg, await workTop(pg));
    if (w === 320) await save(pg, 'reflow-320');
    await minis(pg, w);
    await ctx.close();
  }
});
await closeBrowser();
