/**
 * About and Play in the built HTML (tests/dist/about-play.test.ts; v2 WP5, replaces wp6-pages.test.ts; SPEC-V2 §5.3,
 * §5.4, §9 WP5 acceptance 1). Her words, links and media as she gave them, set without v1's chrome.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import type { HTMLElement } from 'node-html-parser';
import { distExists, fidelityText, load } from './helpers';
import { about, labels, play } from '@/content/site';
import { alt } from '@/data/alt';
import dims from '@/data/dims.json';
import { fileOf } from '@/lib/staging';
import { stripHtml } from '@/lib/text';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const D = dims as Record<string, number[]>;
const styleOf = (el: HTMLElement) => el.getAttribute('style') ?? '';
/** the media element of a plate: its <img>/<video> (not the <noscript> twin) */
const mediaOf = (plate: HTMLElement) =>
  plate.querySelectorAll('img.plate__media, video.plate__media').filter((m) => !m.classList.contains('plate__media--ns'));
const fileIn = (el: HTMLElement) => (el.getAttribute('src') ?? el.getAttribute('data-src') ?? '').replace(/#.*$/, '').split('/').pop();

describe('/about', () => {
  test('the portrait is her file as-is: high priority, nothing transformed, filtered or clipped, not enlargeable', () => {
    const { root } = load('about');
    const fig = root.querySelector('.portrait')!;
    expect(fig).toBeTruthy();
    const img = fig.querySelector('img')!;
    expect(fileIn(img)).toBe(fileOf(about.portrait));
    expect(img.getAttribute('fetchpriority')).toBe('high');
    expect(img.getAttribute('alt')).toBe(alt(fileOf(about.portrait)));
    for (const el of [fig, ...fig.querySelectorAll('*')]) expect(styleOf(el)).not.toMatch(/transform|rotate|scale|filter|clip/);
    expect(fig.querySelectorAll('[data-enlarge], button')).toHaveLength(0); // an avatar, not a lightbox figure
  });
  test('her headline is the one h1, "My Story ↓" and "Things I love ↓" are her h2 labels', () => {
    const { root } = load('about');
    const h1 = root.querySelectorAll('h1');
    expect(h1).toHaveLength(1);
    expect(h1[0].getAttribute('data-v')).not.toBeNull();
    expect(stripHtml(h1[0].innerHTML)).toBe(stripHtml(about.headline));
    expect(h1[0].querySelector('em')?.text).toBe('move metrics');
    const h2 = root.querySelectorAll('main h2').map((h) => [h.id, h.text.trim(), h.classList.contains('label'), h.hasAttribute('data-v')]);
    expect(h2).toEqual([['my-story-h', labels.story, true, true], ['things-i-love-h', labels.loves, true, true]]);
  });
  test('her three story paragraphs are [data-v], in order, under "My Story ↓"; no clause numbers', () => {
    const { root } = load('about');
    const ps = root.querySelectorAll('#my-story .story__p[data-v]');
    expect(ps.map((p) => stripHtml(p.innerHTML))).toEqual(about.story.map(stripHtml));
    expect(root.querySelectorAll('.story__no, .lt__b, .ref')).toHaveLength(0);
  });
  test('the Architecture Portfolio pill: her label, her link, a new tab', () => {
    const { root } = load('about');
    const a = root.querySelector('.ab-head a.pill')!;
    expect(a.getAttribute('href')).toBe('https://issuu.com/saumyaverma7/docs/convert-jpg-to-pdf.net_2023-12-20_13-53-53_compres');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.text.trim()).toBe(labels.architecture);
  });
  test('the four loves: <section id> with an h3 in her words, in her order', () => {
    const { root } = load('about');
    const l = about.loves;
    const ids = ['historical-fiction', 'blog-writing', 'meditation', 'sketching'];
    const secs = root.querySelectorAll('#things-i-love section.love');
    expect(secs.map((s) => s.id)).toEqual(ids);
    const h3 = root.querySelectorAll('h3[data-v]').map((h) => stripHtml(h.innerHTML));
    expect(h3).toEqual([l.fiction.title, l.writing.title, l.meditation.title, l.sketching.title].map(stripHtml));
    for (const id of ids) {
      const h = root.querySelector(`#${id} h3`)!;
      expect(h.id).toBe(`${id}-h`);
      expect(root.querySelector(`#${id}`)!.getAttribute('aria-labelledby')).toBe(`${id}-h`);
    }
  });
  test('three books, her covers in her order, each enlargeable', () => {
    const { root } = load('about');
    const books = root.querySelectorAll('#historical-fiction .book');
    expect(books).toHaveLength(3);
    expect(books.map((b) => fileIn(mediaOf(b)[0]))).toEqual(about.loves.fiction.books.map(fileOf));
    for (const b of books) {
      expect(styleOf(b)).not.toMatch(/transform|rotate|scale|filter/);
      expect(b.querySelectorAll('button.plate__open[data-enlarge][aria-label]')).toHaveLength(1);
    }
  });
  test('Writing: her words, her published line with her links, and her posts with the hrefs exactly as authored', () => {
    const { root, raw } = load('about');
    const w = about.loves.writing;
    const sec = root.querySelector('#blog-writing')!;
    const pub = sec.querySelectorAll('p[data-v] a').map((a) => a.getAttribute('href'));
    expect(pub).toEqual([...w.published.matchAll(/href="([^"]+)"/g)].map((m) => m[1]));
    const posts = sec.querySelectorAll('ul.posts a.post__a');
    expect(posts.map((a) => a.getAttribute('href'))).toEqual(w.posts.map((p) => p.href));
    expect(posts.map((a) => a.querySelector('strong')?.text)).toEqual(w.posts.map((p) => stripHtml(p.title)));
    for (const a of posts) expect(a.getAttribute('target')).toBe('_blank');
    // her three titles stay adjacent in the page text, as in her original block (fidelity)
    expect(fidelityText(raw)).toContain(w.posts.map((p) => stripHtml(p.title)).join(' '));
  });
  test('Writing: no counters, leaders or domains', () => {
    const { root } = load('about');
    const sec = root.querySelector('#blog-writing')!;
    expect(sec.querySelector('ol')).toBeNull();
    expect(sec.querySelectorAll('[data-domain]')).toHaveLength(0);
    expect(sec.text).not.toMatch(/medium\.com|\[\d\]/i);
  });
  test('Meditation is still: data-still, her image at its cap, no enlarge trigger and no button', () => {
    const { root } = load('about');
    const sec = root.querySelector('#meditation')!;
    expect(sec.hasAttribute('data-still')).toBe(true);
    expect(sec.querySelectorAll('[data-enlarge], button')).toHaveLength(0);
    const img = mediaOf(sec.querySelector('[data-plate]')!)[0];
    expect(fileIn(img)).toBe(fileOf(about.loves.meditation.img));
  });
  test('Sketching: all seven, each enlargeable, at native aspect (width/height are her dims)', () => {
    const { root } = load('about');
    const sk = root.querySelectorAll('#sketching figure.sk');
    const files = about.loves.sketching.sketches.map(fileOf);
    expect(sk).toHaveLength(files.length);
    expect(root.querySelectorAll('#sketching button.plate__open[data-enlarge][aria-label]')).toHaveLength(7);
    sk.forEach((f, i) => {
      const img = mediaOf(f)[0];
      expect(fileIn(img)).toBe(files[i]);
      expect([Number(img.getAttribute('width')), Number(img.getAttribute('height'))]).toEqual(D[files[i]]);
      expect(styleOf(img)).not.toMatch(/object-fit:\s*cover|clip/);
    });
    // the enlarge names are ours and plain: "Enlarge image, Sketching (i of 7)"
    expect(root.querySelectorAll('#sketching button.plate__open').map((b) => b.getAttribute('aria-label'))).toEqual(
      files.map((_, i) => `Enlarge image, Sketching (${i + 1} of 7)`),
    );
  });
  test('Sketching below 768: the salon is no wider than where uEhkOC’s 240 px cap starts to hold its 2-up row', () => {
    const { root } = load('about');
    const files = about.loves.sketching.sketches.map(fileOf);
    const a = files.map((f) => D[f][0] / D[f][1]);
    const k = files.findIndex((f) => f.startsWith('uEhkOC'));
    const pair = k - (k % 2); // its 2-up row (2 + 2 + 2 + 1)
    const px = Number(styleOf(root.querySelector('#sketching .salon')!).match(/--_wmax:\s*calc\(([\d.]+)px \+ 1 \* var\(--_g\)\)/)?.[1]);
    expect(px).toBeCloseTo((240 / a[k]) * (a[pair] + a[pair + 1]), 0);
  });
  test('no v1 chrome: figure numbers, mounts, prints, bubbles, the compass or dimension labels', () => {
    const { root } = load('about');
    const main = root.querySelector('main')!;
    expect(main.outerHTML).not.toMatch(/FIG\.|904 PX|sk--mount|sk--print|shelf__board|lt__b|\bcompass\b/);
    expect(main.querySelectorAll('hr')).toHaveLength(0);
  });
});

describe('/fun', () => {
  const items = () => load('fun').root.querySelectorAll('ul.play > li > article.play__item');
  test('#projects is the board: her five items in her order, each an <li><article>', () => {
    const { root } = load('fun');
    const ul = root.querySelector('#projects')!;
    expect(ul.tagName).toBe('UL');
    expect(ul.classList.contains('play')).toBe(true);
    expect(items()).toHaveLength(play.items.length);
  });
  test('her titles (h2.title [data-v]) and tags ([data-v]), in her order', () => {
    expect(items().map((it) => stripHtml(it.querySelector('h2.title[data-v]')!.innerHTML))).toEqual(play.items.map((it) => stripHtml(it.title)));
    expect(items().map((it) => stripHtml(it.querySelector('.play__tag[data-v]')!.innerHTML))).toEqual(play.items.map((it) => stripHtml(it.tag)));
  });
  test('her titles link where she gave an href (Devpost, /orbit, /educademy); no separate link line', () => {
    const { root } = load('fun');
    expect(items().map((it) => it.querySelector('h2 a')?.getAttribute('href') ?? null)).toEqual(play.items.map((it) => it.href ?? null));
    expect(root.querySelectorAll('.pin__link, .play__link')).toHaveLength(0);
  });
  test('her stages: every item stands on her tone', () => {
    items().forEach((it, i) => expect(styleOf(it.querySelector('.play__stage')!)).toContain(`background: ${play.items[i].tone}`));
  });
  test('ExpressLanes is the only scaled stage (1.2×)', () => {
    const { root } = load('fun');
    const scaled = root.querySelectorAll('[style*="--_scale"]');
    expect(scaled).toHaveLength(1);
    expect(scaled[0].closest('article')!.classList.contains('play__item--expresslanes')).toBe(true);
    expect(styleOf(scaled[0])).toMatch(/--_scale:\s*1\.2\b/);
  });
  test('Teachable never autoplays and loads nothing until asked (preload=none)', () => {
    const { root } = load('fun');
    const v = root.querySelectorAll('video').filter((e) => !e.classList.contains('plate__media--ns')).find((e) => fileIn(e) === '6GwunOSeX0YVHJspIvJG7W3Q.mp4');
    expect(v).toBeTruthy();
    expect(v!.hasAttribute('autoplay')).toBe(false);
    expect(v!.getAttribute('preload')).toBe('none');
    expect(v!.hasAttribute('src')).toBe(false);
  });
  test('images open the lightbox (named by her title); videos do not', () => {
    const byKey = Object.fromEntries(items().map((it) => [it.id.replace('play-', ''), it]));
    for (const k of ['conversense', 'teachable']) expect(byKey[k].querySelectorAll('[data-enlarge]'), k).toHaveLength(0);
    for (const [k, i] of [['expresslanes', 1], ['orbit', 3], ['educademy', 4]] as const) {
      const b = byKey[k].querySelectorAll('button.plate__open[data-enlarge]');
      expect(b, k).toHaveLength(1);
      expect(b[0].getAttribute('aria-label')).toBe(`Enlarge image, ${stripHtml(play.items[i].title)}`);
    }
  });
  test('one "What the video shows" (details.play__vt) holding the video\'s text alternative, which also describes it', () => {
    const { root } = load('fun');
    const d = root.querySelectorAll('details.play__vt');
    expect(d).toHaveLength(1);
    expect(d[0].querySelector('summary')!.text.trim()).toBe('What the video shows');
    const p = d[0].querySelector('p')!;
    expect(p.text).toBe(alt('6GwunOSeX0YVHJspIvJG7W3Q.mp4'));
    expect(d[0].closest('article')!.querySelector('video[data-vid]')!.getAttribute('aria-describedby')).toBe(p.id);
  });
  test('no rotation, tape, plate borders or figure numbers; no crossword legend', () => {
    const { root, raw } = load('fun');
    expect(raw).not.toMatch(/--_rot|pin__tape|FIG\./);
    expect(root.querySelector('[data-xw]')).toBeNull();
    expect(root.querySelectorAll('main hr')).toHaveLength(0);
  });
  test('no award styling: every tag is the same plain label', () => {
    const tags = items().map((it) => it.querySelector('.play__tag')!);
    expect(new Set(tags.map((t) => t.getAttribute('class')))).toHaveProperty('size', 1);
    expect(items()[0].outerHTML).not.toMatch(/award|badge|trophy|medal/i);
  });
});
