#!/usr/bin/env node
/**
 * qa/v2/wp1/shots.mjs · v2 WP1 acceptance 4 (SPEC-V2 §9 WP1): the hero's review screenshots, written to qa/v2/wp1/
 * as WebP, plus side-by-side comparisons with the spec's reference renders (v2/spec-ref/, left) where one exists.
 *
 *   node qa/v2/wp1/shots.mjs [--port=N]      (serves this checkout's dist/; run `npm run build` first)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { withServer, browser, closeBrowser } from '../../../tools/shoot.mjs';

const OUT = path.dirname(fileURLToPath(import.meta.url));
const REF = '/home/user/.design-v2/spec-ref';
const port = process.argv.find((a) => a.startsWith('--port='));
if (port) process.env.SHOOT_PORT = port.slice(7);

/** name, ?hero=, viewport, options; ref = the reference render to compare with */
const SHOTS = [
  ['rest-1440', 'rest', 1440, 900, { ref: 'hero-rest-1440.png' }],
  ['rest-1280', 'rest', 1280, 720, { ref: 'hero-rest-1280.png' }],
  ['rest-1920', 'rest', 1920, 1080, {}],
  ['rest-834', 'rest', 834, 1112, {}],
  ['rest-1024', 'rest', 1024, 768, {}],
  ['rest-390-2x', 'rest', 390, 844, { dpr: 2, ref: 'hero-rest-390.png' }],
  ['intro-t0-1440', 't:0', 1440, 900, { ref: 'hero-intro-start-1440.png' }],
  ['intro-t600-1440', 't:600', 1440, 900, { ref: 'hero-intro-mid-1440.png' }],
  ['intro-t1200-1440', 't:1200', 1440, 900, {}],
  ['press-1450-1440', 'press:1450', 1440, 900, { ref: 'hero-press-1440.png' }],
  ['press-3000-1440', 'press:3000', 1440, 900, {}],
  ['detail-2x', 'rest', 1440, 900, { dpr: 2, clip: { x: 700, y: 220, width: 620, height: 550 }, ref: 'hero-detail-2x.png' }],
  ['flat-1440', 'flat', 1440, 900, {}],
  ['flat-390-2x', 'flat', 390, 844, { dpr: 2 }],
  ['reduced-1440', '', 1440, 900, { reduced: true }],
];

const webp = (buf, file) => sharp(buf).webp({ quality: 88, effort: 5 }).toFile(file);

await withServer(async (base) => {
  const b = await browser();
  for (const [name, q, w, h, o] of SHOTS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o.dpr ?? 1, reducedMotion: o.reduced ? 'reduce' : 'no-preference' });
    const pg = await ctx.newPage();
    await pg.goto(`${base}/?hero=${q}`, { waitUntil: 'load', timeout: 90000 });
    await pg.evaluate(() => document.fonts.ready);
    await pg.waitForFunction(() => window.__hero, null, { timeout: 30000 });
    await pg.evaluate(() => window.__hero.whenSettled());
    await pg.waitForFunction(() => {
      const st = document.querySelector('[data-hero-stage]');
      return st.dataset.state === 'flat' || getComputedStyle(st.querySelector('canvas')).opacity === '1';
    }, null, { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(500);
    const state = await pg.evaluate(() => window.__hero.state);
    const buf = await pg.screenshot({ clip: o.clip });
    await webp(buf, path.join(OUT, `${name}.webp`));
    if (o.ref) {
      // reference left, ours right, at half size (the 390 pair and the 2x crop at their own scale)
      const s = o.dpr ? 0.5 : 0.6;
      const [l, r] = await Promise.all([path.join(REF, o.ref), buf].map(async (src) => {
        const img = sharp(src); const m = await img.metadata();
        return { buf: await img.resize(Math.round(m.width * s)).png().toBuffer(), w: Math.round(m.width * s), h: Math.round(m.height * s) };
      }));
      await sharp({ create: { width: l.w + r.w + 12, height: Math.max(l.h, r.h), channels: 3, background: '#ff00ff' } })
        .composite([{ input: l.buf, left: 0, top: 0 }, { input: r.buf, left: l.w + 12, top: 0 }])
        .webp({ quality: 85 }).toFile(path.join(OUT, `compare-${name}.webp`));
    }
    console.log(`${name} (${state})`);
    await ctx.close();
  }
});
await closeBrowser();
