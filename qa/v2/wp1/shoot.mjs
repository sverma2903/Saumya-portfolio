#!/usr/bin/env node
/**
 * qa/v2/wp1/shoot.mjs · v2 WP1. Screenshots of the home hero at a set state, served from this checkout's dist/.
 *
 *   node qa/v2/wp1/shoot.mjs <out.png> [hero query] [w] [h] [--dpr=2] [--reduced] [--touch] [--clip=x,y,w,h]
 *                            [--yaw=deg] [--port=N] [--full]
 *   e.g. node qa/v2/wp1/shoot.mjs qa/v2/wp1/rest-1440.png rest 1440 900
 *
 * It waits for window.__hero.whenSettled() and the canvas fade before the shot. [hero query] is the ?hero= value
 * (rest, still, flat, t:600, press:1450, intro); "-" for none.
 */
import { withServer, browser, closeBrowser } from '../../../tools/shoot.mjs';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const [out, query = 'rest', w = '1440', h = '900'] = args.filter((a) => !a.startsWith('--'));
if (flags.port) process.env.SHOOT_PORT = flags.port;

await withServer(async (base) => {
  const b = await browser();
  const ctx = await b.newContext({
    viewport: { width: +w, height: +h }, deviceScaleFactor: flags.dpr ? +flags.dpr : 1,
    hasTouch: !!flags.touch, isMobile: !!flags.touch, reducedMotion: flags.reduced ? 'reduce' : 'no-preference',
  });
  const pg = await ctx.newPage();
  const logs = [];
  pg.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
  const q = query === '-' ? '' : `?hero=${query}`;
  await pg.goto(`${base}/${q}`, { waitUntil: 'load', timeout: 90000 });
  await pg.evaluate(() => document.fonts.ready);
  if (q) await pg.waitForFunction(() => window.__hero, null, { timeout: 30000 });
  if (q) await pg.evaluate(() => window.__hero.whenSettled());
  if (flags.yaw) await pg.evaluate(async (y) => { await window.__hero.jump(+y); await window.__hero.whenSettled(); }, flags.yaw);
  // the canvas fades in (300–600 ms of CSS); SwiftShader frames are slow, so wait for the end value, then a beat
  await pg.waitForFunction(() => { const c = document.querySelector('.hero__stage canvas'); return !c || getComputedStyle(c).opacity === '1' || document.querySelector('[data-hero-stage]').dataset.state === 'flat'; }, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(flags.wait ? +flags.wait : 700);
  const state = await pg.evaluate(() => document.querySelector('[data-hero-stage]')?.dataset.state);
  const clip = flags.clip ? (([x, y, cw, ch]) => ({ x: +x, y: +y, width: +cw, height: +ch }))(flags.clip.split(',')) : undefined;
  await pg.screenshot({ path: out, clip, fullPage: !!flags.full });
  console.log(`saved ${out} (state ${state})${logs.length ? '\n' + logs.join('\n') : ''}`);
  await ctx.close();
});
await closeBrowser();
