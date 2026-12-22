/**
 * About and Play invariants in the built HTML (tests/dist/wp6-pages.test.ts). Works on the P0 Plate and on WP4b's
 * Plate (videos may carry src or data-src).
 * v2 WP0 M2: the v1 chrome assertions (clause numbers, bubbles, FIG numbers, the crossword legend) are gone with that
 * chrome; the /fun video-text check moved here from a11y-r1.test.ts. WP5 replaces this file with about-play.test.ts.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { distExists, fidelityText, load } from './helpers';
import { about, play } from '@/content/site';
import { alt } from '@/data/alt';
import { stripHtml } from '@/lib/text';
import { fileOf } from '@/lib/staging';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

describe('/about', () => {
  test('the portrait is her file as-is: high priority, no inline transform / filter / clip', () => {
    const { root } = load('about');
    const img = root.querySelectorAll('img').find((i) => (i.getAttribute('src') ?? '').includes(fileOf(about.portrait)));
    expect(img).toBeTruthy();
    expect(img!.getAttribute('fetchpriority')).toBe('high');
    const fig = img!.closest('.portrait');
    expect(fig).toBeTruthy();
    for (const el of [fig!, ...fig!.querySelectorAll('*')]) expect(el.getAttribute('style') ?? '').not.toMatch(/transform|rotate|filter|clip/);
    expect(fig!.querySelector('[data-enlarge]')).toBeFalsy(); // an avatar, not a lightbox figure
  });
  test('her three paragraphs are [data-v]; no clause numbers', () => {
    const { root } = load('about');
    expect(root.querySelectorAll('.story__no')).toHaveLength(0);
    expect(root.querySelectorAll('.story__p[data-v]')).toHaveLength(about.story.length);
  });
  test('four loves: h3 in her words, in her order, with the love ids', () => {
    const { root } = load('about');
    const h3 = root.querySelectorAll('h3[data-v]').map((h) => stripHtml(h.innerHTML));
    const l = about.loves;
    expect(h3).toEqual([l.fiction.title, l.writing.title, l.meditation.title, l.sketching.title].map(stripHtml));
    for (const id of ['historical-fiction', 'blog-writing', 'meditation', 'sketching']) expect(root.querySelector(`#${id} h3`), id).toBeTruthy();
    expect(root.querySelectorAll('.lt__b')).toHaveLength(0);
  });
  test('the reference list keeps her links as authored (the 410 one too) and her titles adjacent', () => {
    const { root, raw } = load('about');
    const posts = about.loves.writing.posts;
    expect(root.querySelectorAll('.ref__a').map((a) => a.getAttribute('href'))).toEqual(posts.map((p) => p.href));
    expect(fidelityText(raw)).toContain(posts.map((p) => stripHtml(p.title)).join(' '));
  });
  test('Meditation is still: data-still, no enlarge trigger', () => {
    const { root } = load('about');
    const still = root.querySelector('#meditation [data-still], #meditation[data-still]');
    expect(still).toBeTruthy();
    expect(root.querySelector('#meditation')!.querySelectorAll('[data-enlarge], button')).toHaveLength(0);
  });
  test('the salon hangs all seven, each enlargeable', () => {
    const { root } = load('about');
    const sk = root.querySelectorAll('#sketching figure.sk');
    expect(sk).toHaveLength(about.loves.sketching.sketches.length);
    expect(root.querySelectorAll('#sketching button.plate__open[data-enlarge]')).toHaveLength(7);
    expect(root.querySelector('#sketching')!.outerHTML).not.toMatch(/FIG\./);
  });
  test('the shelf: three covers with the book colours, nothing transformed at rest', () => {
    const { root } = load('about');
    const books = root.querySelectorAll('#historical-fiction .book');
    expect(books).toHaveLength(3);
    for (const b of books) expect(b.getAttribute('style') ?? '').not.toMatch(/transform|rotate|scale/);
  });
});

describe('/fun', () => {
  test('five pins in her order, with her titles and tags', () => {
    const { root } = load('fun');
    const pins = root.querySelectorAll('.pin');
    expect(pins.map((p) => stripHtml(p.querySelector('.pin__t')!.innerHTML))).toEqual(play.items.map((it) => stripHtml(it.title)));
    expect(pins.map((p) => stripHtml(p.querySelector('.pin__tag')!.innerHTML))).toEqual(play.items.map((it) => stripHtml(it.tag)));
  });
  test('ExpressLanes is staged at 1.2×; the others at 1×', () => {
    const { root } = load('fun');
    expect(root.querySelector('.pin--expresslanes')!.getAttribute('style')).toMatch(/--_scale:\s*1\.2\b/);
    expect(root.querySelectorAll('.pin[style*="--_scale"]')).toHaveLength(1);
  });
  test('Teachable never autoplays and loads nothing until asked', () => {
    const { root } = load('fun');
    const v = root.querySelectorAll('video').find((e) => (e.getAttribute('src') ?? e.getAttribute('data-src') ?? '').includes('6GwunOSeX0YVHJspIvJG7W3Q'));
    expect(v).toBeTruthy();
    expect(v!.hasAttribute('autoplay')).toBe(false);
    expect(v!.getAttribute('preload') ?? 'none').toBe('none');
  });
  test('no award styling: the FigBuild tag is a plain label like the others', () => {
    const { root } = load('fun');
    const tags = root.querySelectorAll('.pin__tag');
    expect(new Set(tags.map((t) => t.getAttribute('class')))).toHaveProperty('size', 1);
    expect(root.querySelector('.pin--conversense')!.outerHTML).not.toMatch(/award|badge|trophy|medal/i);
  });
  test('her titles link where she gave an href (Devpost, /orbit, /educademy); no separate link line', () => {
    const { root } = load('fun');
    const hrefs = root.querySelectorAll('.pin').map((p) => p.querySelector('.pin__t a')?.getAttribute('href') ?? null);
    expect(hrefs).toEqual(play.items.map((it) => it.href ?? null));
    expect(root.querySelectorAll('.pin__link')).toHaveLength(0);
  });
  test('no crossword legend (her tiles are the home hero now)', () => {
    const { root } = load('fun');
    expect(root.querySelector('[data-xw]')).toBeNull();
  });
  // moved from a11y-r1.test.ts (v2 WP0 M2)
  test('the narrated video has a visible description', () => {
    const { root } = load('fun');
    const d = root.querySelectorAll('details.pin__vt');
    expect(d).toHaveLength(1);
    expect(d[0].querySelector('summary')!.text.trim()).toBe('What the video shows');
    expect(d[0].querySelector('.pin__vt-p')!.text).toBe(alt('6GwunOSeX0YVHJspIvJG7W3Q.mp4'));
  });
});
