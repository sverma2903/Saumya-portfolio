/**
 * The home page stub on the built site (v2 WP0 M2, SPEC-V2 §9 WP0 M2 task 1; WP2 rewrites this file with the final home,
 * §9 WP2). The hero stub (her headline and sub-line), section#work with her Framer anchor #projects, her "Selected
 * Projects ↓", her four selected projects in her order (title as the one link, her line, her eyebrow · date, her card
 * cover and logo with their alt drafts), and her two further projects in a list named "More projects".
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { home, labels, selected } from '@/content/site';
import { caseEntries } from '@/data/cases';
import { alt } from '@/data/alt';
import { stripHtml } from '@/lib/text';
import { fileOf } from '@/lib/staging';
import { distExists, load } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const text = (html: string | undefined) => stripHtml(html ?? '');

describe('home (WP0 M2 stub)', () => {
  test('the hero stub: section.hero[data-hero], her headline as the h1, her sub-line, an empty stage', () => {
    const { root } = load('index');
    const hero = root.querySelectorAll('[data-hero]');
    expect(hero).toHaveLength(1);
    expect(hero[0].tagName).toBe('SECTION');
    const h1 = hero[0].querySelector('h1[data-v]')!;
    expect(text(h1.innerHTML)).toBe(stripHtml(home.headline));
    expect(text(hero[0].querySelector('.hero__sub[data-v]')?.innerHTML)).toBe(stripHtml(home.sub));
    expect(hero[0].querySelectorAll('[data-hero-stage]')).toHaveLength(1);
  });

  test('section#work holds #projects and her "Selected Projects ↓" (h2, data-v)', () => {
    const { root } = load('index');
    const work = root.querySelector('section#work')!;
    expect(work).toBeTruthy();
    expect(work.querySelector('#projects')?.getAttribute('data-alias-of')).toBe('work');
    const h2 = work.querySelector('h2#work-h')!;
    expect(h2.hasAttribute('data-v')).toBe(true);
    expect(text(h2.innerHTML)).toBe(labels.selected);
  });

  test('her four selected projects in her order: one link each (her title), her line, eyebrow · date', () => {
    const { root } = load('index');
    const lists = root.querySelectorAll('section#work ul');
    const items = lists[0].querySelectorAll('li');
    const sel = caseEntries.filter((e) => e.group === 'selected');
    expect(items).toHaveLength(sel.length);
    items.forEach((li, i) => {
      const links = li.querySelectorAll('a');
      expect(links, sel[i].slug).toHaveLength(1);
      expect(links[0].getAttribute('href')).toBe(`/${sel[i].slug}`);
      expect(links[0].hasAttribute('data-v')).toBe(true);
      expect(text(links[0].innerHTML)).toBe(selected[i].title);
      expect(li.querySelectorAll('[data-v]').map((v) => text(v.innerHTML))).toEqual([selected[i].title, selected[i].text, ...sel[i].tags.map((t) => t.text)]);
    });
  });

  test('each selected project shows her card cover and logo, with their alt drafts; GIFs never carry a src', () => {
    const { root, raw } = load('index');
    for (const s of selected) {
      for (const m of [s.cover, s.logo]) {
        const f = fileOf(m);
        expect(raw, f).toContain(`/media/${f}`);
        const el = root.querySelectorAll('img').find((i) => (i.getAttribute('src') ?? i.getAttribute('data-src') ?? '').endsWith(`/media/${f}`));
        expect(el, f).toBeTruthy();
        expect(el!.getAttribute('alt'), f).toBe(alt(f));
        if (f.endsWith('.gif')) expect(el!.hasAttribute('src'), f).toBe(false);
      }
    }
    // her PFF card composite appears only here
    expect(raw).toContain('/media/J2cpNxdkMPJ3EZmGxbCpvSfe6E.png');
  });

  test('her two further projects sit in a list named "More projects"', () => {
    const { root } = load('index');
    const more = root.querySelector('ul[aria-label="More projects"]')!;
    expect(more).toBeTruthy();
    expect(more.querySelectorAll('a').map((a) => a.getAttribute('href'))).toEqual(['/orbit', '/educademy']);
  });

  test('no view-transition names', () => {
    const { raw } = load('index');
    expect(raw).not.toMatch(/view-transition-name/);
  });
});
