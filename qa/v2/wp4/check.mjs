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
 *   7  Save-Data (navigator.connection.saveData): a still card GIF still shows its still frame (with ImageDecoder and
 *      with gifuct-js), while a moving GIF waits on its ground with ▶ and loads nothing
 *   8  loading: a GIF shows its first frames before its last byte (20 Mbps), its button says Pause meanwhile, and a press
 *      on it pauses (and says Play)
 *   9  the lightbox keeps her GIF's alt in the accessibility tree while a still stands in (reduced motion; after Pause),
 *      opens on a still (never an empty box) and stops the motion on the press; zoomed, the ‹ › leave the tab order
 *  10  the Highlights player under reduced motion: selecting a step (arrows, a click) never starts motion; its ▶ does;
 *      printed from a wide window, every step prints with its file
 *  11  without ImageDecoder no long task over 200 ms while scrolling /cloudflare and /pff (the still decodes in a Worker)
 *  12  the Highlights player's GIF step (10 MB) paints its first frames before its last byte (20 Mbps), saying Pause
 *  13  the player's pause disc never overlaps her screen (1024, 1180, 1440; motion on and reduced; every step)
 *  14  the sticky phone (/u-up, 5 Mbps): while its GIF loads the stage says Pause (never an idle ▶), and the phone shows
 *      its first pixels before the file has fully arrived
 *  15  the lightbox at 834, 1024 and 1180 never opens a figure narrower than it is on the page (when its page size fits)
 *  16  the lightbox caption carries no duplicate id and nothing focusable (/csbs, /orbit, /fun, every figure); device
 *      files keep their clip and no hair box (/fun, /u-up); at 390 the pause disc is never on the file (/pff)
 * Until WP2 lands the home cards, the card's `still` and `[data-hover-play]` (WP2's markup, SPEC-V2 §5.1) are put on
 * the home stub's GIF plates by an init script before any module runs.
 * Exit 1 if any check fails.
 */
import { withServer, browser, closeBrowser } from '../../../tools/shoot.mjs';

const port = process.argv.find((a) => a.startsWith('--port='))?.split('=')[1] ?? '4745';
// --only=7,9: run those sections only
const only = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1]?.split(',').map(Number);
const run = (n) => !only || only.includes(n);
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

/** Save-Data, as the head script reads it */
function saveDataInit() {
  Object.defineProperty(Navigator.prototype, 'connection', { configurable: true, get: () => ({ saveData: true, effectiveType: '4g', addEventListener() {}, removeEventListener() {} }) });
}

/** every long task, from navigation on */
function longTaskInit() {
  window.__long = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ t: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true }); } catch { /* unsupported */ }
}

async function page(b, base, path, { reduced = false, noDecoder = false, cards = false, save = false, longTasks = false, w = 1440, h = 900 } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  if (noDecoder) await ctx.addInitScript(() => { delete window.ImageDecoder; });
  if (cards) await ctx.addInitScript(cardsInit);
  if (save) await ctx.addInitScript(saveDataInit);
  if (longTasks) await ctx.addInitScript(longTaskInit);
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
  if (run(1)) {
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
  if (run(2)) {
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
  if (run(3)) for (const path of ['/cloudflare', '/pff', '/u-up', '/csbs']) {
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
  if (run(4)) for (const [w, h] of [[1440, 900], [390, 844]]) {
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
    // zoomed, the faded ‹ › are out of the tab order: Tab from Close never lands on an invisible button
    const navOut = await pg.evaluate(() => {
      const d = document.querySelector('dialog.detail');
      const nav = [...d.querySelectorAll('[data-dt-act="prev"], [data-dt-act="next"]')];
      d.querySelector('[data-dt-act="close"]').focus();
      return nav.every((b) => b.inert);
    });
    const reach = [];
    for (let i = 0; i < 4; i++) { await pg.keyboard.press('Tab'); reach.push(await pg.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName)); }
    ok(`lightbox ${w}: zoomed, the ‹ › are inert and Tab never reaches them`, z1 && navOut && !reach.some((l) => /Previous|Next image/.test(l ?? '')), reach.join(' → '));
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
  if (run(6)) {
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

  // ── 7 · Save-Data ──
  if (run(7)) for (const noDecoder of [false, true]) {
    const { ctx, pg, errors } = await page(b, base, '/', { cards: true, save: true, noDecoder });
    const saved = await pg.evaluate(() => document.documentElement.hasAttribute('data-save'));
    const out = [];
    for (const [file, frame] of [[CF, 0], [CSBS, 17]]) {
      let r;
      try { r = await still(pg, file, 40000); } catch { r = { frame: -1, hidden: true }; }
      const st = await pg.evaluate((f) => { const p = document.querySelector(`[data-plate][data-file="${f}"]`); return { state: p.dataset.state, src: !!p.querySelector('img[data-gif]').getAttribute('src') }; }, file);
      out.push(r.frame === frame && !r.hidden && st.state === 'paused' && !st.src);
    }
    ok(`Save-Data${noDecoder ? ' (gifuct-js)' : ''}: the still cards show their stills (0 and 17), unmounted`, saved && out.every(Boolean), JSON.stringify(out));
    ok(`no page errors (7${noDecoder ? 'b' : 'a'})`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  if (run(7)) {
    const { ctx, pg } = await page(b, base, '/cloudflare', { save: true });
    const sel = '#prototype-0 [data-plate][data-kind="gif"]';
    await pg.locator(sel).scrollIntoViewIfNeeded();
    await pg.waitForTimeout(1500);
    const r = await pg.evaluate((s) => { const p = document.querySelector(s); const b = p.querySelector('[data-mc-pause]'); return { state: p.dataset.state, src: !!p.querySelector('img[data-gif]').getAttribute('src'), label: b.getAttribute('aria-label'), op: getComputedStyle(b.closest('.mc')).opacity }; }, sel);
    ok('Save-Data: a moving GIF waits on its ground with a visible ▶ "Play", loading nothing', r.state === 'paused' && !r.src && r.label === 'Play' && r.op === '1', JSON.stringify(r));
    await ctx.close();
  }

  // ── 8 · loading: frames before the last byte; the button says Pause ──
  if (run(8)) {
    const { ctx, pg, errors } = await page(b, base, '/cloudflare');
    const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 20e6 / 8, uploadThroughput: 2e6 / 8 });
    const sel = '#prototype-1 [data-plate][data-kind="gif"]';
    await pg.locator(sel).scrollIntoViewIfNeeded();
    const t0 = Date.now();
    const seen = [];
    let shownAt = -1;
    while (Date.now() - t0 < 6000) {
      const r = await pg.evaluate((s) => {
        const p = document.querySelector(s);
        const img = p.querySelector('img[data-gif]');
        const b = p.querySelector('[data-mc-pause]');
        return { state: p.dataset.state, label: b.getAttribute('aria-label'), mcPlaying: b.closest('.mc').hasAttribute('data-playing'), nw: img.naturalWidth, op: getComputedStyle(img).opacity, complete: img.complete };
      }, sel);
      seen.push(r);
      if (shownAt < 0 && r.nw > 0 && r.op === '1' && r.state === 'loading') shownAt = Date.now() - t0;
      if (r.state === 'playing') break;
      await pg.waitForTimeout(250);
    }
    const loading = seen.filter((r) => r.state === 'loading');
    ok('loading (20 Mbps): her GIF paints its first frames before its last byte', shownAt >= 0, `shown at ${shownAt} ms; ${loading.length} loading samples`);
    ok('loading: the button says Pause (hover or focus only) while the GIF is on its way', loading.length > 0 && loading.every((r) => r.label === 'Pause' && r.mcPlaying), JSON.stringify(loading.slice(0, 2)));
    // a press while it loads pauses it, and the button then says Play
    const st = await pg.evaluate((s) => document.querySelector(s).dataset.state, sel);
    await pg.locator(sel).hover();
    await pg.locator(`${sel} [data-mc-pause]`).click();
    await pg.waitForTimeout(300);
    const after = await pg.evaluate((s) => { const p = document.querySelector(s); return { state: p.dataset.state, label: p.querySelector('[data-mc-pause]').getAttribute('aria-label') }; }, sel);
    ok('loading: a press on Pause pauses it, and it then says Play', after.state === 'paused' && after.label === 'Play', `${st} → ${JSON.stringify(after)}`);
    ok('no page errors (8)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ── 9 · the lightbox and a GIF's still ──
  if (run(9)) {
    const gifSel = '#prototype-0 [data-plate][data-kind="gif"]';
    const R = await page(b, base, '/cloudflare', { reduced: true });
    const file = await R.pg.evaluate((s) => document.querySelector(s).dataset.file, gifSel);
    const alt = await R.pg.evaluate((s) => document.querySelector(`${s} img[data-gif]`).alt, gifSel);
    await still(R.pg, file);
    await R.pg.locator(`${gifSel} button.plate__open`).click();
    await R.pg.waitForFunction(() => document.querySelector('dialog.detail').open);
    await R.pg.waitForTimeout(250);
    const r0 = await R.pg.evaluate(() => { const box = document.querySelector('[data-dt-item]'); const c = box.querySelector('[data-dt-poster]'); return { state: box.dataset.state, poster: !c.hidden && c.width > 0, label: document.querySelector('[data-dt-act="toggle"]').getAttribute('aria-label') }; });
    const aria0 = await R.pg.locator('dialog.detail').ariaSnapshot();
    ok('lightbox, reduced motion: a GIF opens on a still at once (the page plate\'s), ▶ "Play"', r0.poster && r0.state === 'paused' && r0.label === 'Play', JSON.stringify(r0));
    ok('lightbox, reduced motion: her alt stays in the dialog\'s accessibility tree', aria0.includes(`img "${alt.slice(0, 40)}`), aria0.split('\n').filter((l) => /img/.test(l)).join(' | ') || aria0.slice(0, 200));
    await R.pg.waitForFunction(() => { const c = document.querySelector('[data-dt-poster]'); return c.width === Number(document.querySelector('[data-dt-img]').getAttribute('width')); }, null, { timeout: 30000 }).catch(() => {});
    const native = await R.pg.evaluate(() => { const c = document.querySelector('[data-dt-poster]'); return { w: c.width, nw: Number(document.querySelector('[data-dt-img]').getAttribute('width')), src: !!document.querySelector('[data-dt-img]').getAttribute('src') }; });
    ok('lightbox, reduced motion: the native-size poster replaces the seed, and the file never moves', native.w === native.nw && !native.src, JSON.stringify(native));
    ok('no page errors (9a)', R.errors.length === 0, R.errors.join(' | '));
    await R.ctx.close();

    const M = await page(b, base, '/cloudflare');
    await M.pg.locator(gifSel).scrollIntoViewIfNeeded();
    await M.pg.waitForFunction((s) => document.querySelector(s).dataset.state === 'playing', gifSel, { timeout: 30000 }).catch(() => {});
    await M.pg.locator(`${gifSel} button.plate__open`).click();
    await M.pg.waitForFunction(() => document.querySelector('[data-dt-item]')?.dataset.state === 'playing', null, { timeout: 30000 }).catch(() => {});
    const playing = await M.pg.evaluate(() => document.querySelector('[data-dt-item]').dataset.state);
    await M.pg.locator('[data-dt-act="toggle"]').click();
    const r1 = await M.pg.evaluate(() => { const c = document.querySelector('[data-dt-poster]'); const i = document.querySelector('[data-dt-img]'); return { poster: !c.hidden && c.width > 0, src: !!i.getAttribute('src'), state: document.querySelector('[data-dt-item]').dataset.state, label: document.querySelector('[data-dt-act="toggle"]').getAttribute('aria-label') }; });
    const aria1 = await M.pg.locator('dialog.detail').ariaSnapshot();
    ok('lightbox: Pause stops the motion at once (a still is up, the file unmounted)', playing === 'playing' && r1.poster && !r1.src && r1.label === 'Play', `${playing} → ${JSON.stringify(r1)}`);
    ok('lightbox: after Pause her alt stays in the dialog\'s accessibility tree', aria1.includes(`img "${alt.slice(0, 40)}`), aria1.split('\n').filter((l) => /img/.test(l)).join(' | ') || aria1.slice(0, 200));
    await M.pg.locator('[data-dt-act="toggle"]').click();
    await M.pg.waitForFunction(() => document.querySelector('[data-dt-item]').dataset.state === 'playing', null, { timeout: 30000 }).catch(() => {});
    const r2 = await M.pg.evaluate(() => ({ state: document.querySelector('[data-dt-item]').dataset.state, poster: !document.querySelector('[data-dt-poster]').hidden, label: document.querySelector('[data-dt-act="toggle"]').getAttribute('aria-label') }));
    ok('lightbox: Play takes the motion back over the still', r2.state === 'playing' && !r2.poster && r2.label === 'Pause', JSON.stringify(r2));
    ok('no page errors (9b)', M.errors.length === 0, M.errors.join(' | '));
    await M.ctx.close();
  }

  // ── 10 · the Highlights player under reduced motion ──
  if (run(10)) {
    const { ctx, pg, errors } = await page(b, base, '/pff', { reduced: true });
    await pg.locator('[data-player]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(1200);
    const st = () => pg.evaluate(() => [...document.querySelectorAll('[data-player-panel]')].map((p) => {
      const plate = p.querySelector('[data-plate]');
      const v = plate.querySelector('video');
      return { state: plate.dataset.state, moving: v ? !v.paused : !!plate.querySelector('img[data-gif]').getAttribute('src') };
    }));
    await pg.locator('[data-player-tab="0"]').focus();
    await pg.keyboard.press('ArrowDown');
    await pg.waitForTimeout(1500);
    const s1 = await st();
    await pg.locator('[data-player-tab="3"]').click();
    await pg.waitForTimeout(1500);
    const s3 = await st();
    ok('player, reduced motion: ArrowDown and a click select a step without starting it', !s1.some((x) => x.moving) && !s3.some((x) => x.moving), JSON.stringify([s1[1], s3[3]]));
    await pg.locator('[data-player-panel="3"] [data-mc-pause]').click();
    await pg.waitForTimeout(1500);
    const s4 = await st();
    ok('player, reduced motion: the step\'s own ▶ plays it', s4[3].moving, JSON.stringify(s4[3]));
    ok('no page errors (10)', errors.length === 0, errors.join(' | '));
    await ctx.close();
    // print (from a ≥ 1024 window): every step prints, stacked, each with its file attached
    const P = await page(b, base, '/pff');
    await P.pg.locator('[data-player]').scrollIntoViewIfNeeded();
    await P.pg.waitForTimeout(1500);
    await P.pg.evaluate(() => dispatchEvent(new Event('beforeprint')));
    await P.pg.emulateMedia({ media: 'print' });
    await P.pg.waitForTimeout(800);
    const pr = await P.pg.evaluate(() => [...document.querySelectorAll('[data-player-panel]')].map((p) => ({ shown: getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().height > 100, src: !!p.querySelector('.plate__media:not(.plate__media--ns)').getAttribute('src') })));
    ok('player, print: all five steps print, each with its file', pr.length === 5 && pr.every((x) => x.shown && x.src), JSON.stringify(pr));
    await P.ctx.close();
  }

  // ── 11 · no long tasks without ImageDecoder ──
  if (run(11)) for (const [path, reduced] of [['/cloudflare', false], ['/cloudflare', true], ['/pff', false]]) {
    const { ctx, pg, errors } = await page(b, base, path, { noDecoder: true, longTasks: true, reduced });
    await pg.waitForTimeout(500);
    const from = await pg.evaluate(() => performance.now());
    const H = await pg.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < H; y += 450) { await pg.evaluate((y) => scrollTo(0, y), y); await pg.waitForTimeout(400); }
    await pg.waitForTimeout(4000);
    const long = await pg.evaluate((f) => window.__long.filter((e) => e.t >= f).map((e) => Math.round(e.d)), from);
    const worst = Math.max(0, ...long);
    ok(`no ImageDecoder${reduced ? ', reduced motion' : ''}: no long task over 200 ms while scrolling ${path}`, worst <= 200, `${long.length} long tasks, worst ${worst} ms`);
    if (errors.length) ok(`no page errors on ${path} (11)`, false, errors.join(' | '));
    await ctx.close();
  }

  // ── 12 · the player's GIF step paints as it streams ──
  if (run(12)) {
    const { ctx, pg, errors } = await page(b, base, '/pff');
    const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 20e6 / 8, uploadThroughput: 2e6 / 8 });
    const sel = '[data-player-panel="0"] [data-plate]';
    await pg.locator('[data-player]').scrollIntoViewIfNeeded();
    const t0 = Date.now();
    const seen = [];
    let shownAt = -1;
    while (Date.now() - t0 < 8000) {
      const r = await pg.evaluate((s) => {
        const p = document.querySelector(s);
        const img = p.querySelector('img[data-gif]');
        const bt = p.querySelector('[data-mc-pause]');
        return { state: p.dataset.state, label: bt.getAttribute('aria-label'), src: !!img.getAttribute('src'), nw: img.naturalWidth, op: getComputedStyle(img).opacity, complete: img.complete };
      }, sel);
      seen.push(r);
      if (shownAt < 0 && r.src && r.nw > 0 && r.op === '1' && !r.complete) shownAt = Date.now() - t0;
      if (r.state === 'playing' || (r.src && r.complete)) break;
      await pg.waitForTimeout(200);
    }
    const loading = seen.filter((r) => r.state === 'loading');
    ok('player (20 Mbps): the GIF step paints its first frames before its last byte', shownAt >= 0, `shown at ${shownAt} ms; ${seen.length} samples; last ${JSON.stringify(seen.at(-1))}`);
    ok('player: the GIF step says Pause while it loads', loading.length > 0 && loading.every((r) => r.label === 'Pause'), JSON.stringify(loading.slice(0, 2)));
    ok('no page errors (12)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ── 13 · the player's disc is never on her screen ──
  if (run(13)) for (const reduced of [false, true]) for (const w of [1024, 1180, 1440]) {
    const { ctx, pg, errors } = await page(b, base, '/pff', { reduced, w, h: w === 1024 ? 768 : 900 });
    await pg.locator('[data-player]').scrollIntoViewIfNeeded();
    const n = await pg.evaluate(() => document.querySelectorAll('[data-player-panel]').length);
    const hits = [];
    for (let i = 0; i < n; i++) {
      await pg.locator(`[data-player-tab="${i}"]`).click();
      await pg.waitForTimeout(150);
      const r = await pg.evaluate((i) => {
        const p = document.querySelector(`[data-player-panel="${i}"]`);
        const a = p.querySelector('[data-mc-pause]').getBoundingClientRect();
        const v = p.querySelector('.plate__view').getBoundingClientRect();
        const ix = Math.min(a.right, v.right) - Math.max(a.left, v.left);
        const iy = Math.min(a.bottom, v.bottom) - Math.max(a.top, v.top);
        return { i, over: ix > 0 && iy > 0 ? `${Math.round(ix)}×${Math.round(iy)}` : '' };
      }, i);
      if (r.over) hits.push(r);
    }
    ok(`player ${w}${reduced ? ', reduced' : ''}: the pause disc never overlaps her screen (${n} steps)`, n === 5 && hits.length === 0, JSON.stringify(hits));
    if (errors.length) ok(`no page errors (13, ${w})`, false, errors.join(' | '));
    await ctx.close();
  }

  // ── 14 · the sticky phone while its GIF loads ──
  if (run(14)) {
    const { ctx, pg, errors } = await page(b, base, '/u-up');
    const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 5e6 / 8, uploadThroughput: 1e6 / 8 });
    await pg.locator('[data-walk]').first().scrollIntoViewIfNeeded();
    const t0 = Date.now();
    const seen = [];
    let shownAt = -1;
    while (Date.now() - t0 < 8000) {
      const r = await pg.evaluate(() => {
        const st = document.querySelector('[data-walk-stage]');
        const on = st.querySelector('[data-walk-view][data-on] img');
        const any = [...st.querySelectorAll('[data-walk-view] img')].find((i) => i.getAttribute('src'));
        return { state: st.dataset.state, label: st.querySelector('[data-mc-pause]').getAttribute('aria-label'), on: !!on, complete: any ? any.complete : null, src: !!any };
      });
      seen.push(r);
      if (shownAt < 0 && r.on && r.complete === false) shownAt = Date.now() - t0;
      if (r.complete) break;
      await pg.waitForTimeout(150);
    }
    const before = seen.filter((r) => r.src && !r.complete);
    ok('sticky phone (5 Mbps): never an idle ▶ while its GIF is on its way (it says Pause)', before.length > 0 && before.every((r) => r.state !== 'idle' && r.label === 'Pause'), JSON.stringify(before.slice(0, 2)));
    ok('sticky phone: the phone shows its first pixels before the file has fully arrived', shownAt >= 0, `shown at ${shownAt} ms; ${seen.length} samples`);
    ok('no page errors (14)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ── 15 · the lightbox on tablets: never smaller than the page ──
  if (run(15)) for (const [w, h] of [[834, 1112], [1024, 768], [1180, 820]]) for (const path of ['/cloudflare', '/pff']) {
    const { ctx, pg, errors } = await page(b, base, path, { w, h, reduced: true });
    const n = await pg.evaluate(() => document.querySelectorAll('main [data-plate] button.plate__open[data-enlarge]').length);
    const bad = [];
    let checked = 0;
    for (let i = 0; i < n; i++) {
      const pre = await pg.evaluate((i) => {
        const bt = document.querySelectorAll('main [data-plate] button.plate__open[data-enlarge]')[i];
        const plate = bt.closest('[data-plate]');
        if (plate.closest('[hidden]') || !bt.checkVisibility()) return null;
        bt.scrollIntoView({ block: 'center', behavior: 'instant' });
        const v = (plate.querySelector('.plate__dev') ?? plate.querySelector('.plate__view')).getBoundingClientRect();
        return { w: v.width, h: v.height, label: bt.getAttribute('aria-label') };
      }, i);
      if (!pre || pre.w < 40) continue;
      await pg.evaluate((i) => document.querySelectorAll('main [data-plate] button.plate__open[data-enlarge]')[i].click(), i);
      await pg.waitForFunction(() => document.querySelector('dialog.detail').open);
      await pg.waitForTimeout(120);
      const lb = await pg.evaluate(() => {
        const box = document.querySelector('[data-dt-item]');
        const r = box.getBoundingClientRect();
        const cap = document.querySelector('[data-dt-cap]');
        const capH = cap.hidden ? 0 : cap.getBoundingClientRect().height;
        return { w: r.width, h: r.height, nw: parseFloat(box.style.width), vh: innerHeight, capH };
      });
      await pg.keyboard.press('Escape');
      await pg.waitForFunction(() => !document.querySelector('dialog.detail').open);
      const maxH = Math.min(lb.vh * 0.86, lb.vh - 72 - 76 - (lb.capH ? 12 + lb.capH : 0));
      if (pre.h > maxH) continue; // its page size does not fit the window's height
      checked++;
      if (lb.w < pre.w - 1 && lb.w < lb.nw - 1) bad.push(`${pre.label}: ${Math.round(pre.w)} → ${Math.round(lb.w)}`);
    }
    ok(`lightbox ${w}: ${path} figures open at least as wide as on the page (${checked} checked)`, checked > 0 && bad.length === 0, bad.slice(0, 4).join(' | '));
    if (errors.length) ok(`no page errors (15, ${w} ${path})`, false, errors.join(' | '));
    await ctx.close();
  }

  // ── 16 · the lightbox caption, device frames, the disc at 390 ──
  if (run(16)) {
    for (const path of ['/csbs', '/orbit', '/fun']) {
      const { ctx, pg, errors } = await page(b, base, path, { reduced: true });
      await pg.evaluate(() => document.querySelector('main [data-plate] button.plate__open[data-enlarge]').click());
      await pg.waitForFunction(() => document.querySelector('dialog.detail').open);
      const n = await pg.evaluate(() => document.querySelectorAll('main [data-plate] button.plate__open[data-enlarge]').length);
      const bad = new Set();
      for (let i = 0; i < n; i++) {
        await pg.waitForTimeout(60);
        const r = await pg.evaluate(() => {
          const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
          const dup = ids.filter((x, k) => ids.indexOf(x) !== k);
          const foc = document.querySelectorAll('[data-dt-cap] :is(a[href], button, input, [tabindex])').length;
          return { dup, foc, live: document.querySelector('[data-dt-live]').textContent };
        });
        for (const d of r.dup) bad.add(`dup #${d}`);
        if (r.foc) bad.add(`focusable in caption (${r.live || i})`);
        await pg.keyboard.press('ArrowRight');
      }
      ok(`lightbox caption on ${path}: no duplicate ids, nothing focusable (${n} figures)`, bad.size === 0, [...bad].slice(0, 6).join(' | '));
      if (errors.length) ok(`no page errors (16, ${path})`, false, errors.join(' | '));
      await ctx.close();
    }
    for (const [path, sel] of [['/fun', '.plate--phone-video'], ['/u-up', '.plate--phone-baked']]) {
      const { ctx, pg, errors } = await page(b, base, path, { reduced: true });
      const found = await pg.evaluate((sel) => {
        const bt = document.querySelector(`main ${sel} button.plate__open[data-enlarge]`) ?? document.querySelector(`main [data-plate]:has(${sel}) button.plate__open[data-enlarge]`);
        if (!bt) return false;
        bt.click();
        return true;
      }, sel);
      if (!found) { ok(`lightbox device frame on ${path}`, false, `no ${sel} trigger`); await ctx.close(); continue; }
      await pg.waitForFunction(() => document.querySelector('dialog.detail').open);
      await pg.waitForTimeout(200);
      const r = await pg.evaluate(() => {
        const box = document.querySelector('[data-dt-item]');
        const cs = getComputedStyle(box);
        const a = document.querySelector('[data-dt-mc]').getBoundingClientRect();
        const v = box.getBoundingClientRect();
        const over = Math.min(a.right, v.right) > Math.max(a.left, v.left) && Math.min(a.bottom, v.bottom) > Math.max(a.top, v.top);
        return { clip: cs.clipPath, outline: cs.outlineStyle, device: box.hasAttribute('data-device'), over, kind: box.dataset.kind };
      });
      ok(`lightbox device frame on ${path}: clipped as on the page, no hair box, the disc beside it`, r.clip !== 'none' && r.outline === 'none' && r.device && !r.over, JSON.stringify(r));
      if (errors.length) ok(`no page errors (16, ${path} device)`, false, errors.join(' | '));
      await ctx.close();
    }
    {
      const { ctx, pg, errors } = await page(b, base, '/pff', { w: 390, h: 844, reduced: true });
      await pg.evaluate(() => document.querySelector('[data-player-panel="1"] button.plate__open[data-enlarge]').click());
      await pg.waitForFunction(() => document.querySelector('dialog.detail').open);
      await pg.waitForTimeout(200);
      const r = await pg.evaluate(() => {
        const a = document.querySelector('[data-dt-mc]').getBoundingClientRect();
        const v = document.querySelector('[data-dt-item]').getBoundingClientRect();
        const c = document.querySelector('[data-dt-cap]').getBoundingClientRect();
        const hit = (x) => Math.min(a.right, x.right) > Math.max(a.left, x.left) && Math.min(a.bottom, x.bottom) > Math.max(a.top, x.top);
        return { onFile: hit(v), onCap: hit(c), kind: document.querySelector('[data-dt-item]').dataset.kind, disc: [Math.round(a.left), Math.round(a.top)], inView: a.bottom <= innerHeight && a.top >= 0 };
      });
      ok('lightbox 390: the pause disc sits in the foot row, on neither the file nor its caption', r.kind !== 'image' && !r.onFile && !r.onCap && r.inView, JSON.stringify(r));
      if (errors.length) ok('no page errors (16, 390)', false, errors.join(' | '));
      await ctx.close();
    }
  }
});
await closeBrowser();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
