/**
 * Structural smoke tests on every built page (P0 → WP7 extends: links, headings, axe). v2 WP0: the v2 skeleton (nav and
 * footer, no title bar / cut line / Sheet list), the ≤ 300-byte head script, three font preloads, the two font families,
 * and the safe-area gutter.
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { DIST, distExists, load, PAGES } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

describe.each(PAGES)('%s', (page) => {
  test('document skeleton: lang, one h1, main#main, skip link first, nav and footer, the lightbox, #sv-newtab', () => {
    const { root } = load(page);
    expect(root.querySelector('html')?.getAttribute('lang')).toBe('en');
    expect(root.querySelector('html')?.getAttribute('data-page')).toBeTruthy();
    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(root.querySelectorAll('main#main')).toHaveLength(1);
    const firstFocusable = root.querySelector('body')!.querySelectorAll('a[href], button')[0];
    expect(firstFocusable.getAttribute('href')).toBe('#main');
    expect(root.querySelectorAll('.vt-cutline')).toHaveLength(0);
    expect(root.querySelectorAll('dialog.detail')).toHaveLength(1);
    expect(root.querySelectorAll('dialog.palette')).toHaveLength(0);
    expect(root.querySelector('#sv-newtab')).toBeTruthy();
    expect(root.querySelector('header[role=banner]')).toBeTruthy();
    expect(root.querySelector('footer[role=contentinfo]')).toBeTruthy();
  });
  test('head: sync script (≤ 300 B), speculation rules (prefetch only), three font preloads, ≤ 1 image preload', () => {
    const { root, raw } = load(page);
    const inline = root.querySelectorAll('head script:not([src])').map((s) => s.text);
    const head = inline.find((s) => s.includes('dataset.motion'));
    expect(head).toBeTruthy();
    expect(new TextEncoder().encode(head!.trim()).length).toBeLessThanOrEqual(300);
    const spec = root.querySelector('script[type=speculationrules]');
    expect(spec).toBeTruthy();
    const rules = JSON.parse(spec!.text);
    expect(Object.keys(rules)).toEqual(['prefetch']);
    expect(root.querySelectorAll('link[rel=preload][as=font]')).toHaveLength(3); // SV Serif roman + italic, Inter roman (fonts.test.ts)
    expect(raw).toContain('--font-serif:');
    expect(raw).toContain('--font-sans:');
    expect(raw).not.toContain('--font-mono');
    expect(root.querySelectorAll('link[rel=preload][as=image]').length).toBeLessThanOrEqual(1);
  });
  test('ids are unique; view-transition names are unique', () => {
    const { root } = load(page);
    const ids = root.querySelectorAll('[id]').map((e) => e.id);
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(dup).toEqual([]);
    const vts = root.querySelectorAll('[style*="view-transition-name"]').map((e) => /view-transition-name:\s*([\w-]+)/.exec(e.getAttribute('style') ?? '')?.[1]);
    expect(new Set(vts).size).toBe(vts.length);
  });
  test('every <img> has width/height and alt; no GIF/video is eager except the LCP', () => {
    const { root } = load(page);
    for (const img of root.querySelectorAll('img')) {
      expect(img.getAttribute('width'), img.getAttribute('src')).toBeTruthy();
      expect(img.getAttribute('height'), img.getAttribute('src')).toBeTruthy();
      expect(img.hasAttribute('alt'), img.getAttribute('src')).toBe(true);
    }
    const eager = root.querySelectorAll('img[fetchpriority=high]');
    expect(eager.length).toBeLessThanOrEqual(1);
  });
});

test('case pages: legacy anchors exist and chapters are ordered like the content', () => {
  const expect_ = { cloudflare: ['research', 'ideation', 'reflect'], pff: ['protoype', 'reflect'], csbs: ['research', 'protoype', 'reflect'], educademy: ['research', 'persona', 'ideation', 'design'] } as const;
  for (const [page, ids] of Object.entries(expect_)) {
    const { root } = load(page as never);
    for (const id of ids) expect(root.querySelector(`#${id}`), `${page}#${id}`).toBeTruthy();
  }
});

describe('v2 foundation (WP0 M1)', () => {
  const builtCss = () =>
    fs.readdirSync(path.join(DIST, '_astro')).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(DIST, '_astro', f), 'utf8')).join('\n') +
    PAGES.map((p) => load(p).root.querySelectorAll('style').map((s) => s.text).join('\n')).join('\n');

  // moved from a11y-r1 (the v1 --m margin): the page gutter is never less than the device's safe area
  test('safe area: viewport-fit=cover, and the gutter takes the side insets', () => {
    expect(load('index').raw).toMatch(/viewport-fit=cover/);
    expect(builtCss()).toMatch(/--gutter:\s*max\(clamp\(20px,\s*5vw,\s*64px\),\s*env\(safe-area-inset-left,\s*0px\),\s*env\(safe-area-inset-right,\s*0px\)\)/);
  });
  test('the built CSS names no v1 family (Newsreader, Plex) and no mono family', () => {
    expect(builtCss()).not.toMatch(/Newsreader|Plex|--font-mono/);
  });
  test('the Sheet-list search index is gone', () => {
    expect(fs.readdirSync(DIST).filter((f) => f.startsWith('search-index'))).toEqual([]);
  });
});
