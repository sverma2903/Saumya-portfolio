#!/usr/bin/env node
/**
 * qa/v2/wp5/check.mjs · v2 WP5. A browser check of /about and /fun on the built dist/ (SPEC-V2 §5.3, §5.4, §9 WP5
 * acceptance 2), run until WP6's tools/passes.mjs covers these routes:
 *   · reflow: no horizontal scroll at 320, 390, 700, 834, 1024, 1280 and 1440 px
 *   · About: the portrait untransformed and unfiltered; the three covers at one height; the sketches at their native
 *     aspect, the first hang row filling the column, no row taller than the row above, `uEhkOC` within its 240 px cap;
 *     below 768 the three 2-up rows each fill the salon (within 3 %); a cover's and a sketch's focus ring is drawn
 *     round it (outside the media), never over her pixels
 *   · Play: stage aspects 4:5 (row A, and every stage below 1024) and 3:2 (row B at ≥ 1024; the fifth item at
 *     640–1023); ExpressLanes scaled 1.2×; Teachable paused, with no src, after the page settles
 *
 *   node qa/v2/wp5/check.mjs [--port=N]     (exit 1 on any failure)
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const port = process.argv.find((a) => a.startsWith('--port='))?.split('=')[1];
if (port) process.env.SHOOT_PORT = port;
const { withServer, browser, closeBrowser } = await import(pathToFileURL(path.join(ROOT, 'tools/shoot.mjs')).href);

const WIDTHS = [320, 390, 700, 834, 1024, 1280, 1440];
const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };

await withServer(async (base) => {
  const b = await browser();
  for (const w of WIDTHS) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    const pg = await ctx.newPage();
    for (const route of ['/about', '/fun']) {
      await pg.goto(base + route, { waitUntil: 'networkidle' });
      // walk the page so lazy media load, then settle
      const H = await pg.evaluate(() => document.body.scrollHeight);
      for (let y = 0; y < H; y += 700) { await pg.evaluate((v) => scrollTo(0, v), y); await pg.waitForTimeout(60); }
      await pg.evaluate(() => scrollTo(0, 0));
      await pg.waitForTimeout(600);
      const sw = await pg.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      ok(sw[0] <= sw[1], `${route} @${w}: horizontal scroll (${sw[0]} > ${sw[1]})`);

      if (route === '/about') {
        const r = await pg.evaluate(() => {
          const rect = (el) => el.getBoundingClientRect();
          const img = document.querySelector('.portrait img');
          const cs = getComputedStyle(img);
          const books = [...document.querySelectorAll('#historical-fiction .book img.plate__media')].map((i) => rect(i).height);
          const salon = document.querySelector('.salon');
          const sk = [...document.querySelectorAll('#sketching figure.sk')].map((f) => {
            const i = f.querySelector('img.plate__media');
            const r = rect(i);
            return { file: i.getAttribute('src').split('/').pop(), w: r.width, h: r.height, top: Math.round(r.top + scrollY), left: r.left, a: i.naturalWidth / i.naturalHeight, done: i.complete && i.naturalWidth > 0 };
          });
          return { tr: [cs.transform, cs.filter, cs.clipPath, getComputedStyle(img.closest('.portrait')).transform], books, sk, salonW: rect(salon).width, salonL: rect(salon).left };
        });
        ok(r.tr.every((v) => v === 'none'), `/about @${w}: portrait transformed/filtered/clipped ${r.tr}`);
        ok(r.books.length === 3 && Math.max(...r.books) - Math.min(...r.books) < 0.6, `/about @${w}: covers not one height ${r.books}`);
        for (const s of r.sk) {
          ok(s.done, `/about @${w}: ${s.file} not loaded`);
          if (s.done) ok(Math.abs(s.w / s.h - s.a) / s.a < 0.01, `/about @${w}: ${s.file} shown at ${(s.w / s.h).toFixed(3)}, native ${s.a.toFixed(3)}`);
        }
        const ue = r.sk.find((s) => s.file.startsWith('uEhkOC'));
        ok(ue.w <= 240.5, `/about @${w}: uEhkOC ${ue.w.toFixed(1)} px wide, over its 240 px cap`);
        // rows by top edge
        const rows = [...new Set(r.sk.map((s) => s.top))].sort((x, y) => x - y).map((t) => r.sk.filter((s) => s.top === t));
        const want = w >= 768 ? [4, 3] : [2, 2, 2, 1];
        ok(JSON.stringify(rows.map((x) => x.length)) === JSON.stringify(want), `/about @${w}: hang rows ${rows.map((x) => x.length)} ≠ ${want}`);
        rows.forEach((row, i) => {
          const h = Math.max(...row.map((s) => s.h));
          if (i > 0) ok(h <= Math.max(...rows[i - 1].map((s) => s.h)) + 0.5, `/about @${w}: hang row ${i + 1} taller than the row above`);
          const right = Math.max(...row.map((s) => s.left + s.w));
          ok(right <= r.salonL + r.salonW + 0.5, `/about @${w}: hang row ${i + 1} overflows the column`);
        });
        const first = rows[0];
        const fill = Math.max(...first.map((s) => s.left + s.w)) - r.salonL;
        // the first row fills the column unless uEhkOC's cap holds it back
        ok(fill >= r.salonW - 1 || ue.w >= 239.5, `/about @${w}: first hang row ${fill.toFixed(1)} of ${r.salonW.toFixed(1)} px`);
        // below 768 the 2-up rows are justified: each fills the salon (no giant first row over a ragged staircase)
        if (w < 768) rows.slice(0, 3).forEach((row, i) => {
          const f = Math.max(...row.map((s) => s.left + s.w)) - r.salonL;
          ok(f >= r.salonW * 0.97, `/about @${w}: hang row ${i + 1} fills ${f.toFixed(1)} of ${r.salonW.toFixed(1)} px`);
        });
        // the enlarge ring of a cover and of a sketch sits round the media, outside it (her dark covers and cloth)
        for (const sel of ['#historical-fiction .book', '#sketching figure.sk']) {
          await pg.focus(`${sel} button.plate__open`);
          const fr = await pg.evaluate((q) => {
            const btn = document.activeElement;
            const host = btn.closest(q);
            const bs = getComputedStyle(btn), hs = getComputedStyle(host);
            return { fv: btn.matches(':focus-visible'), btn: bs.outlineStyle, host: hs.outlineStyle, w: hs.outlineWidth, off: hs.outlineOffset };
          }, sel);
          ok(fr.fv && fr.btn === 'none' && fr.host === 'solid' && fr.w === '2px' && fr.off === '3px', `/about @${w}: ${sel} focus ring not outside the media ${JSON.stringify(fr)}`);
        }
        await pg.evaluate(() => document.activeElement?.blur());
      }

      if (route === '/fun') {
        const r = await pg.evaluate(() => [...document.querySelectorAll('ul.play article.play__item')].map((a) => {
          const st = a.querySelector('.play__stage').getBoundingClientRect();
          const v = a.querySelector('video[data-vid]');
          const sc = a.querySelector('.play__plate--scaled');
          return { key: a.id, ar: st.width / st.height, video: v ? { paused: v.paused, src: v.getAttribute('src') } : null, scale: sc ? getComputedStyle(sc).scale : null };
        }));
        const want = r.map((it, i) => (w >= 1024 ? (i >= 3 ? 1.5 : 0.8) : w >= 640 && i === 4 ? 1.5 : 0.8));
        r.forEach((it, i) => ok(Math.abs(it.ar - want[i]) < 0.01, `/fun @${w}: ${it.key} stage ${it.ar.toFixed(3)} ≠ ${want[i]}`));
        const t = r.find((it) => it.key === 'play-teachable');
        ok(t.video && t.video.paused && !t.video.src, `/fun @${w}: Teachable is playing or loaded (${JSON.stringify(t.video)})`);
        ok(r.find((it) => it.key === 'play-expresslanes').scale === '1.2', `/fun @${w}: ExpressLanes not at 1.2×`);
      }
    }
    await ctx.close();
  }
});
await closeBrowser();
if (fails.length) {
  console.log(`FAIL (${fails.length})\n  ${fails.join('\n  ')}`);
  process.exit(1);
}
console.log(`ok: /about and /fun at ${WIDTHS.join(', ')} px`);
