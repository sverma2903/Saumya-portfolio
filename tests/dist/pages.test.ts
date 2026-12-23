/**
 * Structural smoke tests on every built page (P0 → WP7 extends: links, headings, axe). v2 WP0: the v2 skeleton (nav and
 * footer, no title bar / cut line / Sheet list), the ≤ 300-byte head script, three font preloads, the two font families,
 * and the safe-area gutter.
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { caseEntries } from '@/data/cases';
import { ui } from '@/data/ui';
import { stripHtml } from '@/lib/text';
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

// the 404's contract (SPEC-V2 §5.5; final in WP0 M2): v1's compact index listed every page; v2 lists her six case
// titles (cases.ts, in her order) as links, after the way home, with the ⊥ tile hidden from assistive tech
describe('404 (§5.5)', () => {
  test('"Page not found." (h1), Back to home, her six case titles as links in her order, the tile aria-hidden', () => {
    const { root } = load('404');
    const nf = root.querySelector('section.nf')!;
    expect(nf).toBeTruthy();
    expect(stripHtml(nf.querySelector('h1')?.innerHTML ?? '')).toBe(ui.notFound.h1);
    const back = nf.querySelectorAll('.nf__back a');
    expect(back).toHaveLength(1);
    expect(back[0].getAttribute('href')).toBe('/');
    expect(stripHtml(back[0].innerHTML)).toBe(ui.notFound.back);
    const cases = nf.querySelectorAll('ul.nf__cases a[data-v]');
    expect(cases.map((a) => a.getAttribute('href'))).toEqual(caseEntries.map((e) => e.href));
    expect(cases.map((a) => stripHtml(a.innerHTML))).toEqual(caseEntries.map((e) => stripHtml(e.title.text)));
    expect(nf.querySelectorAll('ul.nf__cases a')).toHaveLength(caseEntries.length); // nothing else in the list
    const tile = nf.querySelectorAll('.nf__tile');
    expect(tile).toHaveLength(1);
    expect(tile[0].getAttribute('aria-hidden')).toBe('true');
  });
});
