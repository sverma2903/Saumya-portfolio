/**
 * WP4b · the media system's markup contracts in the built pages (run after `astro build`).
 * Loading policy (§6.3/§7.2), no-JS twins, the Highlights player, the phone walkthroughs, the strips, and the lightbox.
 * v2 WP0 M2: the section cut (Compare) and the figure-facts checks are gone with those parts; the lightbox checks from
 * integration.test.ts and a11y-r1.test.ts moved here (SPEC-V2 §10). WP4 replaces this file with media.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { cases } from '@/content/site';
import { ui } from '@/data/ui';
import { stripHtml } from '@/lib/text';
import type { CaseSlug } from '@/lib/verbatim';
import { DIST, distExists, load, PAGES } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

describe.each(PAGES)('%s · media loading policy', (page) => {
  test('GIFs and videos carry no src in HTML (only the page LCP GIF), and each (but that one) has a <noscript> twin', () => {
    const { root } = load(page);
    const gifs = root.querySelectorAll('img[data-gif]');
    const eager = gifs.filter((g) => g.hasAttribute('src'));
    if (page === 'csbs') {
      // the CSBS cover GIF is the page's LCP: fetchpriority high, painted early (§7.2)
      expect(eager.map((g) => g.getAttribute('src'))).toEqual(['/media/hc5LSNViBiB98sAACx272BNZYw.gif']);
      expect(eager[0].getAttribute('fetchpriority')).toBe('high');
    } else {
      expect(eager).toHaveLength(0);
    }
    for (const g of gifs) {
      expect(g.getAttribute('data-src') ?? g.getAttribute('src'), 'a GIF without a source').toBeTruthy();
      expect(Number(g.getAttribute('width')) > 0 && Number(g.getAttribute('height')) > 0).toBe(true);
    }
    const vids = root.querySelectorAll('video[data-vid]');
    for (const v of vids) {
      expect(v.hasAttribute('src')).toBe(false);
      expect(v.getAttribute('preload')).toBe('none');
      expect(v.hasAttribute('playsinline')).toBe(true);
      expect(v.hasAttribute('autoplay')).toBe(false);
    }
    const twins = root.querySelectorAll('noscript').map((n) => n.innerHTML);
    // the LCP GIF has a real src, so it renders without JS by itself: a twin would paint it twice
    for (const m of [...gifs.filter((g) => !g.hasAttribute('src')), ...vids]) {
      const src = (m.getAttribute('data-src') ?? m.getAttribute('src') ?? '').replace(/#t=[\d.]+$/, '');
      expect(twins.some((t) => t.includes(`src="${src}"`)), `no <noscript> twin for ${src}`).toBe(true);
    }
  });

  test('an image without a name (alt "") is never described (presentation-role conflict); videos may be', () => {
    const { root } = load(page);
    for (const img of root.querySelectorAll('img[aria-describedby]')) {
      expect(img.getAttribute('alt'), img.getAttribute('src') ?? img.getAttribute('data-src') ?? '').not.toBe('');
    }
  });
});

describe('Cloudflare W4 (v2: no section cut)', () => {
  test('her final screen is a normal feature figure; the wireframe still renders where she placed it', () => {
    const { root } = load('cloudflare');
    expect(root.querySelectorAll('[data-compare]')).toHaveLength(0);
    expect(root.querySelector('[data-block="feature"] [data-plate][data-file="lR8M0Y29rJGG4GIE3nmmHsmo08.jpg"]')).toBeTruthy();
    expect(root.querySelector('[data-plate][data-file="iaZFTmw1LjJ6sFQCiaDCjYl5wOU.jpg"]')).toBeTruthy();
  });
});

describe('the Highlights player (PFF)', () => {
  test('five steps, each with her lede and one panel; the GIF first, then four videos', () => {
    const { root } = load('pff');
    const player = root.querySelector('[data-player]')!;
    expect(player).toBeTruthy();
    const tabs = player.querySelectorAll('[data-player-tab]');
    const panels = player.querySelectorAll('[data-player-panel]');
    expect(tabs).toHaveLength(5);
    expect(panels).toHaveLength(5);
    for (const t of tabs) expect(t.querySelector('[data-v]')?.text.trim().length).toBeGreaterThan(20);
    expect(panels[0].querySelector('img[data-gif]')).toBeTruthy();
    for (const p of panels.slice(1)) expect(p.querySelector('video[data-vid]')).toBeTruthy();
    // the tabs pattern is applied by script at ≥ 1024 only: the HTML is a plain, readable list
    expect(player.querySelector('[role=tablist]')).toBeNull();
  });
});

describe('phone walkthroughs', () => {
  test.each([
    ['u-up', ['fvgOb7', 'sXzdMl', 'LDyuw9']],
    ['educademy', ['so2bh2', 'n8B6Uj', 'so2bh2']],
  ] as const)('%s: stacked steps with their phones; the sticky stage waits for script', (page, files) => {
    const { root } = load(page);
    const run = root.querySelector('[data-renderer="phone"]')!;
    expect(run).toBeTruthy();
    const steps = run.querySelectorAll('[data-walk-step]');
    expect(steps.map((s) => (s.querySelector('[data-plate]')?.getAttribute('data-file') ?? '').slice(0, 6))).toEqual([...files]);
    const stage = run.querySelector('[data-walk-stage]')!;
    expect(stage.hasAttribute('hidden')).toBe(true);
    expect(stage.querySelectorAll('img[src]')).toHaveLength(0);
  });
});

describe('the lightbox dialog', () => {
  test('a labelled, described native dialog with navigation and close', () => {
    const { root } = load('cloudflare');
    const d = root.querySelector('dialog.detail')!;
    expect(d.getAttribute('aria-labelledby')).toBe('dt-fig');
    expect(d.getAttribute('aria-describedby')).toBe('dt-cap');
    for (const act of ['prev', 'next', 'close']) expect(d.querySelector(`[data-dt-act="${act}"]`), act).toBeTruthy();
  });

  // moved from a11y-r1.test.ts (v2 WP0 M2): every page's lightbox carries a polite status line (steps are said)
  test.each(PAGES)('%s: the lightbox live region', (pg) => {
    const { root } = load(pg);
    const dlg = root.querySelector('dialog.detail')!;
    expect(dlg.getAttribute('data-t-live')).toBe('Image {i} of {n}');
    const live = dlg.querySelector('[data-dt-live]')!;
    expect(live.getAttribute('role')).toBe('status');
    expect(live.getAttribute('aria-live')).toBe('polite');
  });

  // moved from integration.test.ts (v2 WP0 M2)
  test.each(PAGES)('%s: the page loads the lightbox opener (sv:fig-open listener) through DetailViewer', (page) => {
    const { root } = load(page);
    expect(root.querySelectorAll('dialog.detail[data-dialog="detail"]')).toHaveLength(1);
    const scripts = root.querySelectorAll('script[type="module"]').map((s) => s.getAttribute('src') ?? '');
    expect(scripts.some((s) => /DetailViewer/.test(s))).toBe(true);
  });

  // moved from integration.test.ts (v2 WP0 M2). One keyboard Enlarge per plate: the controls' Enlarge where the
  // controls show, else the trigger over the media. The narrated video (Teachable) shows only its play button before
  // its first play, so its trigger is the Enlarge until then (video.ts hands the role to the controls on first play).
  test.each(PAGES)('%s: every enlargeable plate starts with exactly one Enlarge in the tab order', (page) => {
    const { root } = load(page);
    for (const p of root.querySelectorAll('[data-plate]')) {
      const cover = p.querySelector('button.plate__open[data-enlarge]');
      if (!cover) continue;
      const file = p.getAttribute('data-file') ?? '';
      const inTabOrder = cover.getAttribute('tabindex') !== '-1' && cover.getAttribute('aria-hidden') !== 'true';
      const controlsEnlarge = !!p.querySelector('[data-mc-enlarge]');
      const soundFirst = !!p.querySelector('[data-mc-sound]');
      expect(inTabOrder, file).toBe(!controlsEnlarge || soundFirst);
      expect(cover.hasAttribute('data-cover-until-played'), file).toBe(controlsEnlarge && soundFirst);
    }
  });
});

describe('mobile strips', () => {
  test('the PFF phone row scrolls inside a row strip (each phone keeps its own Enlarge; no strip-wide button)', () => {
    const { root } = load('pff');
    const strip = root.querySelector('[data-strip].strip--row')!;
    expect(strip).toBeTruthy();
    expect(strip.querySelectorAll('.gallery--phones [data-plate]')).toHaveLength(6);
    expect(strip.querySelector('[data-strip-enlarge]')).toBeNull();
    expect(strip.querySelector('[data-strip-win]')?.getAttribute('data-label')).toBeTruthy(); // its region name
  });
  test('below 768 the PFF phone row is a flex row of 160 px phones (as a grid in a max-content track, each phone is 0 × 0)', () => {
    const { root } = load('pff');
    const linked = root.querySelectorAll('link[rel=stylesheet]').map((l) => l.getAttribute('href') ?? '').filter((h) => h.startsWith('/_astro/'));
    const css = [...root.querySelectorAll('style').map((s) => s.text), ...linked.map((h) => fs.readFileSync(path.join(DIST, h), 'utf8'))].join('\n');
    const blocks = [...css.matchAll(/@media \((?:max-width:\s*767\.98px|width\s*<=\s*767\.98px)\)\s*\{/g)].map((m) => {
      let depth = 1, i = m.index! + m[0].length;
      for (; i < css.length && depth; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
      return css.slice(m.index! + m[0].length, i - 1);
    });
    const sel = String.raw`\.gallery--phones(?:\[data-astro-cid-\w+\])?`;
    const row = blocks.find((b) => new RegExp(String.raw`(?:^|\})${sel}\{[^}]*\bdisplay:\s*flex\b`).test(b));
    expect(row, 'a .gallery--phones { display: flex } rule inside @media (max-width: 767.98px)').toBeTruthy();
    expect(row).toMatch(new RegExp(String.raw`${sel}\s*>\s*\.gallery__item(?:\[data-astro-cid-\w+\])?\{[^}]*\bflex:\s*0 0 calc\(var\(--s-10\) \+ var\(--s-6\)\)`));
  });
  // below 768 every strip window is a focusable named region (strip.ts), so its name must be its own (axe
  // landmark-unique) and must say it scrolls: never a bare heading, never a chapter's region name
  const cue = ui.media.scrollContext.slice(0, ui.media.scrollContext.indexOf(','));
  test.each(cases.map((c) => c.slug as CaseSlug))('%s: strip region names are unique, say they scroll, and are no chapter or heading name', (slug) => {
    const { root } = load(slug);
    const names = root.querySelectorAll('[data-strip-win]').map((w) => w.getAttribute('data-label') ?? '');
    const cs = cases.find((c) => c.slug === slug)!;
    if (['cloudflare', 'csbs', 'educademy', 'pff'].includes(slug)) expect(names.length).toBeGreaterThan(1);
    expect(new Set(names).size).toBe(names.length);
    const taken = new Set([
      ...cs.sections.map((s) => stripHtml(s.label)),
      ...root.querySelectorAll('h1, h2, h3, h4, h5, h6').map((h) => stripHtml(h.innerHTML).trim()),
      ...root.querySelectorAll('[aria-label]:not([data-strip-win])').map((el) => el.getAttribute('aria-label')!),
    ]);
    for (const n of names) {
      expect(n.startsWith(cue), n).toBe(true);
      expect(taken.has(n), n).toBe(false);
    }
    // the filmstrip is a region in the HTML itself (it scrolls at every width): its aria-label is its data-label
    for (const w of root.querySelectorAll('[data-strip-win][role="region"]')) expect(w.getAttribute('aria-label')).toBe(w.getAttribute('data-label'));
  });
  test('the Cloudflare configuration-flow diagram is an image strip with a labelled Enlarge button', () => {
    const { root } = load('cloudflare');
    const plate = root.querySelector('[data-plate][data-file="WgCbjKzHjiwauZbYEdrJmoKdl7Q.jpg"]')!;
    const strip = plate.closest('[data-strip]')!;
    expect(strip.classList.contains('strip--image')).toBe(true);
    expect(strip.querySelector('[data-strip-enlarge]')?.getAttribute('aria-label')).toMatch(/^Enlarge(: | image, )/);
    expect(plate.getAttribute('data-fmt')).toBe('PNG'); // a .jpg name, PNG bytes: the detail reports the truth
  });
});
