/**
 * WP4 · the media system's markup contracts in the built pages (run after `astro build`), SPEC-V2 §6.2–6.3, §9 WP4.
 * The loading policy (v1's assertions, kept), the one pause button, Teachable's ▶, the lightbox shell, the Highlights
 * player, the phone walkthroughs, the strips and their region names, the enlarge triggers, and — read from the
 * source — that every CSS variable the media system reads is defined.
 * (Replaces wp4b-media.test.ts; the lightbox checks moved here from integration.test.ts and a11y-r1.test.ts.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { cases } from '@/content/site';
import { ui } from '@/data/ui';
import { staging } from '@/data/media-staging';
import { stripHtml } from '@/lib/text';
import type { CaseSlug } from '@/lib/verbatim';
import { parse as parseHtml } from 'node-html-parser';
import { DIST, distExists, load, PAGES } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const TEACHABLE = '6GwunOSeX0YVHJspIvJG7W3Q.mp4';

describe.each(PAGES)('%s · media loading policy', (page) => {
  test('GIFs and videos carry no src in HTML (only the page LCP GIF), and each (but that one) has a <noscript> twin', () => {
    const { root } = load(page);
    const gifs = root.querySelectorAll('img[data-gif]');
    const eager = gifs.filter((g) => g.hasAttribute('src'));
    if (page === 'csbs') {
      // the CSBS cover GIF is the page's LCP: fetchpriority high, painted early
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

  test('without JS, each video twin is named and described like the video it stands in for', () => {
    const { root } = load(page);
    const twins = root.querySelectorAll('noscript').flatMap((n) => parseHtml(n.innerHTML).querySelectorAll('video'));
    for (const v of root.querySelectorAll('video[data-vid]')) {
      const src = (v.getAttribute('data-src') ?? '').replace(/#t=[\d.]+$/, '');
      const twin = twins.find((t) => t.getAttribute('src') === src && !t.getAttribute('data-matched'));
      expect(twin, src).toBeTruthy();
      twin!.setAttribute('data-matched', '');
      expect(twin!.getAttribute('aria-label') ?? null, src).toBe(v.getAttribute('aria-label') ?? null);
      expect(twin!.getAttribute('aria-describedby') ?? null, src).toBe(v.getAttribute('aria-describedby') ?? null);
    }
  });

  test('an image without a name (alt "") is never described (presentation-role conflict); videos may be', () => {
    const { root } = load(page);
    for (const img of root.querySelectorAll('img[aria-describedby]')) {
      expect(img.getAttribute('alt'), img.getAttribute('src') ?? img.getAttribute('data-src') ?? '').not.toBe('');
    }
  });

  test('every moving plate has exactly one pause button; a still plate has none', () => {
    const { root } = load(page);
    for (const p of root.querySelectorAll('[data-plate]')) {
      const kind = p.getAttribute('data-kind');
      const file = p.getAttribute('data-file') ?? '';
      const n = p.querySelectorAll('[data-mc-pause]').length;
      if (kind === 'image' || p.hasAttribute('data-still')) expect(n, file).toBe(0);
      else expect(n, file).toBe(1);
    }
    for (const b of root.querySelectorAll('[data-mc-pause]')) {
      expect(b.tagName).toBe('BUTTON');
      expect([ui.media.play, ui.media.pause]).toContain(b.getAttribute('aria-label'));
    }
  });

  test('only Teachable has the ▶ with sound (and Mute)', () => {
    const { root } = load(page);
    for (const sel of ['[data-mc-sound]', '[data-mc-mute]']) {
      const files = root.querySelectorAll(sel).map((b) => b.closest('[data-plate]')?.getAttribute('data-file'));
      expect(files, sel).toEqual(page === 'fun' ? [TEACHABLE] : []);
    }
    if (page === 'fun') {
      const play = root.querySelector('[data-mc-sound]')!;
      expect(play.getAttribute('aria-label')).toBe('Play video with sound, 0:48');
    }
  });

  test('no figure numbers, file facts, drafting voids or browser bars', () => {
    const { root, raw } = load(page);
    expect(root.querySelectorAll('[data-fig-no], [data-native], [data-size], [data-fmt], [data-ph], .ph, .brw, .mprog, [data-mc-prog], [data-mc-restart], [data-mc-enlarge], [data-mc-toggle]')).toHaveLength(0);
    expect(raw).not.toMatch(/FIG\.\s?\d/);
  });

  test('every enlarge trigger is the media itself: one per plate, named "Enlarge…", ≤ 160 characters, in the tab order', () => {
    const { root } = load(page);
    for (const b of root.querySelectorAll('.plate__open')) {
      const label = b.getAttribute('aria-label') ?? '';
      expect(b.tagName).toBe('BUTTON');
      expect(b.hasAttribute('data-enlarge')).toBe(true);
      expect(label.startsWith('Enlarge'), label).toBe(true);
      expect(label.length, label).toBeLessThanOrEqual(160);
      expect(b.getAttribute('tabindex'), label).not.toBe('-1');
      expect(b.getAttribute('aria-hidden'), label).not.toBe('true');
      expect(b.text.trim(), label).toBe('');
    }
    for (const p of root.querySelectorAll('[data-plate]')) {
      expect(p.querySelectorAll('.plate__open').length, p.getAttribute('data-file') ?? '').toBeLessThanOrEqual(1);
    }
  });
});

describe('GIF plates carry their staged length', () => {
  test.each(PAGES)('%s', (page) => {
    for (const p of load(page).root.querySelectorAll('[data-plate][data-kind="gif"]')) {
      const file = p.getAttribute('data-file')!;
      expect(p.getAttribute('data-secs'), file).toBe(String(staging[file]?.gif?.secs));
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
  test('five steps, each with her lede and one panel; the GIF first, then four videos; one pause button each', () => {
    const { root } = load('pff');
    const player = root.querySelector('[data-player]')!;
    expect(player).toBeTruthy();
    const tabs = player.querySelectorAll('[data-player-tab]');
    const panels = player.querySelectorAll('[data-player-panel]');
    expect(tabs).toHaveLength(5);
    expect(panels).toHaveLength(5);
    for (const t of tabs) expect(t.querySelector('[data-v]')?.text.trim().length).toBeGreaterThan(20);
    expect(panels[0].querySelector('img[data-gif]')).toBeTruthy();
    // the GIF step advances after its own length (player.ts reads data-secs; 20 s would replay 2.5 s of a 17.5 s file)
    const gifPlate = panels[0].querySelector('[data-plate]')!;
    expect(gifPlate.getAttribute('data-secs')).toBe(String(staging[gifPlate.getAttribute('data-file')!].gif!.secs));
    expect(gifPlate.getAttribute('data-secs')).toBe('17.5');
    for (const p of panels.slice(1)) expect(p.querySelector('video[data-vid]')).toBeTruthy();
    for (const p of panels) expect(p.querySelectorAll('[data-mc-pause]')).toHaveLength(1);
    // the tabs pattern is applied by script at ≥ 1024 only: the HTML is a plain, readable list
    expect(player.querySelector('[role=tablist]')).toBeNull();
    // its name (≥ 1024) is her chapter label
    const by = player.querySelector('[data-player-tabs]')?.getAttribute('data-labelledby') ?? '';
    expect(root.getElementById(by)?.tagName).toBe('H2');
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
    // the stage: one pause button, and the phone itself is its lightbox trigger
    expect(stage.querySelectorAll('[data-mc-pause]')).toHaveLength(1);
    expect(stage.querySelectorAll('button.plate__open[data-enlarge]')).toHaveLength(1);
  });
});

describe('the lightbox dialog', () => {
  test('a native dialog named by her caption, with a live region, Close and Previous / Next, and nothing else', () => {
    const { root } = load('cloudflare');
    const d = root.querySelector('dialog.detail[data-dialog="detail"]')!;
    expect(d.getAttribute('aria-labelledby')).toBe('dt-cap');
    expect(d.querySelector('#dt-cap')).toBeTruthy();
    expect(d.querySelector('[data-dt-live][role=status]')).toBeTruthy();
    for (const [act, name] of [['close', ui.media.close], ['prev', ui.media.prev], ['next', ui.media.next]]) {
      const b = d.querySelector(`button[data-dt-act="${act}"]`);
      expect(b, act).toBeTruthy();
      expect(b!.getAttribute('aria-label')).toBe(name);
    }
    // removed (§6.2): the side panel, file facts, figure number and count, the way-back link, the zoom readout
    expect(d.querySelectorAll('dl, h2, [data-dt-panel], [data-dt-zoom], [data-dt-back], [data-dt-count], [data-dt-facts], [data-dt-speed], input')).toHaveLength(0);
    expect(d.querySelectorAll('button')).toHaveLength(4); // close, prev, next and the one pause for a GIF or video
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
});

describe('strips', () => {
  test('no strip carries a hint or an Enlarge button: the media is its own trigger', () => {
    for (const page of PAGES) {
      const { root } = load(page);
      for (const s of root.querySelectorAll('[data-strip]')) {
        expect(s.querySelectorAll('[data-strip-enlarge], .strip__bar, .strip__hint')).toHaveLength(0);
        const buttons = s.querySelectorAll('button').filter((b) => !b.classList.contains('plate__open') && !b.hasAttribute('data-mc-pause'));
        expect(buttons.map((b) => b.outerHTML.slice(0, 80)), page).toEqual([]);
      }
    }
  });
  test('the PFF phone row scrolls inside a row strip (each phone keeps its own trigger)', () => {
    const { root } = load('pff');
    const strip = root.querySelector('[data-strip].strip--row')!;
    expect(strip).toBeTruthy();
    expect(strip.querySelectorAll('.gallery--phones [data-plate]')).toHaveLength(6);
    expect(strip.querySelectorAll('.gallery--phones button.plate__open[data-enlarge]')).toHaveLength(6);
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
  // below 768 every strip window is a named region (strip.ts), so its name must be its own (axe landmark-unique) and
  // must say it scrolls: never a bare heading, never a chapter's region name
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
  test('the Cloudflare configuration-flow diagram is an image strip whose media opens the lightbox', () => {
    const { root } = load('cloudflare');
    const plate = root.querySelector('[data-plate][data-file="WgCbjKzHjiwauZbYEdrJmoKdl7Q.jpg"]')!;
    const strip = plate.closest('[data-strip]')!;
    expect(strip.classList.contains('strip--image')).toBe(true);
    expect(plate.querySelector('button.plate__open[data-enlarge]')?.getAttribute('aria-label')).toMatch(/^Enlarge(: | image, )/);
  });
});

describe('frames (§6.3)', () => {
  test('desktop captures and legacy screens are plates; photographs are prints; phones keep their devices', () => {
    const frame = (page: Parameters<typeof load>[0], file: string) =>
      (load(page).root.querySelector(`[data-plate][data-file="${file}"]`)?.getAttribute('class') ?? '').split(/\s+/).find((c) => /^plate--(plate|print|bare|soft|phone|phone-baked|phone-video|bezel-dark)$/.test(c));
    expect(frame('cloudflare', 'xVY62d93p5rA2uqmmKmIQwjR8I.gif')).toBe('plate--plate');
    expect(frame('pff', 'pIpSTafpDbOaomutvkKp5sbo0.png')).toBe('plate--plate');
    expect(frame('csbs', '0NxDsXYd3Emz4a15bzaYYrGgqpc.jpg')).toBe('plate--plate');
    expect(frame('pff', 'rwBl3lDOsRL93A0emJbOPZscQ.png')).toBe('plate--phone');
    expect(frame('u-up', 'fvgOb7paqb8aI3RLh9ZvVpZoU8.gif')).toBe('plate--phone-baked');
    expect(frame('pff', 'cVgfb0s0hG7fYwQ76o8ctXWHqe8.png')).toBe('plate--soft');
  });
});

describe('the media system reads only defined CSS variables', () => {
  // every var(--x) the media components, scripts and the lightbox read must resolve: a token (tokens.css), a font
  // variable (the Astro Fonts API), or a property the media system itself declares (scoped or inline). A var() with a
  // fallback (`var(--plate-screen-off, …)`: a host's optional tint) is fine.
  const read = (p: string) => fs.readFileSync(p, 'utf8');
  const files = [
    ...['src/components/media', 'src/scripts/media'].flatMap((d) => fs.readdirSync(d).map((f) => path.join(d, f))),
    'src/styles/detail.css', 'src/components/chrome/DetailViewer.astro',
  ];
  const declared = new Set<string>(['--font-serif', '--font-sans']);
  for (const src of [read('src/styles/tokens.css'), read('src/styles/base.css'), ...files.map(read)]) {
    for (const m of src.matchAll(/(--[\w-]+)\s*:/g)) declared.add(m[1]);
    // custom properties set from script (style.setProperty('--x', …))
    for (const m of src.matchAll(/setProperty\(\s*['"](--[\w-]+)['"]/g)) declared.add(m[1]);
  }
  test.each(files)('%s', (f) => {
    const used = [...read(f).matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)].filter((m) => m[2] === ')').map((m) => m[1]);
    expect([...new Set(used.filter((v) => !declared.has(v)))]).toEqual([]);
  });
});
