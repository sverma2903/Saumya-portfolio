/**
 * The case template on the built pages, trimmed by v2 WP0 M2 to the header, the chapters, the legacy anchors and the
 * next case (SPEC-V2 §5.2, §10; WP3 rewrites this file). The Key plan, Decision schedule, Levels rail, section marks,
 * omit runs and match line went with their modules.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import type { HTMLElement } from 'node-html-parser';
import { cases } from '@/content/site';
import { COVERS, caseEntry, deckOf, nextCase } from '@/data/cases';
import { aliasesFor } from '@/data/legacy-anchors';
import { stripHtml } from '@/lib/text';
import { srcOf } from '@/lib/staging';
import { kindOf } from '@/components/media/media-lib';
import type { CaseSlug } from '@/lib/verbatim';
import { distExists, load } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const text = (el: HTMLElement | null | undefined) => stripHtml(el?.innerHTML ?? '');
/** her text inside an element with its chrome removed (what the verbatim guard reads) */
const hers = (el: HTMLElement) => stripHtml(el.querySelectorAll('[data-v]').map((v) => v.innerHTML).join(' '));

describe.each(cases.map((c) => c.slug as CaseSlug))('%s', (slug) => {
  const cs = cases.find((c) => c.slug === slug)!;
  const page = () => load(slug).root;

  test('header: eyebrow, h1, deck rule, her meta as a plain dl, primary-CTA rule, the 16:9 cover', () => {
    const head = page().querySelector('header[data-case-head]')!;
    expect(head).toBeTruthy();
    expect(text(head.querySelector('.case-head__eyebrow'))).toBe(stripHtml(cs.eyebrow));
    expect(text(head.querySelector('h1'))).toBe(stripHtml(cs.title));
    expect(text(head.querySelector('.case-head__deck'))).toBe(deckOf(slug).text);
    const meta = head.querySelector('dl.meta')!;
    expect(meta.querySelectorAll('dt').map((d) => text(d))).toEqual(cs.meta.map(([k]) => stripHtml(k)));
    expect(meta.querySelectorAll('dd').map((d) => text(d))).toEqual(cs.meta.map(([, v]) => stripHtml(v)));
    const firstCta = cs.sections[0].blocks.find((b) => b.t === 'cta');
    const primary = head.querySelector('.case-head__cta');
    if (firstCta && firstCta.t === 'cta') {
      expect(primary?.getAttribute('href')).toBe(firstCta.items[0].href);
      expect(text(primary)).toBe(firstCta.items[0].label);
      if (firstCta.items[1]) expect(head.querySelector('.case-head__second')?.getAttribute('href')).toBe(firstCta.items[1].href);
    } else expect(primary).toBeNull();
    expect(['csbs', 'orbit', 'educademy'].includes(slug)).toBe(!primary);
    // no v1 title block, revision tag or sheet line
    expect(head.querySelector('.titleblock, .titleblock__rev, .titleblock__sheet')).toBeNull();
    const plate = head.querySelector('[data-plate]')!;
    expect(plate).toBeTruthy();
    expect(plate.getAttribute('style') ?? '').not.toContain('view-transition-name');
    expect(plate.querySelector('button.plate__open')).toBeNull(); // the cover is not enlargeable
    expect(plate.querySelector('.plate__view')?.getAttribute('style')).toMatch(/aspect-ratio: 1\.77/);
    // the preload is the cover's LCP layer: the largest on screen (least inset); the top layer is fetchpriority=high
    const layers = COVERS[slug].layers;
    const lcpLayer = layers.reduce((a, l) => ((l.pad ?? 0) <= (a.pad ?? 0) ? l : a));
    // an animated cover (CSBS's GIF) is preloaded from a one-line script unless Save-Data is on (Base.astro)
    const href = srcOf(lcpLayer.file);
    if (/\.gif$/i.test(href)) {
      expect(page().querySelector('link[rel=preload][as=image]')).toBeNull();
      expect(page().querySelectorAll('head script').some((s) => s.text.includes('data-save') && s.text.includes(`href="${href}"`))).toBe(true);
    } else expect(page().querySelector('link[rel=preload][as=image]')?.getAttribute('href')).toBe(href);
    const top = layers[layers.length - 1].file;
    if (kindOf(top) !== 'gif') expect(page().querySelector('img[fetchpriority=high]')?.getAttribute('src')).toBe(srcOf(top));
  });

  test('chapters: ids, a focusable h2 of her label, legacy anchors inside their chapter, no script between blocks', () => {
    const secs = page().querySelectorAll('main section.chapter');
    expect(secs.map((s) => s.id)).toEqual(cs.sections.map((s) => s.id));
    secs.forEach((sec, i) => {
      expect(sec.getAttribute('aria-labelledby')).toBe(`${sec.id}-h`);
      const h2 = sec.querySelector(`#${sec.id}-h`)!;
      expect(h2.tagName).toBe('H2');
      expect(h2.getAttribute('tabindex')).toBe('-1');
      expect(h2.hasAttribute('data-v')).toBe(true);
      expect(text(h2)).toBe(cs.sections[i].label);
      for (const alias of aliasesFor(slug, sec.id)) expect(sec.querySelector(`#${alias}`), `${slug}#${alias}`).toBeTruthy();
      // the §6 rhythm is sibling-based: nothing but blocks, runs and the label between blocks
      const kids = sec.childNodes.filter((n) => (n as HTMLElement).tagName) as HTMLElement[];
      expect(kids.filter((k) => k.tagName === 'SCRIPT' || k.tagName === 'STYLE')).toHaveLength(0);
      // no v1 section marks, omit runs or plan view
      expect(sec.querySelector('.section-mark, [data-omit-run], [data-plan]')).toBeNull();
    });
  });

  test('next: the next case (cycling), her title as its one link, her line', () => {
    const next = nextCase(slug);
    const nx = page().querySelectorAll('[data-next]');
    expect(nx).toHaveLength(1);
    expect(nx[0].querySelectorAll('a').map((a) => a.getAttribute('href'))).toEqual([`/${next}`]);
    expect(hers(nx[0])).toContain(stripHtml(caseEntry(next).title.text));
    expect(hers(nx[0])).toContain(stripHtml(caseEntry(next).line.text));
  });
});

test('cycling: cloudflare → pff → csbs → u-up → orbit → educademy → cloudflare', () => {
  expect(cases.map((c) => nextCase(c.slug as CaseSlug))).toEqual(['pff', 'csbs', 'u-up', 'orbit', 'educademy', 'cloudflare']);
});
