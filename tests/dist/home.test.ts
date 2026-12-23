/**
 * The home page on the built site (v2 WP2, SPEC-V2 §5.1 and §9 WP2 acceptance 1). Under the hero (WP1's, composed):
 *  · section#work holds her Framer anchor #projects and her "Selected Projects ↓" (h2, data-v);
 *  · four article.card[data-hover-play], in her order: one link each (/{slug}, her title), her text, her eyebrow ·
 *    her date verbatim (cases.ts tags), her logo with its alt draft, her cover aria-hidden with alt="" and shown as
 *    a still (no controls, no enlarge) on her tone in her fit;
 *  · her two further projects (Orbit, Educademy) in ul[aria-label="More projects"]: one link each (her Play title),
 *    her Context · Timeline, the thumbnail aria-hidden;
 *  · no GIF src in the HTML (the GIF managers mount them), no view-transition-name.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import type { HTMLElement } from 'node-html-parser';
import { home, labels, play, selected } from '@/content/site';
import { caseEntries } from '@/data/cases';
import { alt } from '@/data/alt';
import { staging } from '@/data/media-staging';
import { stripHtml } from '@/lib/text';
import { fileOf } from '@/lib/staging';
import { logoK } from '@/components/home/logo-optics';
import { distExists, load } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const text = (html: string | undefined) => stripHtml(html ?? '');
const srcOf = (el: HTMLElement) => el.getAttribute('src') ?? el.getAttribute('data-src') ?? '';
const sel = caseEntries.filter((e) => e.group === 'selected');
const further = caseEntries.filter((e) => e.group === 'further');
const work = () => load('index').root.querySelector('section#work')!;
const cards = () => work().querySelectorAll('article.card');
const minis = () => work().querySelectorAll('ul[aria-label="More projects"] > li');

describe('home: the hero (composed, WP1)', () => {
  test('one section.hero[data-hero] with her headline as the h1 and her sub-line, before section#work', () => {
    const { root, raw } = load('index');
    const hero = root.querySelectorAll('[data-hero]');
    expect(hero).toHaveLength(1);
    expect(text(hero[0].querySelector('h1[data-v]')?.innerHTML)).toBe(stripHtml(home.headline));
    expect(text(hero[0].querySelector('.hero__sub[data-v]')?.innerHTML)).toBe(stripHtml(home.sub));
    expect(root.querySelectorAll('main h1')).toHaveLength(1);
    expect(raw.indexOf('data-hero')).toBeLessThan(raw.indexOf('id="work"'));
  });
});

describe('home: section#work', () => {
  test('holds her Framer anchor #projects and her "Selected Projects ↓" (h2#work-h, data-v) naming the section', () => {
    const w = work();
    expect(w).toBeTruthy();
    expect(w.closest('main')).toBeTruthy();
    expect(w.querySelector('#projects')?.getAttribute('data-alias-of')).toBe('work');
    expect(w.getAttribute('aria-labelledby')).toBe('work-h');
    const h2 = w.querySelector('h2#work-h')!;
    expect(h2.hasAttribute('data-v')).toBe(true);
    expect(text(h2.innerHTML)).toBe(labels.selected);
    expect(text(h2.innerHTML)).toBe('Selected Projects ↓');
    // her label is the only heading of ours in the section: no "More projects" or other visible heading
    expect(w.querySelectorAll('h2')).toHaveLength(1);
  });
});

describe('home: her four cards', () => {
  test('four article.card[data-hover-play] in her order, each in its own list item', () => {
    const cs = cards();
    expect(cs).toHaveLength(4);
    expect(sel.map((e) => e.slug)).toEqual(selected.map((s) => s.slug));
    cs.forEach((c) => {
      expect(c.hasAttribute('data-hover-play')).toBe(true);
      expect(c.parentNode?.tagName).toBe('LI');
    });
    const ul = cs[0].parentNode!.parentNode as HTMLElement;
    expect(ul.tagName).toBe('UL');
    expect(ul.hasAttribute('aria-label')).toBe(false);
  });

  test.each(selected.map((s, i) => [s.slug, i] as const))('%s: exactly one link, to /{slug}, named by her title (h3, data-v)', (slug, i) => {
    const c = cards()[i];
    const links = c.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe(`/${slug}`);
    expect(links[0].hasAttribute('data-v')).toBe(true);
    expect(text(links[0].innerHTML)).toBe(selected[i].title);
    expect(links[0].parentNode?.tagName).toBe('H3');
    // nothing else in the card is interactive (the stretched link is the card's one target)
    expect(c.querySelectorAll('button, [tabindex]:not([tabindex="-1"])')).toHaveLength(0);
  });

  test.each(selected.map((s, i) => [s.slug, i] as const))('%s: her text, then her eyebrow · her date, verbatim', (_slug, i) => {
    const c = cards()[i];
    expect(text(c.querySelector('.card__text[data-v]')?.innerHTML)).toBe(selected[i].text);
    const meta = c.querySelector('.card__meta')!;
    const tags = meta.querySelectorAll('[data-v]').map((v) => text(v.innerHTML));
    expect(tags).toEqual(sel[i].tags.map((t) => t.text));
    expect(tags).toHaveLength(2);
    // the dot between them is chrome, hidden from assistive tech
    const chrome = meta.querySelectorAll('[data-chrome]');
    expect(chrome).toHaveLength(1);
    expect(chrome[0].getAttribute('aria-hidden')).toBe('true');
    expect(text(chrome[0].innerHTML).trim()).toBe('·');
    // every string of hers in the card, in reading order: title, text, eyebrow, date
    expect(c.querySelectorAll('[data-v]').map((v) => text(v.innerHTML))).toEqual([selected[i].title, selected[i].text, ...tags]);
  });

  test('the meta is her eyebrow and the date of her Role, as she typed them', () => {
    expect(cards().map((c) => c.querySelectorAll('.card__meta [data-v]').map((v) => text(v.innerHTML)))).toEqual([
      ['PERSONAL PROJECT', 'Mar 2026'],
      ['PRODUCT DESIGNER, PFF LLC', 'Sep 2025 - May 2026'],
      ['UX DESIGN INTERN, CSBS', 'May - Dec 2025'],
      ['🥇 WINNER, CMU XHACKS', '48 hours'],
    ]);
  });

  test.each(selected.map((s, i) => [s.slug, i] as const))('%s: her logo with its alt draft, in the logo band at its optical share', (_slug, i) => {
    const c = cards()[i];
    const f = fileOf(selected[i].logo);
    const img = c.querySelector('img.card__logo')!;
    expect(srcOf(img)).toBe(`/media/${f}`);
    expect(alt(f)).not.toBe('');
    expect(img.getAttribute('alt')).toBe(alt(f));
    expect(img.closest('[aria-hidden="true"]')).toBeNull();
    expect(img.getAttribute('style')).toContain(`--k: ${logoK(f)}`);
    expect(img.getAttribute('width')).toBe(String(selected[i].logo.w));
    expect(img.getAttribute('height')).toBe(String(selected[i].logo.h));
  });

  test.each(selected.map((s, i) => [s.slug, i] as const))('%s: her cover, aria-hidden with alt="", a still plate on her tone, never enlargeable', (_slug, i) => {
    const c = cards()[i];
    const media = c.querySelector('.card__media')!;
    expect(media.getAttribute('aria-hidden')).toBe('true');
    expect(media.getAttribute('style')).toBe(`background: ${selected[i].tone}`);
    const f = fileOf(selected[i].cover);
    const plate = media.querySelector('[data-plate]')!;
    expect(plate.getAttribute('data-file')).toBe(f);
    expect(plate.hasAttribute('data-still')).toBe(true);
    const imgs = media.querySelectorAll('img');
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) expect(img.getAttribute('alt')).toBe('');
    expect(imgs.some((img) => srcOf(img) === `/media/${f}`)).toBe(true);
    // a still: no pause button, no enlarge trigger, no sound control
    expect(media.querySelectorAll('[data-mc-pause], [data-mc], .plate__open, [data-enlarge], [data-mc-sound], button')).toHaveLength(0);
  });

  test('her GIF covers show their reviewed still frame: Cloudflare frame 0, CSBS frame 17 (the complete "Before")', () => {
    const still = (slug: string) => cards()[selected.findIndex((s) => s.slug === slug)].querySelector('img[data-gif]')!;
    expect(still('cloudflare').getAttribute('data-still-frame')).toBe('0');
    expect(still('csbs').getAttribute('data-still-frame')).toBe('17');
    expect(staging['xVY62d93p5rA2uqmmKmIQwjR8I.gif'].gif?.still).toBe(0);
    expect(staging['hc5LSNViBiB98sAACx272BNZYw.gif'].gif?.still).toBe(17);
  });

  test('her PFF card composite is referenced here (J2cpNx…), and each card keeps her fit', () => {
    const { raw } = load('index');
    expect(raw).toContain('/media/J2cpNxdkMPJ3EZmGxbCpvSfe6E.png');
    expect(sel.map((e) => e.card!.fit)).toEqual(selected.map((s) => s.fit));
  });
});

describe('home: her two further projects', () => {
  test('Orbit and Educademy, in a list named "More projects" (no visible heading), after the cards', () => {
    const { raw } = load('index');
    const more = work().querySelector('ul[aria-label="More projects"]')!;
    expect(more).toBeTruthy();
    expect(further.map((e) => e.slug)).toEqual(['orbit', 'educademy']);
    expect(minis()).toHaveLength(2);
    expect(more.querySelectorAll('a').map((a) => a.getAttribute('href'))).toEqual(['/orbit', '/educademy']);
    expect(raw.indexOf('aria-label="More projects"')).toBeGreaterThan(raw.lastIndexOf('class="card"'));
    expect(more.querySelectorAll('h2')).toHaveLength(0);
  });

  test.each(further.map((e, i) => [e.slug, i] as const))('%s: one link (her Play title), her Context · Timeline, the thumbnail aria-hidden', (slug, i) => {
    const li = minis()[i];
    const e = further[i];
    const links = li.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe(`/${slug}`);
    expect(links[0].hasAttribute('data-v')).toBe(true);
    expect(links[0].parentNode?.tagName).toBe('H3');
    const p = play.items.find((x) => x.href === `/${slug}`)!;
    expect(text(links[0].innerHTML)).toBe(p.title);
    const tags = li.querySelectorAll('[data-v]').map((v) => text(v.innerHTML)).slice(1);
    expect(tags).toEqual(e.tags.map((t) => t.text));
    expect(tags).toHaveLength(2);
    const thumb = li.querySelector('.mini__media')!;
    expect(thumb.getAttribute('aria-hidden')).toBe('true');
    expect(thumb.getAttribute('style')).toBe(`background: ${p.tone}`);
    const files = thumb.querySelectorAll('img').map((img) => fileOf(srcOf(img)));
    expect(files).toEqual(p.media.map((m) => fileOf(m)));
    for (const img of thumb.querySelectorAll('img')) expect(img.getAttribute('alt')).toBe('');
    expect(thumb.querySelectorAll('button')).toHaveLength(0);
  });

  test('her Context · Timeline, as she typed them', () => {
    expect(minis().map((li) => li.querySelectorAll('.mini__meta [data-v]').map((v) => text(v.innerHTML)))).toEqual([
      ['UX Research X UMD', 'MAR 2025 - JUN 2025'],
      ['Education X Personal Project', 'AUG 2023'],
    ]);
  });
});

describe('home: loading and motion', () => {
  test('no GIF carries a src in the HTML (outside <noscript>); the managers mount them', () => {
    const { root } = load('index');
    const gifs = root.querySelectorAll('img').filter((i) => /\.gif(?:[?#]|$)/.test(srcOf(i)));
    expect(gifs.length).toBeGreaterThanOrEqual(2);
    for (const g of gifs) {
      expect(g.hasAttribute('src'), srcOf(g)).toBe(false);
      expect(g.hasAttribute('data-src')).toBe(true);
    }
    // nor is a GIF the page's preload
    expect(root.querySelectorAll('link[rel=preload][as=image]').filter((l) => /\.gif/.test(l.getAttribute('href') ?? ''))).toHaveLength(0);
  });

  test('no view-transition names', () => {
    const { raw } = load('index');
    expect(raw).not.toMatch(/view-transition-name/);
  });
});
