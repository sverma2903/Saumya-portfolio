#!/usr/bin/env node
/**
 * qa/v2/wp4/check.mjs · WP4 acceptance (SPEC-V2 §9 WP4, item 2): the media system's behaviour in Chromium.
 *
 *   node qa/v2/wp4/check.mjs [--port=4745]        (serves this checkout's dist/; run `npm run build` first)
 *
 *   1  gifuct-js: with `delete window.ImageDecoder` (init script) the CSBS still decodes to frame 17, and its sampled
 *      pixels match the same still decoded by ImageDecoder within a small tolerance (and the /csbs cover's poster,
 *      frame 50, likewise under reduced motion)
 *   2  hover-play: a still GIF inside a [data-hover-play] card plays while the card is hovered or holds focus, and
 *      returns to its still on leave; never under reduced motion
 *   3  reduced motion keeps every GIF still (a whole case page scrolled through)
 *   4  the lightbox opens from a figure, says "Image i of n", ← → step, Esc closes, and focus returns to the trigger
 *   5  a click on the file toggles fit ↔ 1:1 and a drag pans; a second click returns to fit
 *   6  the one pause button stops and restarts a GIF; a strip's media still opens the lightbox
 * Until WP2 lands the home cards, the card's `still` and `[data-hover-play]` (WP2's markup, SPEC-V2 §5.1) are put on
 * the home stub's GIF plates by an init script before any module runs.
 * Exit 1 if any check fails.
 */
import { withServer, browser, closeBrowser } from '../../../tools/shoot.mjs';

const port = process.argv.find((a) => a.startsWith('--port='))?.split('=')[1] ?? '4745';
process.env.SHOOT_PORT = port;
const CSBS = 'hc5LSNViBiB98sAACx272BNZYw.gif';
const CF = 'xVY62d93p5rA2uqmmKmIQwjR8I.gif';
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass, info }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? `  · ${info}` : ''}`); };

/** WP2's card markup on the home stub: the GIF plates become `still` inside a [data-hover-play] card */
function cardsInit() {
  new MutationObserver(() => {
    for (const p of document.querySelectorAll('[data-plate][data-kind="gif"]:not([data-still])')) {
      p.setAttribute('data-still', '');
      (p.closest('li') ?? p.parentElement).setAttribute('data-hover-play', '');
    }
  }).observe(document, { childList: true, subtree: true });
}

async function page(b, base, path, { reduced = false, noDecoder = false, cards = false, w = 1440, h = 900 } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  if (noDecoder) await ctx.addInitScript(() => { delete window.ImageDecoder; });
  if (cards) await ctx.addInitScript(cardsInit);
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(base + path, { waitUntil: 'networkidle' });
  return { ctx, pg, errors };
}

/** wait until the plate's still canvas holds a decoded frame; return its frame number and a pixel sample */
async function still(pg, file, timeout = 30000) {
  const sel = `[data-plate][data-file="${file}"]`;
  await pg.locator(sel).first().scrollIntoViewIfNeeded();
  await pg.waitForFunction((s) => !!document.querySelector(`${s} canvas.plate__poster`)?.dataset.pw, sel, { timeout });
  return pg.evaluate((s) => {
    const c = document.querySelector(`${s} canvas.plate__poster`);
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const pts = [];
    for (let gy = 1; gy < 16; gy++) for (let gx = 1; gx < 16; gx++) {
      const x = Math.floor((gx / 16) * c.width), y = Math.floor((gy / 16) * c.height), i = (y * c.width + x) * 4;
      pts.push(d[i], d[i + 1], d[i + 2]);
    }
    return { frame: Number(c.dataset.frame), w: c.width, h: c.height, hidden: c.hidden, pts, hasDecoder: 'ImageDecoder' in window };
  }, sel);
}
const diff = (a, b) => {
  let sum = 0, max = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; max = Math.max(max, d); }
  return { mean: sum / a.length, max };
};

await withServer(async (base) => {
  const b = await browser();

  // ── 1 · the gifuct-js still ──
  {
    const A = await page(b, base, '/', { cards: true });
    const a = await still(A.pg, CSBS);
    const B = await page(b, base, '/', { cards: true, noDecoder: true });
    const c = await still(B.pg, CSBS);
    const d = diff(a.pts, c.pts);
    ok('ImageDecoder present in the reference run, absent in the fallback run', a.hasDecoder && !c.hasDecoder);
    ok('gifuct-js: the CSBS still decodes to frame 17', c.frame === 17 && a.frame === 17 && !c.hidden, `frames ${a.frame} / ${c.frame}, ${c.w}×${c.h}`);
    ok('gifuct-js: sampled pixels match the ImageDecoder still', d.mean < 2 && d.max < 48, `mean Δ ${d.mean.toFixed(2)}, max Δ ${d.max}`);
    await A.ctx.close(); await B.ctx.close();
    const C = await page(b, base, '/csbs', { reduced: true });
    const e = await still(C.pg, CSBS);
    const D = await page(b, base, '/csbs', { reduced: true, noDecoder: true });
    const f = await still(D.pg, CSBS);
    const d2 = diff(e.pts, f.pts);
    ok('gifuct-js: the /csbs cover poster (frame 50) under reduced motion', e.frame === 50 && f.frame === 50 && d2.mean < 2, `mean Δ ${d2.mean.toFixed(2)}, max Δ ${d2.max}`);
    ok('no page errors (1)', [...C.errors, ...D.errors].length === 0, [...C.errors, ...D.errors].join(' | '));
    await C.ctx.close(); await D.ctx.close();
  }

  // ── 2 · hover-play ──
  {
    const { ctx, pg, errors } = await page(b, base, '/', { cards: true });
    const sel = `[data-plate][data-file="${CF}"]`;
    await still(pg, CF);
    const st = () => pg.evaluate((s) => { const p = document.querySelector(s); return { state: p.dataset.state, src: !!p.querySelector('img[data-gif]').getAttribute('src'), canvas: !p.querySelector('canvas.plate__poster').hidden, frame: p.querySelector('canvas.plate__poster').dataset.frame }; }, sel);
    const before = await st();
    ok('a still card GIF rests on its still frame (0), unmounted', before.state === 'paused' && !before.src && before.canvas && before.frame === '0', JSON.stringify(before));
    const box = await pg.locator(sel).boundingBox();
    await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await pg.waitForFunction((s) => document.querySelector(s).dataset.state === 'playing', sel, { timeout: 20000 }).catch(() => {});
    const on = await st();
    ok('hover-play: the GIF plays while its card is hovered', on.state === 'playing' && on.src && !on.canvas, JSON.stringify(on));
    await pg.mouse.move(5, 5);
    await pg.waitForTimeout(400);
    const off = await st();
    ok('hover-play: it returns to its still on leave', off.state === 'paused' && !off.src && off.canvas, JSON.stringify(off));
    // focus within the card plays it too (keyboard)
    await pg.evaluate((s) => { const li = document.querySelector(s).closest('[data-hover-play]'); const a = li.querySelector('a') ?? li; a.setAttribute('tabindex', a.getAttribute('tabindex') ?? '0'); a.focus(); }, sel);
    await pg.waitForFunction((s) => document.querySelector(s).dataset.state === 'playing', sel, { timeout: 20000 }).catch(() => {});
    ok('hover-play: focus within the card plays it', (await st()).state === 'playing');
    await pg.evaluate(() => document.activeElement.blur());
    await pg.waitForTimeout(400);
    ok('hover-play: blur returns it to its still', (await st()).state === 'paused');
    ok('no page errors (2)', errors.length === 0, errors.join(' | '));
    await ctx.close();
    const R = await page(b, base, '/', { cards: true, reduced: true });
    await still(R.pg, CF);
    const rb = await R.pg.locator(sel).boundingBox();
    await R.pg.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2);
    await R.pg.waitForTimeout(1500);
    const rs = await R.pg.evaluate((s) => document.querySelector(s).dataset.state, sel);
    ok('hover-play never runs under reduced motion', rs === 'paused', rs);
    await R.ctx.close();
  }

  // ── 3 · reduced motion keeps every GIF still ──
  for (const path of ['/cloudflare', '/pff', '/u-up', '/csbs']) {
    const { ctx, pg, errors } = await page(b, base, path, { reduced: true });
    const H = await pg.evaluate(() => document.body.scrollHeight);
    let playing = [];
    const stills = new Set();
    for (let y = 0; y < H; y += 500) {
      await pg.evaluate((y) => scrollTo(0, y), y);
      await pg.waitForTimeout(350);
      const now = await pg.evaluate(() => {
        const gifs = [...document.querySelectorAll('[data-plate][data-kind="gif"], [data-walk-stage]')];
        const moving = gifs.filter((p) => p.dataset.state === 'playing' || p.dataset.state === 'loading' || !!p.querySelector('img[data-gif][src], img[data-walk-img][src]'));
        const still = gifs.filter((p) => p.dataset.state === 'paused' && p.querySelector('canvas.plate__poster:not([hidden])'));
        return { moving: moving.map((p) => p.dataset.file ?? 'walk-stage'), still: still.map((p) => p.dataset.file) };
      });
      playing.push(...now.moving);
      for (const f of now.still) stills.add(f);
    }
    playing = [...new Set(playing)];
    const total = await pg.evaluate(() => new Set([...document.querySelectorAll('[data-plate][data-kind="gif"]')].map((p) => p.dataset.file)).size);
    ok(`reduced motion: no GIF moves on ${path}`, playing.length === 0, playing.join(', '));
    ok(`reduced motion: every GIF rests on its still on ${path}`, stills.size === total, `${stills.size}/${total} stills shown`);
    if (errors.length) ok(`no page errors on ${path}`, false, errors.join(' | '));
    await ctx.close();
  }

  // ── 4 · 5 · the lightbox ──
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const { ctx, pg, errors } = await page(b, base, '/cloudflare', { w, h });
    const trig = pg.locator('main button.plate__open[data-enlarge]').nth(3);
    await trig.scrollIntoViewIfNeeded();
    const label = await trig.getAttribute('aria-label');
    await trig.click();
    await pg.waitForFunction(() => document.querySelector('dialog.detail').open);
    await pg.waitForTimeout(400);
    const s0 = await pg.evaluate(() => {
      const before = { live: document.querySelector('[data-dt-live]').textContent, cap: document.querySelector('#dt-cap').textContent, focus: document.activeElement.getAttribute('aria-label') };
      // the page behind the modal dialog is inert: focus cannot move into it
      const behind = document.querySelector('main button.plate__open');
      behind.focus();
      return { ...before, inert: document.activeElement !== behind };
    });
    ok(`lightbox ${w}: opens from a figure, says which image, focus on Close, the page behind is inert`, /^Image 4 of \d+$/.test(s0.live) && s0.focus === 'Close' && !!s0.cap && s0.inert, JSON.stringify(s0));
    await pg.keyboard.press('ArrowRight');
    await pg.waitForTimeout(300);
    const s1 = await pg.evaluate(() => document.querySelector('[data-dt-live]').textContent);
    await pg.keyboard.press('ArrowLeft');
    await pg.waitForTimeout(300);
    const s2 = await pg.evaluate(() => document.querySelector('[data-dt-live]').textContent);
    await pg.keyboard.press('End');
    await pg.waitForTimeout(300);
    const s3 = await pg.evaluate(() => document.querySelector('[data-dt-live]').textContent);
    ok(`lightbox ${w}: → ← End step`, /^Image 5 of/.test(s1) && /^Image 4 of/.test(s2) && /^Image (\d+) of \1$/.test(s3), `${s1} / ${s2} / ${s3}`);
    await pg.keyboard.press('Home');
    await pg.waitForTimeout(300);
    // 5 · click the file → 1:1 at the pointer; drag pans; click → fit
    const r = await pg.locator('[data-dt-item]').boundingBox();
    const tf = () => pg.evaluate(() => document.querySelector('[data-dt-item]').style.transform);
    await pg.mouse.click(r.x + r.width * 0.5, r.y + r.height * 0.5);
    await pg.waitForTimeout(400);
    const z1 = await pg.evaluate(() => document.querySelector('dialog.detail').hasAttribute('data-zoomed'));
    const t1 = await tf();
    await pg.mouse.move(w / 2, h / 2); await pg.mouse.down(); await pg.mouse.move(w / 2 - 120, h / 2 - 60, { steps: 6 }); await pg.mouse.up();
    await pg.waitForTimeout(300);
    const t2 = await tf();
    const z2 = await pg.evaluate(() => document.querySelector('dialog.detail').hasAttribute('data-zoomed'));
    ok(`lightbox ${w}: a click toggles 1:1, a drag pans`, z1 && z2 && t1 !== t2, `${t1} → ${t2}`);
    await pg.mouse.click(w / 2, h / 2);
    await pg.waitForTimeout(400);
    ok(`lightbox ${w}: a second click returns to fit`, !(await pg.evaluate(() => document.querySelector('dialog.detail').hasAttribute('data-zoomed'))));
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(300);
    const s4 = await pg.evaluate(() => ({ open: document.querySelector('dialog.detail').open, focus: document.activeElement.getAttribute('aria-label') }));
    ok(`lightbox ${w}: Esc closes and focus returns to the trigger`, !s4.open && s4.focus === label, JSON.stringify(s4));
    ok(`no page errors (lightbox ${w})`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ── 6 · the pause button; a strip's media opens the lightbox ──
  {
    const { ctx, pg, errors } = await page(b, base, '/cloudflare');
    const sel = '[data-plate][data-kind="gif"]';
    const plate = pg.locator(sel).first();
    await plate.scrollIntoViewIfNeeded();
    await pg.waitForFunction((s) => document.querySelector(s).dataset.state === 'playing', sel, { timeout: 30000 }).catch(() => {});
    await plate.hover();
    const btn = plate.locator('[data-mc-pause]');
    const l0 = await btn.getAttribute('aria-label');
    await btn.click();
    await pg.waitForTimeout(500);
    const p1 = await pg.evaluate((s) => ({ state: document.querySelector(s).dataset.state, label: document.querySelector(`${s} [data-mc-pause]`).getAttribute('aria-label') }), sel);
    await btn.click();
    await pg.waitForFunction((s) => document.querySelector(s).dataset.state === 'playing', sel, { timeout: 30000 }).catch(() => {});
    const p2 = await pg.evaluate((s) => document.querySelector(s).dataset.state, sel);
    ok('the pause button pauses and plays a GIF (its name follows)', l0 === 'Pause' && p1.state === 'paused' && p1.label === 'Play' && p2 === 'playing', `${l0} → ${JSON.stringify(p1)} → ${p2}`);
    await ctx.close();
    const M = await page(b, base, '/cloudflare', { w: 390, h: 844 });
    const strip = M.pg.locator('[data-strip].strip--image').first();
    await strip.scrollIntoViewIfNeeded();
    await M.pg.waitForTimeout(400);
    const sb = await strip.boundingBox();
    await M.pg.mouse.click(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await M.pg.waitForTimeout(600);
    ok('390: a tap on a strip\'s media opens the lightbox', await M.pg.evaluate(() => document.querySelector('dialog.detail').open));
    ok('no page errors (6)', [...errors, ...M.errors].length === 0, [...errors, ...M.errors].join(' | '));
    await M.ctx.close();
  }
});
await closeBrowser();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
