#!/usr/bin/env node
/**
 * qa/v2/wp3/check.mjs · v2 WP3 acceptance (SPEC-V2 §9 WP3, items 4 and 5), in a real browser against dist/:
 *
 *   stats      at 1440, every .blk--stats ends at or before the right edge of its chapter's prose (.blk--p; the
 *              page's prose where the chapter has none), and the labels across a row share one top (± 1 px)
 *   contents   hidden at 1279 (display: none); at 1440 hidden at the top of the page, shown once the cover has
 *              scrolled past, never drawn over a wide block (checked at every 240 px of the whole page, after the
 *              fade), aria-current="location" on the last chapter whose top has passed 40 % of the viewport, and
 *              hidden again once Next enters; and steady: scanning the page in 75 px steps, no stretch it is shown for is
 *              shorter than a quarter of the viewport (no flash on and off between two wide blocks); and there: every
 *              stretch of clear band long enough for contents.ts's clearances (RELEASE + AHEAD of the viewport, plus
 *              two steps) shows it while scrolling, and every chapter with any clear band position shows it at least
 *              once, while scrolling or once the reader pauses there
 *   titles     at 1440, 1024, 834 and 390, no line of the h1 or of the Next title is a single word wherever her words
 *              can be set two or more to a line at that width (PFF's h1 at phone width keeps her "approval chain"
 *              whole, leaving her lead word on its own line)
 *   axis       at 834, every text-bearing block of the chapters (labels, prose, headings, cards, captions, the
 *              timeline, the tab list, stats, insight text) starts on the measure's left edge (± 1 px); Next sits on the
 *              page container's edge with the footer, as at 1440
 *   insights   at 1440, each insight row spans the wide track: her text from its left edge, her evidence to its right
 *   concept    at 320 and 390, every concept image fits the pan's clear window (row width less its two edge fades, and
 *              never wider than row − 2 × 24 px) and rests wholly inside that window at its snap point
 *   next       at 390, the Next block's keyboard ring lies on screen
 *   print      with print media, every tab panel and its label is shown (her three Educademy personas)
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
      // steady: a fine in-page scan (two frames per step, so every observer has reported), recording at each step
      // whether the band is clear (past the cover, before Next, no wide block in it) and the current chapter
      const scan = await p.evaluate(async () => {
        const nav = document.querySelector('nav.contents');
        const out = [];
        const steps = [];
        let start = null;
        const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 20))));
        const H = document.documentElement.scrollHeight;
        const wide = [...document.querySelectorAll('main section.chapter > .is-wide')];
        const chs = [...document.querySelectorAll('main section.chapter')];
        for (let y = 0; y <= H - innerHeight; y += 75) {
          scrollTo({ top: y, behavior: 'instant' });
          await settle();
          const on = nav.classList.contains('is-on');
          if (on && start == null) start = y;
          if (!on && start != null) { out.push([start, y - start]); start = null; }
          const r = nav.getBoundingClientRect();
          const top = r.top - 8;
          const bot = r.bottom + 8;
          const cover = document.querySelector('[data-case-cover]').getBoundingClientRect().bottom;
          const next = document.querySelector('[data-next]').getBoundingClientRect().top;
          const hit = wide.some((w) => { const q = w.getBoundingClientRect(); return q.bottom > top && q.top < bot; });
          let cur = null;
          chs.forEach((c) => { if (c.getBoundingClientRect().top <= innerHeight * 0.4) cur = c.id; });
          steps.push({ y, on, clear: cover <= 0 && next >= innerHeight && !hit, ch: cur });
        }
        if (start != null) out.push([start, H - innerHeight - start + 75]);
        return { runs: out, steps };
      });
      const runs = scan.runs;
      const short = runs.filter(([, len]) => len < 900 / 4);
      if (short.length) fail(`contents flashes on for under a quarter viewport at y=${short.map(([y, l]) => `${y} (${l} px)`).join(', ')}`);
      else ok(`contents: steady (${runs.length} stretch(es), shortest ${Math.min(...runs.map(([, l]) => l))} px)`);
      // there while scrolling: every run of clear steps long enough for RELEASE + AHEAD (contents.ts: 0.12 + 0.3 of the
      // viewport) plus two steps of quantisation shows the list somewhere in it
      const NEED = Math.ceil((0.12 + 0.3) * 900 / 75) + 2;
      const clearRuns = [];
      for (const s of scan.steps) {
        const last = clearRuns[clearRuns.length - 1];
        if (s.clear && last && last.end === s.y - 75) { last.end = s.y; last.n++; last.on ||= s.on; }
        else if (s.clear) clearRuns.push({ y: s.y, end: s.y, n: 1, on: s.on, ch: s.ch });
      }
      const missed = clearRuns.filter((r) => r.n >= NEED && !r.on);
      if (missed.length) fail(`contents not shown over ${missed.length} long clear stretch(es): ${missed.map((r) => `y=${r.y} (${r.n} steps, ${r.ch})`).join(', ')}`);
      else ok(`contents: shown in every long clear stretch (${clearRuns.filter((r) => r.n >= NEED).length} of ${clearRuns.length} stretches are ≥ ${NEED} steps)`);
      // there for every chapter: one with a clear band position shows it while scrolling, or once the reader pauses
      const chapterIds = [...new Set(scan.steps.map((s) => s.ch).filter(Boolean))];
      const quiet = [];
      let rested = 0;
      for (const ch of chapterIds) {
        const own = scan.steps.filter((s) => s.ch === ch);
        if (!own.some((s) => s.clear) || own.some((s) => s.on)) continue;
        // pause in the middle of its longest clear stretch
        const own2 = [];
        for (const s of own.filter((x) => x.clear)) {
          const last = own2[own2.length - 1];
          if (last && last.end === s.y - 75) { last.end = s.y; last.n++; } else own2.push({ y: s.y, end: s.y, n: 1 });
        }
        const best = own2.sort((m, n) => n.n - m.n)[0];
        const y = best.y + Math.floor((best.n - 1) / 2) * 75;
        await p.evaluate((yy) => scrollTo({ top: yy, behavior: 'instant' }), y);
        await p.waitForTimeout(800);
        const on = await p.evaluate(() => document.querySelector('nav.contents').classList.contains('is-on'));
        if (on) rested++; else quiet.push(`${ch} (y=${y})`);
      }
      const clearChapters = chapterIds.filter((ch) => scan.steps.some((s) => s.ch === ch && s.clear));
      if (quiet.length) fail(`contents never shown in chapter(s) with a clear band: ${quiet.join(', ')}`);
      else ok(`contents: shown in all ${clearChapters.length} chapters with a clear band (${rested} of them once the reader pauses)`);
      await ctx.close();
    }
    // ---- one reading axis at 834 ----
    {
      const ctx = await b.newContext({ viewport: { width: 834, height: 1112 } });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      await p.evaluate(() => document.fonts.ready);
      await p.addStyleTag({ content: '.chapter { content-visibility: visible !important; }' });
      await p.waitForTimeout(300);
      const off = await p.evaluate(() => {
        const axis = document.querySelector('.case-head__text').getBoundingClientRect().left + parseFloat(getComputedStyle(document.querySelector('.case-head__text')).paddingLeft);
        const sels = ['.chapter__label:not(.vh)', '.chapter > .blk--p', '.chapter > .blk--h', '.cards', '.fig__cap', '.timeline', '.tabs__list', '.chapter > .blk--stats', '.insight__text'];
        const bad = [];
        for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
          // two-column blocks (a split's second side) and a capped figure's caption (under its centred plate) have
          // their own edges by design
          if (el.closest('.blk--split, .blk--nested, .fig--capped')) continue;
          const x = el.getBoundingClientRect().left;
          if (el.getBoundingClientRect().width && Math.abs(x - axis) > 1) bad.push(`${sel} ${el.closest('[id]')?.id ?? ''} x=${x.toFixed(1)}`);
        }
        return { axis, bad };
      });
      if (off.bad.length) fail(`834: off the reading axis (x=${off.axis.toFixed(1)}): ${off.bad.slice(0, 4).join('; ')}${off.bad.length > 4 ? ` … +${off.bad.length - 4}` : ''}`);
      else ok(`834: every text block starts on the reading axis (x=${off.axis.toFixed(1)})`);
      await ctx.close();
    }
    // ---- insights rows span the wide track at 1440 ----
    {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      await p.addStyleTag({ content: '.chapter { content-visibility: visible !important; }' });
      await p.waitForTimeout(200);
      const rows = await p.evaluate(() => [...document.querySelectorAll('.insight--img')].map((li) => {
        const blk = li.closest('.blk').getBoundingClientRect();
        const t = li.querySelector('.insight__text').getBoundingClientRect();
        const f = li.querySelector('.insight__fig [data-plate]').getBoundingClientRect();
        return { l: t.left - blk.left, r: blk.right - f.right };
      }));
      if (rows.length) {
        const bad = rows.filter((r) => Math.abs(r.l) > 1 || Math.abs(r.r) > 1);
        if (bad.length) fail(`insights: ${bad.length} row(s) short of the wide track (${bad.map((r) => `left ${r.l.toFixed(0)}, right ${r.r.toFixed(0)}`).join('; ')})`);
        else ok(`insights: ${rows.length} rows span the wide track`);
      }
      await ctx.close();
    }
    // ---- concept pans on phones ----
    for (const w of [320, 390]) {
      const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      await p.addStyleTag({ content: '.chapter { content-visibility: visible !important; }' });
      await p.waitForTimeout(200);
      const res = await p.evaluate(async () => {
        const bad = [];
        let n = 0;
        for (const [ri, row] of [...document.querySelectorAll('.concept__row')].entries()) {
          const items = [...row.querySelectorAll('.concept__item')];
          // the fade is as wide as the row's inline padding (the gutter); the item must also clear a 24 px fade
          const FADE = parseFloat(getComputedStyle(row).paddingLeft);
          for (const [i, it] of items.entries()) {
            n++;
            const iw = it.getBoundingClientRect().width;
            if (iw > row.clientWidth - 2 * Math.max(FADE, 24) + 0.5) bad.push(`row ${ri + 1} item ${i + 1}: ${iw.toFixed(0)} px > ${row.clientWidth - 2 * Math.max(FADE, 24)}`);
            row.scrollTo({ left: it.offsetLeft - parseFloat(getComputedStyle(row).scrollPaddingLeft), behavior: 'instant' });
            await new Promise((r) => requestAnimationFrame(() => r()));
            const rr = row.getBoundingClientRect();
            for (const part of [it.querySelector('[data-plate]'), it.querySelector('.concept__cap')].filter(Boolean)) {
              const q = part.getBoundingClientRect();
              if (q.left < rr.left + FADE - 1 || q.right > rr.right - FADE + 1) bad.push(`row ${ri + 1} item ${i + 1}: ${part.className.split(' ')[0]} at ${q.left.toFixed(0)}–${q.right.toFixed(0)} outside ${rr.left + FADE}–${rr.right - FADE}`);
            }
          }
          row.scrollTo({ left: 0, behavior: 'instant' });
        }
        return { n, bad };
      });
      if (!res.n) { await ctx.close(); continue; }
      if (res.bad.length) fail(`concept @${w}: ${res.bad.slice(0, 4).join('; ')}`);
      else ok(`concept @${w}: ${res.n} images fit and rest whole in the pan's clear window`);
      await ctx.close();
    }
    // ---- Next's keyboard ring on screen at 390 ----
    {
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      await p.addStyleTag({ content: '.chapter { content-visibility: visible !important; }' });
      await p.keyboard.press('Tab');
      await p.evaluate(() => document.querySelector('.next__link').focus());
      const ring = await p.evaluate(() => {
        const n = document.querySelector('[data-next]');
        const r = n.getBoundingClientRect();
        const b4 = getComputedStyle(n, '::before');
        if (b4.content === 'none' || b4.content === 'normal') return null;
        const w = parseFloat(b4.outlineWidth) || 0;
        return { l: r.left + parseFloat(b4.left) - w, r: r.right - parseFloat(b4.right) + w, vw: innerWidth };
      });
      if (!ring) fail('next: no keyboard ring on focus');
      else if (ring.l < 0 || ring.r > ring.vw) fail(`next: ring at ${ring.l.toFixed(0)}–${ring.r.toFixed(0)} runs off a ${ring.vw} px screen`);
      else ok(`next: ring on screen (${ring.l.toFixed(0)}–${ring.r.toFixed(0)})`);
      await ctx.close();
    }
    // ---- titles: no line of the h1 or the Next title is one word ----
    for (const [w, h] of [[1440, 900], [1024, 768], [834, 1112], [390, 844]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      await p.evaluate(() => document.fonts.ready);
      const res = await p.evaluate(() => {
        const linesOf = (el) => {
          // each word's first line box, grouped by its top
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const words = [];
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            for (const m of n.textContent.matchAll(/\S+/g)) {
              const r = document.createRange();
              r.setStart(n, m.index);
              r.setEnd(n, m.index + m[0].length);
              const box = r.getClientRects()[0];
              if (box) words.push({ w: m[0], top: Math.round(box.top) });
            }
          }
          const lines = [];
          for (const wd of words) {
            const last = lines[lines.length - 1];
            if (last && Math.abs(last.top - wd.top) < 4) last.words.push(wd.w);
            else lines.push({ top: wd.top, words: [wd.w] });
          }
          return lines.map((l) => l.words.join(' '));
        };
        /** can her words be set in lines of two words or more, each fitting the element's width? (her phrase bindings
         * aside: they are ours, and are chosen to reach such a layout) */
        const feasible = (el) => {
          const words = el.textContent.trim().split(/\s+/);
          const probe = document.createElement('span');
          probe.style.whiteSpace = 'nowrap';
          el.appendChild(probe);
          const width = (i, j) => { probe.textContent = words.slice(i, j).join(' '); return probe.getBoundingClientRect().width; };
          const max = el.clientWidth + 0.5;
          const ok = new Array(words.length + 1).fill(false);
          ok[words.length] = true;
          for (let i = words.length - 2; i >= 0; i--) for (let j = i + 2; j <= words.length; j++) if (ok[j] && width(i, j) <= max) { ok[i] = true; break; }
          probe.remove();
          return words.length < 2 || ok[0];
        };
        return [['h1', document.querySelector('header[data-case-head] h1')], ['next', document.querySelector('[data-next] .next__title')]]
          .map(([k, el]) => ({ k, lines: linesOf(el), feasible: feasible(el) }));
      });
      // the one place a lone word is the better line: at phone width PFF's h1 can only avoid one by splitting her
      // noun phrase "approval chain" ("Auditable approval / chain for …"); her lead word stands alone instead
      const LEAD_OK = { pff: 'Auditable' };
      for (const { k, lines, feasible } of res) {
        const lone = lines.length > 1 ? lines.filter((l) => !/\s/.test(l)) : [];
        const said = lines.map((l) => `"${l}"`).join(' / ');
        if (!lone.length) ok(`${k} @${w}: ${said}`);
        else if (!feasible) ok(`${k} @${w}: ${said} (no layout of two words a line fits ${w} px)`);
        else if (k === 'h1' && w < 640 && lone.length === 1 && lone[0] === lines[0] && LEAD_OK[slug] === lines[0]) ok(`${k} @${w}: ${said} (her noun phrase kept whole)`);
        else fail(`${k} @${w}: a one-word line in ${said}`);
      }
      await ctx.close();
    }
    // ---- print: every tab panel ----
    {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await ctx.newPage();
      await p.goto(`${base}/${slug}`, { waitUntil: 'load' });
      await p.emulateMedia({ media: 'print' });
      const tabs = await p.evaluate(() => [...document.querySelectorAll('.tabs__panel')].map((el) => ({ d: getComputedStyle(el).display, l: getComputedStyle(el.querySelector('.tabs__label')).display, h: el.getBoundingClientRect().height })));
      if (tabs.length) {
        const bad = tabs.filter((t) => t.d === 'none' || t.l === 'none' || t.h < 50);
        if (bad.length) fail(`print: ${bad.length} of ${tabs.length} tab panels (or their labels) not printed`);
        else ok(`print: all ${tabs.length} tab panels print, each under her label`);
      }
      await ctx.close();
    }
  }
});
await closeBrowser();
console.log(fails.length ? `\n${fails.length} failure(s)` : '\nall WP3 checks pass');
process.exit(fails.length ? 1 : 0);
