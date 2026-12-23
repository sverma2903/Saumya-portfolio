#!/usr/bin/env node
/**
 * qa/v2/wp3/shots.mjs · v2 WP3 acceptance screenshots (SPEC-V2 §9 WP3 item 3). Every block type at 1440 and 390,
 * named qa/v2/wp3/<slug>--<block>--<w>.webp, plus each case's header (1440, 1280, 834, 390), its Next block, and the
 * contents list in view (1440, 1280). Each block shot is the full page width around the block (from 40 px above it,
 * or above her heading when one introduces it; up to 1600 px tall), after its lazy media has loaded.
 *
 *   node qa/v2/wp3/shots.mjs [--port=N] [slug …]      (needs a build; writes webp with ImageMagick `convert`)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { browser, closeBrowser, withServer } from '../../../tools/shoot.mjs';

const OUT = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const port = argv.find((a) => a.startsWith('--port='));
if (port) process.env.SHOOT_PORT = port.split('=')[1];
const only = argv.filter((a) => !a.startsWith('--'));

/** [slug, block name, selector] — the first match on the page */
const BLOCKS = [
  ['cloudflare', 'note', '#overview .blk--callout'],
  ['cloudflare', 'stats', '#overview .blk--stats'],
  ['cloudflare', 'logos', '#empathize .fig--logos'],
  ['cloudflare', 'lists', '#empathize .blk--list'],
  ['cloudflare', 'captions', '#define figure.blk--media:has(figcaption)'],
  ['cloudflare', 'plain-cards', '#define .blk--cards'],
  ['cloudflare', 'features', '#prototype .blk--feature'],
  ['pff', 'player', '#highlights .blk--run'],
  ['pff', 'stories', '.blk--stories'],
  ['pff', 'insights', '.blk--insights'],
  ['pff', 'lede-lg', '#overview .blk--lede-lg'],
  ['pff', 'icon-cards', '#overview .blk--cards'],
  ['pff', 'stacked-features', '#ideate .blk--feature'],
  ['csbs', 'timeline', '.blk--timeline'],
  ['csbs', 'icon-cards-5', '#ideate .blk--cards'],
  ['csbs', 'bleed-features', '#prototype .feature--split'],
  ['csbs', 'numeral-stats', '#reflection .blk--stats'],
  ['u-up', 'phone-walkthrough', '#overview .blk--run'],
  ['u-up', 'split-lede-lg', '#empathize .blk--split'],
  ['u-up', 'numeral-stats', '#empathize .blk--stats'],
  ['orbit', 'concept', '#ideate .blk--concept'],
  ['orbit', 'numbered-cards', '#ideate .blk--cards.is-hang'],
  ['orbit', 'split', '#empathize .blk--split'],
  ['educademy', 'tabs', '.blk--tabs'],
  ['educademy', 'numbered-cards', '#empathize .cards--numbered'],
];
const WIDTHS = [[1440, 900], [390, 844]];
const HEAD_WIDTHS = [[1440, 900], [1280, 800], [834, 1112], [390, 844]];

const webp = (png, name) => {
  execFileSync('convert', [png, '-quality', '78', path.join(OUT, `${name}.webp`)]);
  fs.rmSync(png);
};

async function open(b, base, slug, w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 768, hasTouch: w < 768 });
  const p = await ctx.newPage();
  await p.goto(`${base}/${slug}`, { waitUntil: 'networkidle', timeout: 90000 });
  await p.evaluate(() => document.fonts.ready);
  return { ctx, p };
}
/** a full-page clip resizes the viewport, which would re-centre the fixed contents list over the block being shot:
 * block shots leave it out (the contents shots are taken in a real viewport) */
async function withoutContents(p, fn) {
  const h = await p.addStyleTag({ content: 'nav.contents { display: none !important; }' });
  try { return await fn(); } finally { await h.evaluate((el) => el.remove()); }
}

/** scroll so the element starts 40 px below the top, let its media load, then clip the full width around it */
async function shootBlock(p, sel, w, png) {
  const ok = await p.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    scrollTo({ top: el.getBoundingClientRect().top + scrollY - 40, behavior: 'instant' });
    for (const img of el.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager';
    return true;
  }, sel);
  if (!ok) return false;
  await p.waitForTimeout(1200);
  await p.evaluate(async (s) => {
    const el = document.querySelector(s);
    await Promise.all([...el.querySelectorAll('img')].filter((i) => i.src && !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000); })));
    scrollTo({ top: el.getBoundingClientRect().top + scrollY - 40, behavior: 'instant' });
  }, sel);
  await p.waitForTimeout(500);
  // start 40 px above the block, or above her heading when one introduces it, never through a line of text
  const box = await p.evaluate((s) => {
    const el = document.querySelector(s);
    const r = el.getBoundingClientRect();
    let y = r.top - 40;
    let prev = el.previousElementSibling;
    while (prev && (prev.classList.contains('legacy-anchor') || prev.classList.contains('vh'))) prev = prev.previousElementSibling;
    if (prev) {
      const q = prev.getBoundingClientRect();
      if (prev.matches('.blk--h, .blk--h3, .chapter__label') && r.top - q.top < 400) y = q.top - 40;
      else y = Math.max(y, q.bottom + 4);
    }
    return { y: y + scrollY, h: r.bottom - y + 40 };
  }, sel);
  await p.screenshot({ path: png, fullPage: true, clip: { x: 0, y: Math.max(0, box.y), width: w, height: Math.min(1600, box.h) } });
  return true;
}

await withServer(async (base) => {
  const b = await browser();
  const tmp = path.join(OUT, '_tmp.png');
  const slugs = [...new Set(BLOCKS.map(([s]) => s))].filter((s) => !only.length || only.includes(s));
  for (const slug of slugs) {
    for (const [w, h] of WIDTHS) {
      const { ctx, p } = await open(b, base, slug, w, h);
      for (const [s, name, sel] of BLOCKS.filter(([s]) => s === slug)) {
        if (await withoutContents(p, () => shootBlock(p, sel, w, tmp))) { webp(tmp, `${s}--${name}--${w}`); console.log(`${s}--${name}--${w}`); }
        else console.log(`MISSING ${s} ${sel}`);
      }
      if (await withoutContents(p, () => shootBlock(p, '[data-next]', w, tmp))) webp(tmp, `${slug}--next--${w}`);
      await ctx.close();
    }
    for (const [w, h] of HEAD_WIDTHS) {
      const { ctx, p } = await open(b, base, slug, w, h);
      await p.waitForTimeout(800);
      await p.screenshot({ path: tmp });
      webp(tmp, `${slug}--header--${w}`);
      if (w >= 1280) {
        // the contents list in view: the first heading of her second chapter at 40 % of the viewport
        await p.evaluate(() => {
          const el = document.querySelectorAll('main section.chapter')[1];
          scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight * 0.3, behavior: 'instant' });
        });
        await p.waitForTimeout(900);
        await p.screenshot({ path: tmp });
        webp(tmp, `${slug}--contents--${w}`);
      }
      console.log(`${slug} header ${w}`);
      await ctx.close();
    }
  }
});
await closeBrowser();
