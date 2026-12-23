#!/usr/bin/env node
/**
 * qa/v2/wp2/check.mjs · v2 WP2 browser checks of the home page (SPEC-V2 §5.1, §9 WP2 acceptance 2), from dist/.
 *
 *   node qa/v2/wp2/check.mjs [--port=N]          exit 1 when a hard check fails
 *
 * Hard checks:
 *   · two columns ≥ 961: in each row the cards' media, logo bands and TITLE TOPS are level (±1 px) at 1440, 1280,
 *     1024 and 961; one column at 960, 834, 390 and 320, in her order
 *   · the logo band is 28 px on every card and each logo is 28 px × its optical share (logo-optics.ts) tall
 *   · the minis: 128 px below the cards at every width; side by side ≥ 961 with their thumbnails and TITLE TOPS level;
 *     thumbnail 184 × 123 ≥ 640, 128 × 85 below, beside the copy ≥ 375 and above it (the copy full width) below 375
 *   · no horizontal scroll at 1440 … 320
 *   · sweep 320 … 1440 every 4 px: no " · " of ours starts a meta line or sits on a line below the end of the tag
 *     before it; each of her dates (the last tag) sets on one line; no mini title takes more than two lines
 *   · the whole card is its one link: the point at the centre of the media and of the logo band hits the card's link
 *     (the stretched ::after); the same for the minis' thumbnails
 *   · hover underlines the title; keyboard focus draws the ring around the card (the link's ::after outline)
 *   · her GIF covers never load the moving file by themselves: under reduced motion and at rest no card GIF has a src
 *   · with ImageDecoder present, the Cloudflare and CSBS covers show a decoded still (their poster canvas is shown)
 * Reported, pending WP4 (SPEC-V2 §6.3, §8.5; not failures in this branch):
 *   · hover-play: the Cloudflare GIF plays while its card is hovered
 *   · without ImageDecoder (Safari), the CSBS still is frame 17 (gifuct-js), not the first frame
 *   · the 'shot' fit (Cloudflare's screen 87 % wide, bottom-anchored on its tone)
 */
import { browser, closeBrowser, withServer } from '../../../tools/shoot.mjs';
import { LOGO_OPTICS } from '../../../src/components/home/logo-optics.ts';

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v = '1'] = a.slice(2).split('='); return [k, v]; }));
if (args.port) process.env.SHOOT_PORT = args.port;

const fails = [];
const notes = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); return cond; };

async function open(base, w, h, opts = {}) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
  if (opts.init) await ctx.addInitScript(opts.init);
  const pg = await ctx.newPage();
  await pg.goto(`${base}/`, { waitUntil: 'networkidle' });
  await pg.evaluate(() => document.fonts.ready);
  return { ctx, pg };
}
async function sweep(pg) {
  const H = await pg.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += 400) { await pg.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y); await pg.waitForTimeout(60); }
}

await withServer(async (base) => {
  // ---------- geometry at every width ----------
  for (const [w, h] of [[1440, 900], [1280, 720], [1024, 768], [961, 800], [960, 800], [834, 1112], [390, 844], [375, 812], [360, 780], [320, 640]]) {
    const { ctx, pg } = await open(base, w, h);
    const g = await pg.evaluate(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y + scrollY, w: b.width, h: b.height }; };
      const cards = [...document.querySelectorAll('article.card')].map((c) => ({
        slug: c.querySelector('a.card__link').getAttribute('href').slice(1),
        card: r(c), media: r(c.querySelector('.card__media')), band: r(c.querySelector('.card__band')),
        logo: r(c.querySelector('.card__logo')), title: r(c.querySelector('.card__title')),
        file: c.querySelector('.card__logo').getAttribute('src').split('/').pop(),
      }));
      const minis = [...document.querySelectorAll('article.mini')].map((m) => ({
        slug: m.querySelector('a.mini__link').getAttribute('href').slice(1),
        media: r(m.querySelector('.mini__media')), title: r(m.querySelector('.mini__title')), copy: r(m.querySelector('.mini__copy')),
      }));
      const gap = document.querySelector('ul.minis').getBoundingClientRect().top - document.querySelector('ul.cards').getBoundingClientRect().bottom;
      return { cards, minis, gap, sw: document.documentElement.scrollWidth, iw: innerWidth };
    });
    ok(g.sw <= g.iw, `${w}: horizontal scroll (${g.sw} > ${g.iw})`);
    ok(g.cards.map((c) => c.slug).join() === 'cloudflare,pff,csbs,u-up', `${w}: cards not in her order`);
    const cols = new Set(g.cards.map((c) => Math.round(c.card.x))).size;
    ok(cols === (w >= 961 ? 2 : 1), `${w}: ${cols} columns (expected ${w >= 961 ? 2 : 1})`);
    if (w >= 961) {
      for (const [a, b] of [[0, 1], [2, 3]]) {
        const A = g.cards[a], B = g.cards[b];
        ok(Math.abs(A.title.y - B.title.y) <= 1, `${w}: titles of ${A.slug} / ${B.slug} not level (${A.title.y.toFixed(1)} vs ${B.title.y.toFixed(1)})`);
        ok(Math.abs(A.band.y - B.band.y) <= 1, `${w}: logo bands of ${A.slug} / ${B.slug} not level`);
        ok(Math.abs(A.media.h - B.media.h) <= 1, `${w}: media of ${A.slug} / ${B.slug} differ in height`);
      }
      if (w === 1440) notes.push(`1440 title tops: ${g.cards.map((c) => `${c.slug} ${c.title.y.toFixed(1)}`).join(' · ')}`);
    }
    ok(g.minis.map((m) => m.slug).join() === 'orbit,educademy', `${w}: minis not in her order`);
    ok(Math.abs(g.gap - 128) < 0.5, `${w}: the minis start ${g.gap.toFixed(1)} px below the cards (want 128)`);
    const [O, E] = g.minis;
    if (w >= 961) {
      ok(Math.abs(O.media.y - E.media.y) <= 1 && Math.abs(O.media.x - E.media.x) > 100, `${w}: the minis are not side by side`);
      ok(Math.abs(O.title.y - E.title.y) <= 1, `${w}: mini titles not level (${O.title.y.toFixed(1)} vs ${E.title.y.toFixed(1)})`);
    } else ok(E.media.y > O.media.y + O.media.h, `${w}: the minis are not one above the other`);
    for (const m of g.minis) {
      const [tw, th] = w >= 640 ? [184, 123] : [128, 85];
      ok(Math.abs(m.media.w - tw) < 1 && Math.abs(m.media.h - th) < 1, `${w}: ${m.slug} thumbnail is ${m.media.w.toFixed(0)} × ${m.media.h.toFixed(0)} (want ${tw} × ${th})`);
      if (w < 375) ok(m.copy.y >= m.media.y + m.media.h - 0.5 && m.copy.w > m.media.w, `${w}: ${m.slug} copy is not under its thumbnail at full width`);
      else ok(m.copy.x >= m.media.x + m.media.w && Math.abs(m.copy.y - m.media.y) < 1, `${w}: ${m.slug} copy does not hang beside its thumbnail from its top`);
    }
    if (w === 1280 || w === 1440) notes.push(`${w} mini title tops: ${g.minis.map((m) => `${m.slug} ${m.title.y.toFixed(1)}`).join(' · ')}`);
    for (const c of g.cards) {
      ok(Math.abs(c.band.h - 28) < 0.5, `${w}: ${c.slug} logo band is ${c.band.h} px`);
      const want = 28 * (LOGO_OPTICS[c.file] ?? 0.75);
      ok(Math.abs(c.logo.h - want) < 0.75 || c.logo.w >= c.band.w - 0.5, `${w}: ${c.slug} logo is ${c.logo.h.toFixed(1)} px tall (want ${want.toFixed(1)})`);
      ok(Math.abs(c.media.w / c.media.h - 1.5) < 0.01, `${w}: ${c.slug} media is not 3:2`);
    }
    await ctx.close();
  }

  // ---------- the meta lines and mini titles, 320 … 1440 every 4 px ----------
  {
    const { ctx, pg } = await open(base, 1440, 900);
    const seen = new Map();   // message → widths
    for (let w = 320; w <= 1440; w += 4) {
      await pg.setViewportSize({ width: w, height: 900 });
      const found = await pg.evaluate(() => {
        const out = [];
        const rects = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return [...rg.getClientRects()].filter((b) => b.width > 0.5); };
        for (const meta of document.querySelectorAll('.card__meta, .mini__meta')) {
          const slug = meta.closest('article').querySelector('a').getAttribute('href').slice(1);
          const start = meta.getBoundingClientRect().left + parseFloat(getComputedStyle(meta).paddingLeft);
          for (const dot of meta.querySelectorAll('[data-chrome]')) {
            const d = rects(dot)[0];
            const t = rects(dot.previousElementSibling).pop();
            if (d.left - start < 1) out.push(`${slug}: the dot starts a meta line`);
            else if (d.top >= t.bottom - 1) out.push(`${slug}: the dot sits on a line below the end of "${dot.previousElementSibling.textContent}"`);
          }
          const tags = meta.querySelectorAll('[data-v]');
          const last = tags[tags.length - 1];
          if (new Set(rects(last).map((b) => Math.round(b.top))).size > 1) out.push(`${slug}: her date "${last.textContent}" breaks across lines`);
        }
        for (const t of document.querySelectorAll('.mini__title')) {
          const lines = Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight));
          if (lines > 2) out.push(`${t.closest('article').querySelector('a').getAttribute('href').slice(1)}: mini title sets in ${lines} lines`);
        }
        return out;
      });
      for (const f of found) seen.set(f, [...(seen.get(f) ?? []), w]);
    }
    for (const [f, ws] of seen) ok(false, `${f} at ${ws.length > 6 ? `${ws.length} widths, ${ws[0]}–${ws.at(-1)}` : ws.join(', ')}`);
    notes.push(`meta sweep 320–1440 (every 4 px): ${seen.size ? `${seen.size} problem(s)` : 'no dot starts a line, every date on one line, mini titles ≤ 2 lines'}`);
    await ctx.close();
  }

  // ---------- the stretched links, hover, focus, stills ----------
  {
    const { ctx, pg } = await open(base, 1440, 900);
    await sweep(pg);
    const hits = await pg.evaluate(async () => {
      const out = [];
      for (const el of document.querySelectorAll('article.card, article.mini')) {
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const link = el.querySelector('a');
        for (const part of [el.querySelector('.card__media, .mini__media'), el.querySelector('.card__band, .mini__meta')]) {
          const b = part.getBoundingClientRect();
          const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
          out.push({ href: link.getAttribute('href'), part: part.className.split(' ')[0], ok: hit === link || link.contains(hit) });
        }
      }
      return out;
    });
    for (const h of hits) ok(h.ok, `${h.href}: the point at the centre of ${h.part} does not hit the card's link`);

    // the stills (before any hover or focus): both GIF covers show a decoded frame (their poster canvas), and no card
    // GIF loads its moving file by itself
    const stills = await pg.evaluate(() => [...document.querySelectorAll('article.card')].filter((c) => c.querySelector('img[data-gif]')).map((c) => ({
      href: c.querySelector('a').getAttribute('href'),
      canvas: !c.querySelector('canvas.plate__poster')?.hidden,
      w: c.querySelector('canvas.plate__poster')?.width ?? 0,
      src: c.querySelector('img[data-gif]').getAttribute('src'),
    })));
    for (const s of stills) {
      ok(s.canvas && s.w > 0, `${s.href}: its still frame is not shown (poster canvas hidden)`);
      ok(!s.src, `${s.href}: the moving GIF loaded at rest (${s.src})`);
    }
    notes.push(`stills: ${stills.map((s) => `${s.href} canvas ${s.w}px`).join(' · ')}`);

    // hover: the title underlines
    const cf = pg.locator('article.card').first();
    await cf.scrollIntoViewIfNeeded();
    // (the stretched link is what the pointer meets over the media: hover it at the media's centre)
    await cf.locator('.card__media').hover({ force: true });
    await pg.waitForTimeout(1500);
    const deco = await cf.locator('a.card__link').evaluate((a) => getComputedStyle(a).textDecorationLine);
    ok(deco.includes('underline'), `hover does not underline the title (${deco})`);
    const playing = await cf.evaluate((c) => { const i = c.querySelector('img[data-gif]'); return !!i?.getAttribute('src') && !i.closest('[data-plate]').querySelector('canvas.plate__poster:not([hidden])'); });
    notes.push(`hover-play (WP4): the Cloudflare GIF ${playing ? 'plays on hover' : 'stays on its still on hover — [data-hover-play] is WP4\'s to implement'}`);
    await pg.mouse.move(2, 2);
    await pg.waitForTimeout(400);
    const after = await cf.locator('a.card__link').evaluate((a) => getComputedStyle(a).textDecorationLine);
    ok(!after.includes('underline'), 'the title stays underlined after the pointer leaves');

    // keyboard focus: the ring is drawn by the link's ::after, around the whole card
    await pg.evaluate(() => { document.querySelector('#work-h').setAttribute('tabindex', '-1'); document.querySelector('#work-h').focus(); });
    await pg.keyboard.press('Tab');
    const ring = await pg.evaluate(() => {
      const a = document.activeElement;
      const s = getComputedStyle(a, '::after');
      const card = a.closest('article.card').getBoundingClientRect();
      const ab = a.getBoundingClientRect();
      return { href: a.getAttribute('href'), style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor, offset: s.outlineOffset, own: getComputedStyle(a).outlineStyle, cardW: card.width, linkW: ab.width };
    });
    ok(ring.href === '/cloudflare', `the first Tab into #work lands on ${ring.href}`);
    ok(ring.style === 'solid' && ring.width === '2px' && ring.offset === '8px', `focus ring: ${JSON.stringify(ring)}`);
    ok(ring.color === 'rgb(166, 61, 0)', `focus ring colour ${ring.color}`);
    notes.push(`focus ring: ${ring.style} ${ring.width} ${ring.color}, offset ${ring.offset}, around the ${Math.round(ring.cardW)} px card`);

    await ctx.close();
  }

  // ---------- reduced motion: nothing moves, even on hover ----------
  {
    const { ctx, pg } = await open(base, 1440, 900, { reduced: true });
    await sweep(pg);
    const cf = pg.locator('article.card').first();
    await cf.scrollIntoViewIfNeeded();
    await cf.locator('.card__media').hover({ force: true });
    await pg.waitForTimeout(1200);
    const srcs = await pg.evaluate(() => [...document.querySelectorAll('article.card img[data-gif]')].map((i) => i.getAttribute('src')).filter(Boolean));
    ok(srcs.length === 0, `reduced motion: a card GIF loaded (${srcs.join()})`);
    await ctx.close();
  }

  // ---------- no ImageDecoder (Safari): what the CSBS still shows ----------
  {
    const { ctx, pg } = await open(base, 1440, 900, { init: () => { delete window.ImageDecoder; } });
    await sweep(pg);
    const csbs = pg.locator('article.card').nth(2);
    await csbs.scrollIntoViewIfNeeded();
    await pg.waitForTimeout(1500);
    const r = await csbs.evaluate((c) => {
      const cv = c.querySelector('canvas.plate__poster');
      if (!cv || cv.hidden || !cv.width) return { shown: false };
      // the "Before" heading band: frame 17 has the word typed out in white over the blue; the first frame has none
      const ctx2 = cv.getContext('2d');
      const y = Math.round(cv.height * 0.12), x0 = Math.round(cv.width * 0.40), x1 = Math.round(cv.width * 0.60);
      const d = ctx2.getImageData(x0, y - 6, x1 - x0, 12).data;
      let white = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 220 && d[i + 1] > 220 && d[i + 2] > 220) white++;
      return { shown: true, white };
    });
    notes.push(`no ImageDecoder (WP4's gifuct-js fallback): the CSBS still ${r.shown ? (r.white > 8 ? 'shows "Before" (frame 17 or a complete frame)' : 'shows the first frame (no "Before" yet)') : 'is not shown'}`);
    await ctx.close();
  }
});
await closeBrowser();

for (const n of notes) console.log(`· ${n}`);
if (fails.length) {
  console.log(`\n${fails.length} failure(s):`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log('\nall home checks passed');
