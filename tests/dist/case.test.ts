/**
 * The case template on the built pages (SPEC-V2 §5.2, §6, §9 WP3 acceptance 1). Per case:
 *   header     her eyebrow, title (h1), deck (deckOf), meta pairs verbatim in a plain dl; the primary-CTA rule (her
 *              first-section CTA promoted: an outline pill, PFF's "Outcome" as .case-head__second → #highlights); the
 *              16:9 cover with no view-transition name, not enlargeable, and the right LCP preload
 *   chapters   her section ids and labels as h2 in her order; the label is .vh exactly when it repeats her first `h`;
 *              legacy anchors inside their chapter; no <script>/<style> between blocks
 *   blocks     every block root is .blk.blk--{t} with its ctx id, on its track (measure / is-figure / is-wide) as
 *              blocks-ctx resolves it; every .blk--stats a direct child of its chapter in the measure; headings at
 *              their levels; the stats numeral rule; the feature renderer lib/features.ts chose
 *   names      every enlarge trigger on the page has its own name (§6.1, " (i of n)" where her caption or context
 *              repeats); every list of hers keeps role="list" (VoiceOver drops a list styled list-style: none)
 *   contents   nav.contents (named "Contents", JS-only) lists every label with href="#{id}"
 *   next       [data-next] links /{nextCase} once, with her next title and line, and the next card's media as a
 *              decorative still that plays on hover
 */
import { beforeAll, describe, expect, test } from 'vitest';
import type { HTMLElement } from 'node-html-parser';
import { cases } from '@/content/site';
import { COVERS, caseEntry, deckOf, nextCase } from '@/data/cases';
import { aliasesFor } from '@/data/legacy-anchors';
import { ui } from '@/data/ui';
import { chapterCtxs, isNumeralRow, labelRepeatsHeading } from '@/lib/blocks-ctx';
import { stripHtml } from '@/lib/text';
import { fileOf, srcOf } from '@/lib/staging';
import { kindOf } from '@/components/media/media-lib';
import type { Block } from '@/lib/blocks';
import type { CaseSlug } from '@/lib/verbatim';
import { distExists, load } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const text = (el: HTMLElement | null | undefined) => stripHtml(el?.innerHTML ?? '');
/** her text inside an element with its chrome removed (what the verbatim guard reads) */
const hers = (el: HTMLElement) => stripHtml(el.querySelectorAll('[data-v]').map((v) => v.innerHTML).join(' '));
const classes = (el: HTMLElement) => (el.getAttribute('class') ?? '').split(/\s+/);

describe.each(cases.map((c) => c.slug as CaseSlug))('%s', (slug) => {
  const cs = cases.find((c) => c.slug === slug)!;
  const page = () => load(slug).root;
  const chapters = chapterCtxs(cs);

  test('header: eyebrow, h1, deck = deckOf, her meta pairs in a plain dl', () => {
    const head = page().querySelector('main header[data-case-head]')!;
    expect(head).toBeTruthy();
    expect(text(head.querySelector('.case-head__eyebrow'))).toBe(stripHtml(cs.eyebrow));
    expect(head.querySelectorAll('h1')).toHaveLength(1);
    expect(text(head.querySelector('h1'))).toBe(stripHtml(cs.title));
    expect(text(head.querySelector('.case-head__deck'))).toBe(deckOf(slug).text);
    for (const sel of ['.case-head__eyebrow', 'h1', '.case-head__deck']) expect(head.querySelector(sel)!.hasAttribute('data-v'), sel).toBe(true);
    const meta = head.querySelector('dl.meta')!;
    expect(meta.querySelectorAll('dt').map((d) => text(d))).toEqual(cs.meta.map(([k]) => stripHtml(k)));
    expect(meta.querySelectorAll('dd').map((d) => text(d))).toEqual(cs.meta.map(([, v]) => stripHtml(v)));
    // no v1 title block, revision tag or sheet line
    expect(head.querySelector('.titleblock, .titleblock__rev, .titleblock__sheet')).toBeNull();
  });

  test('header: the primary CTA is her first-section CTA (outline pill), a second item a text link', () => {
    const head = page().querySelector('header[data-case-head]')!;
    const firstCta = cs.sections[0].blocks.find((b) => b.t === 'cta');
    const primary = head.querySelector('.case-head__cta');
    if (firstCta && firstCta.t === 'cta') {
      expect(primary?.getAttribute('href')).toBe(firstCta.items[0].href);
      expect(text(primary)).toBe(firstCta.items[0].label);
      expect(classes(primary!)).toContain('pill');
      const second = head.querySelector('.case-head__second');
      if (firstCta.items[1]) {
        expect(second?.getAttribute('href')).toBe(firstCta.items[1].href);
        expect(text(second)).toBe(firstCta.items[1].label);
        expect(classes(second!)).not.toContain('pill');
      } else expect(second).toBeNull();
      // the CTA also stays where she placed it in the body
      expect(page().querySelectorAll('section.chapter .blk--cta a').some((a) => a.getAttribute('href') === firstCta.items[0].href)).toBe(true);
    } else expect(primary).toBeNull();
    expect(['csbs', 'orbit', 'educademy'].includes(slug)).toBe(!primary);
    if (slug === 'pff') expect(head.querySelector('.case-head__second')?.getAttribute('href')).toBe('#highlights');
  });

  test('cover: 16:9 on her stage, not enlargeable, no view-transition name, the right LCP preload', () => {
    const head = page().querySelector('header[data-case-head]')!;
    const plate = head.querySelector('[data-case-cover] [data-plate]')!;
    expect(plate).toBeTruthy();
    expect(page().querySelector('[style*="view-transition-name"]')).toBeNull();
    expect(plate.querySelector('button.plate__open, [data-enlarge]')).toBeNull();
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

  test('chapters: her ids and labels in order, a focusable h2, legacy anchors inside, nothing between blocks but blocks', () => {
    const secs = page().querySelectorAll('main section.chapter');
    expect(secs.map((s) => s.id)).toEqual(cs.sections.map((s) => s.id));
    secs.forEach((sec, i) => {
      expect(sec.getAttribute('aria-labelledby')).toBe(`${sec.id}-h`);
      const h2 = sec.querySelector(`#${sec.id}-h`)!;
      expect(h2.tagName).toBe('H2');
      expect(h2.parentNode).toBe(sec);
      expect(h2.getAttribute('tabindex')).toBe('-1');
      expect(h2.hasAttribute('data-v')).toBe(true);
      expect(classes(h2)).toContain('chapter__label');
      expect(text(h2)).toBe(cs.sections[i].label);
      for (const alias of aliasesFor(slug, sec.id)) expect(sec.querySelector(`#${alias}`), `${slug}#${alias}`).toBeTruthy();
      // the §6 rhythm is sibling-based: nothing but anchors, the label, blocks and runs between blocks
      const kids = sec.childNodes.filter((n) => (n as HTMLElement).tagName) as HTMLElement[];
      expect(kids.filter((k) => k.tagName === 'SCRIPT' || k.tagName === 'STYLE')).toHaveLength(0);
      for (const k of kids) expect(classes(k).some((c) => ['legacy-anchor', 'chapter__label', 'blk'].includes(c)), `${sec.id}: <${k.tagName.toLowerCase()} class="${k.getAttribute('class')}">`).toBe(true);
      // no v1 section marks, omit runs, plan view, numbers or minutes
      expect(sec.querySelector('.section-mark, [data-omit-run], [data-plan], .chapter__no, .chapter__min')).toBeNull();
    });
  });

  test('the label is visually hidden exactly when it repeats her first heading in the chapter', () => {
    for (const s of cs.sections) {
      const h2 = page().querySelector(`#${s.id}-h`)!;
      const first = s.blocks.find((b) => b.t === 'h');
      const repeats = !!first && first.t === 'h' && stripHtml(first.text) === stripHtml(s.label);
      expect(labelRepeatsHeading(s)).toBe(repeats);
      expect(classes(h2).includes('vh'), `${slug}#${s.id}`).toBe(repeats);
    }
  });

  test('blocks: every block root carries its type and ctx id, on the track blocks-ctx resolves', () => {
    for (const ch of chapters) {
      const sec = page().querySelector(`section#${ch.section.id}`)!;
      for (const g of ch.groups) {
        if (g.kind === 'run') {
          const run = sec.childNodes.find((n) => (n as HTMLElement).getAttribute?.('data-renderer') === g.renderer) as HTMLElement | undefined;
          expect(run, `${ch.section.id}: ${g.renderer} run`).toBeTruthy();
          expect(classes(run!)).toEqual(expect.arrayContaining(['blk', 'blk--run', 'is-wide']));
          continue;
        }
        const b = ch.section.blocks[g.index];
        const ctx = ch.ctxs[g.index];
        const el = sec.querySelector(`#${ctx.id}`)!;
        expect(el, `${ctx.id}`).toBeTruthy();
        expect(el.parentNode, `${ctx.id} is a direct child of its chapter`).toBe(sec);
        expect(el.getAttribute('data-block')).toBe(b.t);
        const cl = classes(el);
        expect(cl).toEqual(expect.arrayContaining(['blk', `blk--${b.t}`]));
        const track = cl.includes('is-wide') ? 'wide' : cl.includes('is-figure') ? 'figure' : 'measure';
        const figureType = b.t === 'media' || b.t === 'cards';
        // a single plate her staging caps narrower than the measure is never spread on the wide track
        if (ctx.wide && !(b.t === 'media' && track === 'figure')) expect(track, `${ctx.id} (${b.t})`).toBe('wide');
        if (!ctx.wide) expect(track, `${ctx.id} (${b.t})`).toBe(figureType ? 'figure' : 'measure');
        if (b.t === 'feature') expect(el.getAttribute('data-renderer')).toBe(g.renderer);
      }
    }
  });

  test('stats sit in the measure: a direct child of the chapter, neither wide nor figure; the numeral rule', () => {
    const stats = page().querySelectorAll('.blk--stats');
    const blocks = cs.sections.flatMap((s) => s.blocks).filter((b): b is Extract<Block, { t: 'stats' }> => b.t === 'stats');
    expect(stats).toHaveLength(blocks.length);
    stats.forEach((st, i) => {
      expect((st.parentNode as HTMLElement).tagName).toBe('SECTION');
      expect(classes(st.parentNode as HTMLElement)).toContain('chapter');
      expect(classes(st)).not.toContain('is-wide');
      expect(classes(st)).not.toContain('is-figure');
      const ul = st.querySelector('ul.stats')!;
      expect(classes(ul)).toContain(isNumeralRow(blocks[i].items.map((it) => it.v)) ? 'stats--num' : 'stats--phrase');
      // each value is her whole string, never split into number and unit
      expect(ul.querySelectorAll('.stat__v').map((v) => text(v))).toEqual(blocks[i].items.map((it) => stripHtml(it.v)));
    });
  });

  test('headings: her `h` is an h3 (class h2); every other block title is h3 before her first `h`, h4 after', () => {
    for (const ch of chapters) {
      ch.section.blocks.forEach((b, i) => {
        const ctx = ch.ctxs[i];
        const el = page().querySelector(`#${ctx.id}`);
        if (!el) return; // a run member renders inside its run
        if (b.t === 'h') {
          const h = el.querySelector('h3')!;
          expect(h.id).toBe(ctx.headingId);
          expect(classes(h)).toContain('h2');
          expect(text(h)).toBe(stripHtml(b.text));
        }
        if (b.t === 'h3') expect(el.querySelector(`h${ctx.hl}.h3`), ctx.id).toBeTruthy();
        if (b.t === 'cards' || b.t === 'insights' || b.t === 'stories' || b.t === 'concept') {
          const other = ctx.hl === 3 ? 'h4' : 'h3';
          expect(el.querySelector(`h${ctx.hl}`), ctx.id).toBeTruthy();
          expect(el.querySelector(other), ctx.id).toBeNull();
        }
      });
    }
  });

  test('names: every enlarge trigger has a name of its own on the page, as chapterCtxs() gave it', () => {
    // the sticky phone stage (WalkthroughPhone) is `hidden` in HTML and, once shown, mirrors the active step's name
    // while the step figures are display:none, so at any moment only one trigger with that name is exposed
    const labels = page().querySelectorAll('main button.plate__open[data-enlarge]')
      .filter((b) => !b.closest('[hidden]'))
      .map((b) => b.getAttribute('aria-label') ?? '');
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every((l) => /^Enlarge(: | image, )/.test(l)), labels.join(' | ')).toBe(true);
    const dup = labels.filter((l, i) => labels.indexOf(l) !== i);
    expect(dup, `${slug}: ${dup.join(' | ')}`).toEqual([]);
    const named = new Set(Object.values(chapters[0].ctxs[0].enlarge ?? {}).flatMap((a) => a.filter((x): x is string => !!x)));
    for (const l of labels) expect(named.has(l), l).toBe(true);
  });

  test('lists: every list her blocks render keeps its list role', () => {
    const lists = page().querySelectorAll('main article.case section.chapter ul, main article.case section.chapter ol');
    expect(lists.length).toBeGreaterThan(0);
    const bare = lists.filter((l) => l.getAttribute('role') !== 'list').map((l) => `${l.getAttribute('class')} in ${l.closest('[id]')?.id}`);
    expect(bare).toEqual([]);
  });

  test('contents: a quiet list of every chapter label, linked to its chapter', () => {
    const nav = page().querySelectorAll('nav.contents');
    expect(nav).toHaveLength(1);
    expect(nav[0].getAttribute('aria-label')).toBe(ui.case.contents);
    expect(nav[0].hasAttribute('data-js-only')).toBe(true);
    const links = nav[0].querySelectorAll('ol > li > a');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(cs.sections.map((s) => `#${s.id}`));
    expect(links.map((a) => text(a))).toEqual(cs.sections.map((s) => s.label));
    expect(links.every((a) => a.hasAttribute('data-v'))).toBe(true);
    // no numbers, lines or markers we invented: her labels are the only text
    expect(stripHtml(nav[0].innerHTML).replace(/\s+/g, '')).toBe(cs.sections.map((s) => s.label).join('').replace(/\s+/g, ''));
  });

  test('next: the next case (cycling), her title as its one link, her line, the next card media as a still', () => {
    const next = nextCase(slug);
    const nx = page().querySelectorAll('[data-next]');
    expect(nx).toHaveLength(1);
    expect(nx[0].tagName).toBe('SECTION');
    expect(nx[0].getAttribute('aria-labelledby')).toBe('next-h');
    expect(nx[0].hasAttribute('data-hover-play')).toBe(true);
    expect(nx[0].querySelectorAll('a').map((a) => a.getAttribute('href'))).toEqual([`/${next}`]);
    expect(text(nx[0].querySelector('h2#next-h a'))).toBe(stripHtml(caseEntry(next).title.text));
    expect(hers(nx[0])).toContain(stripHtml(caseEntry(next).line.text));
    expect(text(nx[0].querySelector('.next__eyebrow'))).toBe(ui.case.next);
    // the media repeats the next page's cover: decorative, a still, never enlargeable, no controls
    const media = nx[0].querySelector('.next__media')!;
    expect(media.getAttribute('aria-hidden')).toBe('true');
    const plate = media.querySelector('[data-plate]')!;
    expect(plate.hasAttribute('data-still')).toBe(true);
    expect(plate.querySelector('button')).toBeNull();
    expect(media.querySelectorAll('img').every((i) => i.getAttribute('alt') === '')).toBe(true);
    const e = caseEntry(next);
    const top = e.card ? fileOf(e.card.cover) : fileOf(e.mini!.layers[e.mini!.layers.length - 1]);
    expect(plate.getAttribute('data-file')).toBe(top);
  });
});

test('cycling: cloudflare → pff → csbs → u-up → orbit → educademy → cloudflare', () => {
  expect(cases.map((c) => nextCase(c.slug as CaseSlug))).toEqual(['pff', 'csbs', 'u-up', 'orbit', 'educademy', 'cloudflare']);
});

test('every block type her cases use renders on at least one case page', () => {
  const seen = new Set<string>();
  for (const c of cases) for (const el of load(c.slug as CaseSlug).root.querySelectorAll('[data-block]')) seen.add(el.getAttribute('data-block')!);
  const used = new Set(cases.flatMap((c) => c.sections.flatMap((s) => s.blocks.map((b) => b.t))));
  for (const t of used) expect(seen, t).toContain(t);
  for (const t of ['h', 'h3', 'lede', 'p', 'list', 'media', 'stats', 'cta', 'callout', 'cards', 'feature', 'stories', 'timeline', 'insights', 'split', 'tabs', 'concept']) expect(used, t).toContain(t);
});

test('the case template module loads once, after the article (never between her blocks)', () => {
  for (const c of cases) {
    const root = load(c.slug as CaseSlug).root;
    const art = root.querySelector('main article.case')!;
    expect(art.querySelectorAll('section.chapter > script, [data-tabs] script, [data-next] > script')).toHaveLength(0);
    const after = art.nextElementSibling;
    expect(after?.tagName).toBe('SCRIPT');
    expect(after?.getAttribute('type')).toBe('module');
  }
});
