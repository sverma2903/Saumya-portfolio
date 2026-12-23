#!/usr/bin/env node
/**
 * qa/v2/wp3/check.mjs · v2 WP3 acceptance (SPEC-V2 §9 WP3, items 4 and 5), in a real browser against dist/:
 *
 *   stats      at 1440, every .blk--stats ends at or before the right edge of its chapter's prose (.blk--p; the
 *              page's prose where the chapter has none), and the labels across a row share one top (± 1 px)
 *   contents   hidden at 1279 (display: none); at 1440 hidden at the top of the page, shown once the cover has
 *              scrolled past, never drawn over a wide block (checked at every 240 px of the whole page, after the
 *              fade), aria-current="location" on the last chapter whose top has passed 40 % of the viewport, and
 *              hidden again once Next enters
 *
 *   node qa/v2/wp3/check.mjs [--port=N] [slug …]      (needs a build: npm run build)
 * Exits 1 on any failure. Uses tools/shoot.mjs's static server and Chromium.
 */
import { browser, closeBrowser, withServer } from '../../../tools/shoot.mjs';

const argv = process.argv.slice(2);
const port = argv.find((a) => a.startsWith('--port='));
if (port) process.env.SHOOT_PORT = port.split('=')[1];
const CASES = argv.filter((a) => !a.startsWith('--'));
const slugs = CASES.length ? CASES : ['cloudflare', 'pff', 'csbs', 'u-up', 'orbit', 'educademy'];
const fails = [];
const fail = (m) => { fails.push(m); console.log(`  ✗ ${m}`); };
const ok = (m) => console.log(`  ✓ ${m}`);

await withServer(async (base) => {
  const b = await browser();
  for (const slug of slugs) {
    console.log(`/${slug}`);
    // ---- stats geometry, 1440 ----
    {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      await p.evaluate(() => document.fonts.ready);
      await p.addStyleTag({ content: '.chapter { content-visibility: visible !important; }' });
      await p.waitForTimeout(300);
      const res = await p.evaluate(() => {
        const out = [];
        const pageProse = Math.max(...[...document.querySelectorAll('section.chapter > .blk--p')].map((e) => e.getBoundingClientRect().right));
        for (const st of document.querySelectorAll('.blk--stats')) {
          const ch = st.closest('section.chapter');
          const prose = [...ch.querySelectorAll(':scope > .blk--p')].map((e) => e.getBoundingClientRect().right);
          const right = prose.length ? Math.max(...prose) : pageProse;
          const r = st.getBoundingClientRect();
          const ul = st.querySelector('.stats').getBoundingClientRect();
          // labels grouped by row (the stat items' own tops)
          const rows = new Map();
          for (const li of st.querySelectorAll('.stat')) {
            const top = Math.round(li.getBoundingClientRect().top);
            const l = li.querySelector('.stat__l').getBoundingClientRect().top;
            (rows.get(top) ?? rows.set(top, []).get(top)).push(l);
          }
          const spread = Math.max(...[...rows.values()].map((ls) => Math.max(...ls) - Math.min(...ls)));
          out.push({ id: st.id, chapter: ch.id, right: Math.max(r.right, ul.right), prose: right, spread, parent: st.parentElement === ch, cls: st.className });
        }
        return out;
      });
      for (const s of res) {
        if (!s.parent) fail(`${s.id}: stats is not a direct child of its chapter`);
        else if (/\bis-(wide|figure)\b/.test(s.cls)) fail(`${s.id}: stats carries a wide/figure track class`);
        if (s.right > s.prose + 0.5) fail(`${s.id}: stats right ${s.right.toFixed(1)} > prose right ${s.prose.toFixed(1)}`);
        else ok(`${s.id}: stats right ${s.right.toFixed(1)} ≤ prose right ${s.prose.toFixed(1)}`);
        if (s.spread > 1) fail(`${s.id}: labels across a row differ by ${s.spread.toFixed(1)} px`);
        else ok(`${s.id}: labels share one top (Δ ${s.spread.toFixed(1)} px)`);
      }
      await ctx.close();
    }
    // ---- contents at 1279: not shown ----
    {
      const ctx = await b.newContext({ viewport: { width: 1279, height: 900 } });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      const d = await p.evaluate(() => { const n = document.querySelector('nav.contents'); return n ? getComputedStyle(n).display : 'missing'; });
      if (d === 'none') ok('contents: display none at 1279'); else fail(`contents at 1279: display ${d}`);
      await ctx.close();
    }
    // ---- contents at 1440: after the cover, off every wide block, current chapter, gone at Next ----
    {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(400);
      const state = () => p.evaluate(() => {
        const n = document.querySelector('nav.contents');
        const cs = getComputedStyle(n);
        const shown = cs.visibility === 'visible' && +cs.opacity > 0.01;
        const r = n.getBoundingClientRect();
        const hits = [];
        if (shown) {
          for (const w of document.querySelectorAll('main section.chapter > .is-wide')) {
            const q = w.getBoundingClientRect();
            if (q.bottom > r.top && q.top < r.bottom && q.right > r.left && q.left < r.right) hits.push(w.id || w.className);
          }
        }
        const vh = innerHeight;
        const chs = [...document.querySelectorAll('main section.chapter')];
        let cur = -1;
        chs.forEach((c, i) => { if (c.getBoundingClientRect().top <= vh * 0.4) cur = i; });
        const curA = n.querySelector('[aria-current="location"]');
        const cover = document.querySelector('[data-case-cover]').getBoundingClientRect().bottom;
        const next = document.querySelector('[data-next]').getBoundingClientRect().top;
        return { shown, hits, want: cur >= 0 ? chs[cur].id : null, got: curA ? curA.getAttribute('href').slice(1) : null, cover, next, vh, y: scrollY, H: document.documentElement.scrollHeight };
      });
      const s0 = await state();
      if (!s0.shown) ok('contents: hidden at the top'); else fail('contents shown at the top of the page');
      let seen = 0;
      let wrongCur = 0;
      let overlaps = 0;
      let early = 0;
      let late = 0;
      for (let y = 0; y <= s0.H; y += 240) {
        await p.evaluate((yy) => scrollTo({ top: yy, behavior: 'instant' }), y);
        await p.waitForTimeout(220);
        const s = await state();
        if (s.shown) seen++;
        if (s.shown && s.cover > 0) early++;
        if (s.shown && s.next < s.vh) late++;
        if (s.hits.length) { overlaps++; if (overlaps <= 3) fail(`contents over a wide block at y=${s.y}: ${s.hits.join(', ')}`); }
        if (s.want !== s.got) { wrongCur++; if (wrongCur <= 3) fail(`aria-current at y=${s.y}: ${s.got} (want ${s.want})`); }
        if (s.y + s.vh >= s.H - 1) break;
      }
      if (seen) ok(`contents: shown at ${seen} scroll positions`); else fail('contents never shown');
      if (!early) ok('contents: never shown before the cover has scrolled past'); else fail(`contents shown over the cover ${early}×`);
      if (!late) ok('contents: never shown once Next has entered'); else fail(`contents shown with Next in view ${late}×`);
      if (!overlaps) ok('contents: never over a wide block');
      if (!wrongCur) ok('contents: aria-current follows the scroll');
      await ctx.close();
    }
  }
});
await closeBrowser();
console.log(fails.length ? `\n${fails.length} failure(s)` : '\nall WP3 checks pass');
process.exit(fails.length ? 1 : 0);
