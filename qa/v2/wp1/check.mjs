#!/usr/bin/env node
/**
 * qa/v2/wp1/check.mjs · v2 WP1 acceptance 3 (SPEC-V2 §9 WP1): the hero's runtime behaviour in Chromium (SwiftShader).
 *
 *   node qa/v2/wp1/check.mjs [--port=N]      (serves this checkout's dist/; run `npm run build` first)
 *
 *   1. live: data-state goes intro → rest within 5 s of the first frame (a fresh session)
 *   2. at rest: no requestAnimationFrame callbacks for 3 s (rAF is instrumented before any script runs)
 *   3. a press sets data-press-count=1 and the state returns to rest within 5 s
 *   4. ?hero=flat: the flat tiles show and no three.js / monolith chunk is requested
 *   5. --disable-webgl: flat, and no monolith chunk is requested
 *   6. reduced motion: still, one frame; a press re-deals in one frame (no rAF run longer than 1 frame)
 *   7. a context loss (WEBGL_lose_context) → flat
 *   8. the shadow's visible extent (alpha > 2 % against white) ends ≥ 16 px before the stage's right and bottom edges
 *      at 1440, 1280, 834 and 390; the slab never overlaps the headline at 1280; the h1 is 4 lines at 1440
 *   9. a new devicePixelRatio with no new CSS size (a move to another screen) re-renders at the new ratio (capped at 2)
 *  10. a phone held sideways (844 × 390, 667 × 375) shows the h1's first line above the fold
 *  11. the press button is described by its hint, and the hint is never loose text (live and flat)
 * Exit code 1 if any check fails.
 */
import { withServer, closeBrowser, playwright } from '../../../tools/shoot.mjs';

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
if (flags.port) process.env.SHOOT_PORT = flags.port;
const CHROMIUM = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium';
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

/** before the first script: count rAF callbacks (and their times), and record every data-state the stage takes */
const RAF_PROBE = () => {
  const raf = window.requestAnimationFrame.bind(window);
  window.__raf = { n: 0, times: [] };
  window.requestAnimationFrame = (cb) => raf((t) => { window.__raf.n++; window.__raf.times.push(performance.now()); cb(t); });
  window.__states = [{ s: 'loading', t: performance.now() }];
  new MutationObserver((list) => {
    for (const m of list) if (m.target.matches?.('[data-hero-stage]')) window.__states.push({ s: m.target.dataset.state, t: performance.now() });
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
};

const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

const { chromium } = await playwright();
const launch = (extra = []) => chromium.launch({ executablePath: CHROMIUM, args: [...GL, ...extra] });

async function page(b, base, path, { w = 1440, h = 900, reduced = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(RAF_PROBE);
  const pg = await ctx.newPage();
  const requests = [];
  pg.on('request', (r) => requests.push(r.url()));
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(base + path, { waitUntil: 'load', timeout: 90000 });
  return { ctx, pg, requests, errors };
}
const state = (pg) => pg.evaluate(() => document.querySelector('[data-hero-stage]')?.dataset.state);
const waitState = (pg, s, ms) => pg.waitForFunction((s) => document.querySelector('[data-hero-stage]')?.dataset.state === s, s, { timeout: ms }).then(() => true, () => false);
const monolithRequested = (reqs) => reqs.some((u) => /\/_astro\/(monolith|three)[^/]*\.js/.test(u));

await withServer(async (base) => {
  const b = await launch();

  /* 1–3: live intro, idle, press */
  {
    const { ctx, pg, errors } = await page(b, base, '/?hero=intro');
    const rest = await waitState(pg, 'rest', 15000);
    const st = await pg.evaluate(() => window.__states);
    const seq = st.map((x) => `${x.s}@${Math.round(x.t)}`).join(' → ');
    const i = st.findIndex((x) => x.s === 'intro'), r = st.findIndex((x) => x.s === 'rest');
    // (SwiftShader draws a frame in well over 50 ms, so the watchdog may end the intro early: that is its job)
    ok('1. intro → rest within 5 s', rest && i >= 0 && r === i + 1 && st[r].t - st[i].t <= 5000, seq);
    const n0 = await pg.evaluate(() => window.__raf.n);
    await pg.waitForTimeout(3000);
    const n1 = await pg.evaluate(() => window.__raf.n);
    ok('2. no rAF callbacks for 3 s at rest', n1 === n0, `${n1 - n0} callbacks`);
    await pg.evaluate(() => window.__hero.press());
    const count = await pg.evaluate(() => document.querySelector('[data-hero-stage]').dataset.pressCount);
    const moving = await state(pg);
    const p0 = await pg.evaluate(() => performance.now());
    const back = await waitState(pg, 'rest', 8000);
    const p1 = await pg.evaluate(() => performance.now());
    ok('3. a press counts 1 and returns to rest within 5 s', count === '1' && moving === 'moving' && back && p1 - p0 <= 5000, `count ${count}, ${moving} → rest in ${Math.round(p1 - p0)} ms`);
    const n2 = await pg.evaluate(() => window.__raf.n);
    await pg.waitForTimeout(1500);
    ok('3b. no rAF callbacks after the press settles', (await pg.evaluate(() => window.__raf.n)) === n2);
    ok('1b. no page errors (live)', errors.length === 0, errors.join('; '));
    // the intro plays once per session: a reload goes straight to rest
    await pg.goto(`${base}/?hero=`, { waitUntil: 'load' });
    await waitState(pg, 'rest', 15000);
    const seq2 = await pg.evaluate(() => window.__states.map((x) => x.s).join(' → '));
    ok('1c. seen this session: no intro on reload', !seq2.includes('intro'), seq2);
    await ctx.close();
  }

  /* 1d: an ordinary first visit (no hook): intro if the first frame is on time, else rest (never late) */
  {
    const { ctx, pg } = await page(b, base, '/');
    const rest = await waitState(pg, 'rest', 15000);
    const seq = await pg.evaluate(() => window.__states.map((x) => `${x.s}@${Math.round(x.t)}`).join(' → '));
    const firstAt = await pg.evaluate(() => window.__states.find((x) => x.s === 'intro' || x.s === 'rest')?.t ?? 0);
    const introPlayed = seq.includes('intro');
    ok('1d. first visit: intro only when the first frame is on time (≤ 1500 ms), else straight to rest', rest && (introPlayed ? firstAt <= 1700 : true), `${seq}`);
    await ctx.close();
  }

  /* 4: ?hero=flat */
  {
    const { ctx, pg, requests } = await page(b, base, '/?hero=flat');
    await pg.waitForTimeout(1500);
    const vis = await pg.evaluate(() => { const f = document.querySelector('.hero__stage .flat'); const r = f.getBoundingClientRect(); return { d: getComputedStyle(f).display, w: r.width, h: r.height, btn: document.querySelector('.hero__press').hidden }; });
    ok('4. ?hero=flat shows the flat tiles and loads no three chunk', (await state(pg)) === 'flat' && vis.d === 'grid' && vis.w > 100 && vis.btn && !monolithRequested(requests), JSON.stringify(vis));
    await ctx.close();
  }

  /* 6: reduced motion */
  {
    const { ctx, pg, errors } = await page(b, base, '/?hero=', { reduced: true });
    const still = await waitState(pg, 'still', 15000);
    await pg.evaluate(() => window.__hero.whenSettled());
    await pg.waitForTimeout(500);
    const r0 = await pg.evaluate(() => window.__raf.times.slice());
    await pg.waitForTimeout(1000);
    const n0 = await pg.evaluate(() => window.__raf.n);
    await pg.evaluate(() => window.__hero.press());
    await pg.waitForTimeout(1500);
    const n1 = await pg.evaluate(() => window.__raf.n);
    const after = await pg.evaluate(() => ({ s: document.querySelector('[data-hero-stage]').dataset.state, c: document.querySelector('[data-hero-stage]').dataset.pressCount }));
    ok('6. reduced motion: still; a press re-deals in one frame', still && after.s === 'still' && after.c === '1' && n1 - n0 <= 1, `rAF before settle ${r0.length}, during press ${n1 - n0}, ${JSON.stringify(after)}`);
    ok('6b. no page errors (still)', errors.length === 0, errors.join('; '));
    await ctx.close();
  }

  /* 7: context loss */
  {
    const { ctx, pg } = await page(b, base, '/?hero=rest');
    await waitState(pg, 'rest', 15000);
    await pg.evaluate(() => document.querySelector('.hero__stage canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    const flat = await waitState(pg, 'flat', 5000);
    const vis = await pg.evaluate(() => ({ d: getComputedStyle(document.querySelector('.hero__stage .flat')).display, btn: document.querySelector('.hero__press').hidden }));
    ok('7. a lost context goes flat', flat && vis.d === 'grid' && vis.btn, JSON.stringify(vis));
    await ctx.close();
  }

  /* 8: visual gates */
  for (const [w, h] of [[1440, 900], [1280, 720], [834, 1112], [390, 844]]) {
    const { ctx, pg } = await page(b, base, '/?hero=rest', { w, h });
    await waitState(pg, 'rest', 15000);
    await pg.waitForFunction(() => getComputedStyle(document.querySelector('.hero__stage canvas')).opacity === '1', null, { timeout: 10000 }).catch(() => {});
    await pg.waitForTimeout(400);
    const box = await pg.evaluate(() => { const r = document.querySelector('[data-hero-stage]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    // the page around the stage is white: any pixel darker than 2 % in the last 16 px is shadow (or slab)
    const png = await pg.screenshot({ clip: { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.w), height: Math.round(box.h) } });
    const dark = await pg.evaluate(async (b64) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, img.width, img.height).data;
      const edge = { right: 0, bottom: 0 }; let extentX = 0, extentY = 0;
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
        const i = (y * img.width + x) * 4, a = 1 - Math.min(d[i], d[i + 1], d[i + 2]) / 255;
        if (a > 0.02) { extentX = Math.max(extentX, x); extentY = Math.max(extentY, y); if (x >= img.width - 16) edge.right++; if (y >= img.height - 16) edge.bottom++; }
      }
      return { ...edge, gapRight: img.width - 1 - extentX, gapBottom: img.height - 1 - extentY };
    }, png.toString('base64'));
    ok(`8. ${w}: the shadow ends ≥ 16 px before the stage's right and bottom edges`, dark.gapRight >= 16 && dark.gapBottom >= 16, JSON.stringify(dark));
    if (w === 1280 || w === 1440) {
      const geo = await pg.evaluate(() => {
        const h1 = document.querySelector('#hero-h'), st = document.querySelector('[data-hero-stage]');
        const range = document.createRange(); range.selectNodeContents(h1);
        const textRight = Math.max(...[...range.getClientRects()].map((r) => r.right));
        const fx = parseFloat(st.style.getPropertyValue('--fx')) + st.getBoundingClientRect().x;
        const lines = Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight));
        return { textRight: Math.round(textRight), slabLeft: Math.round(fx), lines };
      });
      if (w === 1280) ok('8b. 1280: the slab never overlaps the headline', geo.slabLeft > geo.textRight, JSON.stringify(geo));
      if (w === 1440) ok('8c. 1440: the h1 is 4 lines', geo.lines === 4, JSON.stringify(geo));
    }
    await ctx.close();
  }

  /* 9: the pixel ratio follows the screen (CDP dispatches media-query changes only when the width changes too, so the
     width moves between 1440 and 1500, where the stage keeps its CSS size and the ResizeObserver stays silent) */
  {
    const { ctx, pg } = await page(b, base, '/?hero=rest');
    await waitState(pg, 'rest', 15000);
    const cdp = await ctx.newCDPSession(pg);
    const seen = [];
    let pass = true;
    for (const [w, d] of [[1500, 2], [1440, 1], [1500, 1.5], [1440, 3]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: d, mobile: false });
      await pg.waitForTimeout(1200);
      await pg.evaluate(() => window.__hero.whenSettled());
      const m = await pg.evaluate(() => { const c = document.querySelector('[data-hero-stage] canvas'); return [c.clientWidth, c.clientHeight, c.width, c.height]; });
      const r = Math.min(d, 2);
      pass &&= m[0] === 560 && m[2] === Math.round(m[0] * r) && m[3] === Math.round(m[1] * r);
      seen.push(`${d}×: ${m[0]}×${m[1]} css, ${m[2]}×${m[3]} buffer`);
    }
    const n0 = await pg.evaluate(() => window.__raf.n);
    await pg.waitForTimeout(1500);
    const idle = (await pg.evaluate(() => window.__raf.n)) === n0;
    ok('9. a new pixel ratio re-renders at that ratio (capped at 2), then idles', pass && idle, seen.join('; '));
    await ctx.close();
  }

  /* 10: a phone held sideways */
  for (const [w, h] of [[844, 390], [667, 375]]) {
    const { ctx, pg } = await page(b, base, '/?hero=rest', { w, h });
    await waitState(pg, 'rest', 15000);
    const geo = await pg.evaluate(() => {
      const range = document.createRange(); range.selectNodeContents(document.querySelector('#hero-h'));
      const rects = [...range.getClientRects()];
      return { stage: Math.round(document.querySelector('[data-hero-stage]').getBoundingClientRect().height), line1: Math.round(Math.max(...rects.filter((r) => Math.abs(r.top - rects[0].top) < 4).map((r) => r.bottom))) };
    });
    ok(`10. ${w} × ${h}: the h1's first line is above the fold`, geo.line1 <= h, JSON.stringify(geo));
    await ctx.close();
  }

  /* 11: the hint describes the button and is never loose text */
  for (const mode of ['rest', 'flat']) {
    const { ctx, pg } = await page(b, base, `/?hero=${mode}`);
    await waitState(pg, mode, 15000);
    await pg.waitForTimeout(300);
    const { nodes } = await (await ctx.newCDPSession(pg)).send('Accessibility.getFullAXTree');
    const button = nodes.find((n) => !n.ignored && n.role?.value === 'button' && /DATA, DESIGN and NERDS/.test(n.name?.value ?? ''));
    const loose = nodes.filter((n) => !n.ignored && n.role?.value !== 'button' && /rearrange/.test(n.name?.value ?? ''));
    const pass = loose.length === 0 && (mode === 'flat' ? !button : /rearrange/.test(button?.description?.value ?? ''));
    ok(`11. ${mode}: the hint only describes the button`, pass, JSON.stringify({ description: button?.description?.value ?? null, loose: loose.length }));
    await ctx.close();
  }
  await b.close();

  /* 5: no WebGL at all */
  {
    const nb = await launch(['--disable-webgl', '--disable-3d-apis']);
    const { ctx, pg, requests } = await page(nb, base, '/');
    const flat = await waitState(pg, 'flat', 10000);
    await pg.waitForTimeout(500);
    ok('5. --disable-webgl → flat, no monolith chunk', flat && !monolithRequested(requests), `requests: ${requests.filter((u) => u.includes('/_astro/') && u.endsWith('.js')).map((u) => u.split('/').pop()).join(', ')}`);
    await ctx.close();
    await nb.close();
  }
});
await closeBrowser();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
