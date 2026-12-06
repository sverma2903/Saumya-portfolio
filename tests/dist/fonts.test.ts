/**
 * Fonts on the built site (SPEC-V2 §2.1 · v2 WP0).
 *  · the four self-hosted files (tools/build-fonts.mjs: SV Serif roman + italic, an instanced and renamed display cut
 *    of Source Serif 4; Inter roman + italic) are subsets of the fontsource files: every character a built page can show
 *    (page text and attributes, script strings) that the full font has, its file has too, so a subset never hands a
 *    character of hers to a fallback face. New copy with a new character fails here: run `npm run fonts`, then rebuild;
 *  · every page preloads exactly three files, SV Serif roman and italic (the home headline sets her *product designer*)
 *    and Inter roman, and the files it preloads are the ones its @font-face rules use; Inter italic loads lazily.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fontace } from 'fontace';
import { beforeAll, describe, expect, test } from 'vitest';
import { DIST, distExists, load, PAGES } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const ROOT = path.resolve('.');
const FONTS: Record<string, string> = {
  'sv-serif-roman.woff2': '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2',
  'sv-serif-italic.woff2': '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-italic.woff2',
  'inter-roman.woff2': '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  'inter-italic.woff2': '@fontsource-variable/inter/files/inter-latin-wght-italic.woff2',
};

/** the code points a font file maps */
function coverage(file: string): (cp: number) => boolean {
  const ranges = fontace(fs.readFileSync(file) as never).unicodeRangeArray.map((r) => {
    const [a, b] = r.replace(/^U\+/i, '').split('-');
    return [parseInt(a, 16), parseInt(b ?? a, 16)] as const;
  });
  return (cp) => ranges.some(([a, b]) => cp >= a && cp <= b);
}

/** every character the built site can put on screen: page text and attributes, JSON and script strings */
function siteChars(): Set<number> {
  const set = new Set<number>();
  const add = (s: string) => { for (const ch of s) set.add(ch.codePointAt(0)!); };
  for (const page of PAGES) {
    const { root, raw } = load(page);
    add(root.text);
    for (const m of raw.matchAll(/\s(?:alt|title|aria-label|placeholder|value|content|data-[\w-]+)="([^"]*)"/g)) add(m[1]);
  }
  const walk = (dir: string): string[] => fs.readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return fs.statSync(p).isDirectory() ? walk(p) : [p];
  });
  for (const f of walk(DIST).filter((f) => /\.(json|js)$/.test(f))) add(fs.readFileSync(f, 'utf8'));
  return set;
}

describe('font subsets (tools/build-fonts.mjs)', () => {
  const chars = siteChars();
  test.each(Object.entries(FONTS))('%s has every character of the site that its source font has', (name, src) => {
    const full = coverage(path.join(ROOT, 'node_modules', src));
    const sub = coverage(path.join(ROOT, 'src', 'assets', 'fonts', name));
    const missing = [...chars].filter((cp) => full(cp) && !sub(cp)).map((cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')} ${String.fromCodePoint(cp)}`);
    expect(missing, 'new characters in the copy: run `npm run fonts`, then rebuild').toEqual([]);
    // and it is a real subset (the build serves it, not the full file)
    expect(fs.statSync(path.join(ROOT, 'src', 'assets', 'fonts', name)).size).toBeLessThan(fs.statSync(path.join(ROOT, 'node_modules', src)).size);
  });
});

/** @font-face src url → "<family> <style>" (the family without Astro's hash), from the page's inline font CSS */
function faces(css: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of css.matchAll(/@font-face\{([^}]*)\}/g)) {
    const url = /src:url\("?([^")]+)"?\)/.exec(m[1])?.[1];
    const family = /font-family:"?([^";]+?)"?;/.exec(m[1])?.[1]?.replace(/-[0-9a-f]{16}$/, '');
    const style = /font-style:(\w+)/.exec(m[1])?.[1];
    if (url && family && style) out.set(url, `${family} ${style}`);
  }
  return out;
}

describe.each(PAGES)('%s', (page) => {
  test('preloads exactly SV Serif roman + italic and Inter roman, the files its @font-face rules use', () => {
    const { root } = load(page);
    const preloads = root.querySelectorAll('link[rel="preload"][as="font"]').map((l) => l.getAttribute('href')!);
    expect(preloads).toHaveLength(3);
    const css = root.querySelectorAll('style').map((s) => s.text).join('');
    const byUrl = faces(css);
    expect(preloads.map((h) => byUrl.get(h)).sort()).toEqual(['Inter normal', 'SV Serif italic', 'SV Serif normal']);
    // Inter italic is declared (lazy), never preloaded
    expect([...byUrl.values()]).toContain('Inter italic');
    for (const href of preloads) expect(fs.existsSync(path.join(DIST, href)), href).toBe(true);
    for (const l of root.querySelectorAll('link[rel="preload"][as="font"]')) expect(l.hasAttribute('crossorigin')).toBe(true);
  });
});
