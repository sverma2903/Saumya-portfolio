/**
 * Integration · cross-package contracts on the built pages.
 *
 * The packages are built apart, so the seams between them are what break first: a script looks up ONE element with
 * document.querySelector('<hook>') — if another package puts the same hook on an earlier element, the lookup silently
 * lands on it. Every singleton hook a script uses must match at most one element on every page.
 * (v2 WP0 M2: the cover-hook and WebGL-probe tests went with the v1 cover sheet; the lightbox checks moved to the
 * media tests, tests/dist/wp4b-media.test.ts → WP4's media.test.ts. WP6 sets the known hooks to the hero stage and
 * the lightbox, SPEC-V2 §9 WP6.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { distExists, load, PAGES } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

/** every selector a script hands to document.querySelector (a singleton lookup), read from the source */
function singletonHooks(): string[] {
  const out = new Set<string>();
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|astro)$/.test(name)) {
        const src = fs.readFileSync(p, 'utf8');
        for (const m of src.matchAll(/document\.querySelector(?:<[^>]*>)?\(\s*(['"`])([^'"`]+)\1\s*\)/g)) out.add(m[2]);
      }
    }
  };
  walk(path.resolve('src'));
  return [...out].sort();
}
describe('singleton hooks', () => {
  const hooks = singletonHooks();
  test('scripts look up at least the known hooks (the scan works)', () => {
    for (const h of ['dialog.detail']) expect(hooks).toContain(h);
  });
  test.each(PAGES)('%s: every document.querySelector hook matches at most one element', (page) => {
    const { root } = load(page);
    const over = hooks.map((h) => [h, root.querySelectorAll(h).length] as const).filter(([, n]) => n > 1);
    expect(over).toEqual([]);
  });
});
