#!/usr/bin/env node
/**
 * qa/v2/wp4/shots.mjs · WP4 acceptance screenshots (SPEC-V2 §9 WP4, item 3), written as WebP to qa/v2/wp4/shots/.
 *   node qa/v2/wp4/shots.mjs [--port=4745]     (serves this checkout's dist/; ffmpeg converts PNG → WebP)
 * Viewport shots, each scrolled to its subject the way a reader would (so the media managers mount what they should).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withServer, browser, closeBrowser } from '../../../tools/shoot.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'shots');
const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'wp4-shots-'));
fs.mkdirSync(OUT, { recursive: true });
process.env.SHOOT_PORT = process.argv.find((a) => a.startsWith('--port='))?.split('=')[1] ?? '4745';

/** [name, path, w, h, selector, offset from the selector's top, { reduced, touch, hover, act }] */
const SHOTS = [
  ...[1440, 1280, 834, 390].map((w) => [`cloudflare-feature-${w}`, '/cloudflare', w, w > 800 ? (w === 834 ? 1112 : 900) : 844, '.feature--stacked', -40, {}]),
  ['cloudflare-logos-1440', '/cloudflare', 1440, 900, '#empathize-5', -300, {}],
  ['cloudflare-caption-1280', '/cloudflare', 1280, 800, '#define-16', -60, {}],
  ['cloudflare-gif-hover-1440', '/cloudflare', 1440, 900, '.feature--stacked', 200, { hover: '.feature--stacked [data-plate]' }],
  ['cloudflare-gif-reduced-1440', '/cloudflare', 1440, 900, '.feature--stacked', 200, { reduced: true }],
  ['cloudflare-gif-loading-1440', '/cloudflare', 1440, 900, '#prototype-1', 100, { throttle: true }],
  ['cloudflare-strip-390', '/cloudflare', 390, 844, '[data-strip].strip--image', -200, { touch: true }],
  ['cloudflare-strip-focus-390', '/cloudflare', 390, 844, '[data-strip].strip--image', -200, { act: 'focus-strip' }],
  ['pff-player-1440', '/pff', 1440, 900, '[data-renderer=player]', -120, {}],
  ['pff-player-reduced-1440', '/pff', 1440, 900, '[data-renderer=player]', -120, { reduced: true }],
  ['pff-player-focus-1440', '/pff', 1440, 900, '[data-renderer=player]', -120, { act: 'focus-panel' }],
  ['pff-player-834', '/pff', 834, 1112, '[data-renderer=player]', -40, {}],
  ['pff-player-390', '/pff', 390, 844, '[data-renderer=player]', -40, { touch: true }],
  ['pff-phones-1440', '/pff', 1440, 900, '.strip--row', -300, {}],
  ['pff-phones-390', '/pff', 390, 844, '.strip--row', -200, { touch: true }],
  ['pff-logos-1440', '/pff', 1440, 900, '[data-file="cVgfb0s0hG7fYwQ76o8ctXWHqe8.png"]', -300, {}],
  ['uup-walkthrough-1280', '/u-up', 1280, 800, '[data-renderer=phone]', 500, {}],
  ['uup-walkthrough-focus-1440', '/u-up', 1440, 900, '[data-renderer=phone]', 400, { act: 'focus-stage' }],
  ['uup-walkthrough-834', '/u-up', 834, 1112, '[data-renderer=phone]', -40, {}],
  ['uup-walkthrough-390', '/u-up', 390, 844, '[data-renderer=phone]', -40, { touch: true }],
  ['csbs-filmstrip-1440', '/csbs', 1440, 900, '.strip--all', -300, {}],
  ['fun-teachable-1440', '/fun', 1440, 900, '.plate--sound', -200, {}],
  ['fun-teachable-390', '/fun', 390, 844, '.plate--sound', -120, { touch: true }],
  ['lightbox-1440', '/cloudflare', 1440, 900, '#define-16', 0, { act: 'open' }],
  ['lightbox-gif-1440', '/cloudflare', 1440, 900, '.feature--stacked', 200, { act: 'open-gif' }],
  ['lightbox-gif-reduced-1440', '/cloudflare', 1440, 900, '.feature--stacked', 200, { act: 'open-gif', reduced: true, quick: true }],
  ['lightbox-zoom-1440', '/cloudflare', 1440, 900, '#define-16', 0, { act: 'zoom' }],
  ['lightbox-834', '/cloudflare', 834, 1112, '#ideate-5', 0, { act: 'open' }],
  ['lightbox-390', '/cloudflare', 390, 844, '#define-16', 0, { act: 'open', touch: true }],
  ['lightbox-video-390', '/pff', 390, 844, '[data-player-panel="1"]', 0, { act: 'open-in', touch: true }],
  // review r2: the player's foot at 1024 (▶ in view), the player and the sticky phone while their GIFs stream, the
  // lightbox on tablets (‹ › and the disc in the foot row), device files framed as on the page
  ['pff-player-1024-reduced', '/pff', 1024, 768, '[data-renderer=player]', -60, { reduced: true }],
  ['pff-player-loading-1440', '/pff', 1440, 900, '[data-renderer=player]', -120, { throttle: true }],
  ['uup-walkthrough-loading-1440', '/u-up', 1440, 900, '[data-renderer=phone]', 400, { throttle: 5 }],
  ['lightbox-1024', '/cloudflare', 1024, 768, '#define-16', 0, { act: 'open' }],
  ['lightbox-video-834', '/pff', 834, 1112, '[data-player-panel="1"]', 0, { act: 'open-in' }],
  ['lightbox-device-fun-1440', '/fun', 1440, 900, '.plate--phone-video', -200, { act: 'open' }],
  ['lightbox-device-uup-1440', '/u-up', 1440, 900, '[data-renderer=phone]', 400, { act: 'open-stage' }],
];
const only = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1]?.split(',');

await withServer(async (base) => {
  const b = await browser();
  for (const [name, route, w, h, sel, off, o] of SHOTS) {
    if (only && !only.includes(name)) continue;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: o.reduced ? 'reduce' : 'no-preference', hasTouch: !!o.touch, isMobile: !!o.touch });
    const pg = await ctx.newPage();
    await pg.goto(base + route, { waitUntil: 'networkidle' });
    if (o.throttle) {
      // 20 Mbps: a 14 MB GIF shows its first frames long before its last byte
      const cdp = await ctx.newCDPSession(pg);
      await cdp.send('Network.enable');
      const mbps = typeof o.throttle === 'number' ? o.throttle : 20;
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: mbps * 1e6 / 8, uploadThroughput: 2e6 / 8 });
    }
    const y = await pg.evaluate(([s, d]) => Math.max(0, document.querySelector(s).getBoundingClientRect().top + scrollY + d), [sel, off]);
    for (let t = 0; t < y; t += 600) { await pg.evaluate((t) => scrollTo(0, t), t); await pg.waitForTimeout(50); }
    await pg.evaluate((y) => scrollTo(0, y), y);
    await pg.waitForTimeout(o.throttle ? 2500 : 3500);
    if (o.hover) { await pg.locator(o.hover).first().hover(); await pg.waitForTimeout(400); }
    if (o.act === 'open-stage') {
      await pg.locator('[data-walk-stage] button.plate__open').click();
      await pg.waitForTimeout(2500);
    } else if (o.act?.startsWith('open')) {
      const scope = o.act === 'open-gif' ? `${sel} [data-plate][data-kind="gif"]` : sel;
      await pg.locator(`${scope} button.plate__open`).first().click();
      await pg.waitForTimeout(o.quick ? 200 : 2500);
    }
    if (o.act === 'zoom') {
      await pg.locator(`${sel} button.plate__open`).first().click();
      await pg.waitForTimeout(1500);
      const r = await pg.locator('[data-dt-item]').boundingBox();
      await pg.mouse.click(r.x + r.width * 0.32, r.y + r.height * 0.42);
      await pg.waitForTimeout(800);
    }
    if (o.act === 'focus-panel' || o.act === 'focus-stage') {
      // keyboard focus on the trigger (its ring is the panel's edge), the page left where the reader scrolled it
      const at = await pg.evaluate(() => scrollY);
      const sel2 = o.act === 'focus-panel' ? '[data-player-panel]:not([hidden]) .plate__open' : '[data-walk-stage] .plate__open';
      await pg.evaluate((s) => document.querySelector(s).focus({ preventScroll: true, focusVisible: true }), sel2);
      await pg.evaluate((at) => scrollTo(0, at), at);
      await pg.waitForTimeout(500);
    }
    if (o.act === 'focus-strip') {
      await pg.evaluate((s) => { const t = document.querySelector(`${s} .plate__open`); const all = [...document.querySelectorAll('a[href], button')].filter((e) => e.offsetParent); all[all.indexOf(t) - 1].focus(); }, sel);
      await pg.keyboard.press('Tab');
      for (let i = 0; i < 5; i++) await pg.keyboard.press('ArrowRight');
      await pg.waitForTimeout(500);
    }
    const png = path.join(TMP, `${name}.png`);
    await pg.screenshot({ path: png });
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', '80', path.join(OUT, `${name}.webp`)]);
    console.log(name);
    await ctx.close();
  }
});
await closeBrowser();
fs.rmSync(TMP, { recursive: true, force: true });
