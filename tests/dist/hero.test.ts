/**
 * The home hero on the built site (v2 WP1, SPEC-V2 §3, §9 WP1 acceptance 2): its markup and accessible names, her flat
 * tiles (the no-JS / no-WebGL picture), and the payload budget of the WebGL monolith (§3.10).
 *
 *   · one section[data-hero] with one [data-hero-stage] (loading), on the home page only;
 *   · .flat[role=img] named with DATA, DESIGN and NERDS: 30 aria-hidden tiles in her colours, one T turned 180°;
 *   · button.hero__press[hidden] named with the three words and described by its hint, which is `hidden` (never loose
 *     text in the reading order); the canvas is aria-hidden;
 *   · the home page's CSS: the flat tiles keep their colours under forced colours, her name and the ornament take
 *     CanvasText there, and in print the stacked stage is 400 px and the copy stays together;
 *   · the boot chunk (with its static imports) ≤ 2 KB gzip; the lazy graph it imports (monolith, three.js and their
 *     static imports) ≤ 150 KB gzip and ≤ 125 KB brotli, and never referenced from another page;
 *   · RectAreaLight and its LTC tables are not in any chunk (three's renderer names the light type in passing; the
 *     class and the 105 KB of tables must never be bundled).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { beforeAll, describe, expect, test } from 'vitest';
import { HTMLElement } from 'node-html-parser';
import { COLORS, GRID, LABEL_WORDS } from '@/lib/crossword';
import { ui } from '@/data/ui';
import { DIST, distExists, load, PAGES } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const ASTRO = path.join(DIST, '_astro');
const read = (f: string) => fs.readFileSync(path.join(ASTRO, f), 'utf8');
const gz = (f: string) => zlib.gzipSync(fs.readFileSync(path.join(ASTRO, f)), { level: 9 }).length;
// (src/types/node-shim.d.ts declares only gzipSync; brotli is node's own, at its default quality 11)
const brotli = (zlib as unknown as { brotliCompressSync(b: Uint8Array): Uint8Array }).brotliCompressSync;
const br = (f: string) => brotli(fs.readFileSync(path.join(ASTRO, f))).length;

/** the chunks a chunk imports, statically (import … from / import "…" / export … from) and dynamically (import("…")) */
function importsOf(file: string): { stat: string[]; dyn: string[] } {
  const src = read(file);
  const stat = [...src.matchAll(/(?:\bimport|\bexport)\s*(?:[\w$*{}\s,]*?\s*from\s*)?[`'"]\.\/([^`'"]+\.js)[`'"]/g)].map((m) => m[1]);
  const dyn = [...src.matchAll(/\bimport\(\s*[`'"]\.\/([^`'"]+\.js)[`'"]\s*\)/g)].map((m) => m[1]);
  return { stat: [...new Set(stat)], dyn: [...new Set(dyn)] };
}
/** a chunk and every chunk it imports statically */
function staticClosure(entries: string[]): Set<string> {
  const seen = new Set<string>();
  const walk = (f: string) => { if (seen.has(f)) return; seen.add(f); importsOf(f).stat.forEach(walk); };
  entries.forEach(walk);
  return seen;
}
/** every chunk a page can ever load: its module scripts and modulepreloads, then all imports, static and dynamic */
function pageGraph(page: (typeof PAGES)[number]): Set<string> {
  const { root } = load(page);
  const entries = [...root.querySelectorAll('script[type=module][src], link[rel=modulepreload][href]')]
    .map((e) => (e.getAttribute('src') ?? e.getAttribute('href'))!)
    .filter((s) => s.startsWith('/_astro/'))
    .map((s) => s.slice('/_astro/'.length));
  const seen = new Set<string>();
  const walk = (f: string) => { if (seen.has(f)) return; seen.add(f); const { stat, dyn } = importsOf(f); [...stat, ...dyn].forEach(walk); };
  entries.forEach(walk);
  return seen;
}

describe('the hero markup (§3.5, §3.6)', () => {
  test('one section[data-hero] with one stage, on the home page only', () => {
    const { root } = load('index');
    const hero = root.querySelectorAll('[data-hero]');
    expect(hero).toHaveLength(1);
    expect(hero[0].tagName).toBe('SECTION');
    expect(hero[0].getAttribute('aria-labelledby')).toBe('hero-h');
    const stages = hero[0].querySelectorAll('[data-hero-stage]');
    expect(stages).toHaveLength(1);
    expect(stages[0].getAttribute('data-state')).toBe('loading');
    for (const p of PAGES.filter((p) => p !== 'index')) expect(load(p).root.querySelectorAll('[data-hero], [data-hero-stage]'), p).toHaveLength(0);
  });

  test('her flat tiles: role=img named with DATA, DESIGN and NERDS; 30 aria-hidden tiles in her colours, one T turned', () => {
    const { root } = load('index');
    const flat = root.querySelectorAll('[data-hero-stage] .flat[role=img]');
    expect(flat).toHaveLength(1);
    const name = flat[0].getAttribute('aria-label') ?? '';
    expect(name).toBe(ui.hero.flatLabel);
    for (const w of ['DATA', 'DESIGN', 'NERDS']) expect(name).toContain(w);
    const tiles = flat[0].childNodes.filter((n): n is HTMLElement => n instanceof HTMLElement);
    expect(tiles).toHaveLength(30);
    const cells = GRID.flat();
    tiles.forEach((t, i) => {
      expect(t.getAttribute('aria-hidden')).toBe('true');
      expect(t.getAttribute('style') ?? '').toContain(`background:${COLORS[cells[i].c]}`);
      expect(t.textContent.trim()).toBe(cells[i].l ?? '');
    });
    const turned = flat[0].querySelectorAll('[style*="rotate(180deg)"]');
    expect(turned).toHaveLength(1);
    expect(turned[0].textContent).toBe('T');
  });

  test('the press button: hidden until the scene runs, named with the three words, described by its hint', () => {
    const { root } = load('index');
    const b = root.querySelectorAll('[data-hero-stage] button.hero__press');
    expect(b).toHaveLength(1);
    expect(b[0].hasAttribute('hidden')).toBe(true);
    expect(b[0].getAttribute('type')).toBe('button');
    const label = b[0].getAttribute('aria-label') ?? '';
    expect(label).toBe(ui.hero.pressLabel);
    expect(label).toContain(LABEL_WORDS);
    const hint = root.querySelector(`#${b[0].getAttribute('aria-describedby')}`);
    expect(hint?.textContent).toBe(ui.hero.pressHint);
    // invisible and out of the reading order; aria-describedby still takes its text
    expect(hint?.hasAttribute('hidden')).toBe(true);
    expect(hint?.classList.contains('vh')).toBe(false);
  });

  test('forced colours and print: the flat tiles keep their colours, her name stays legible, the copy stays together', () => {
    const { root } = load('index');
    const css = [
      ...root.querySelectorAll('style').map((s) => s.textContent),
      ...root.querySelectorAll('link[rel=stylesheet]').map((l) => read(l.getAttribute('href')!.slice('/_astro/'.length))),
    ].join('\n');
    expect(css).toMatch(/\.flat\[[^\]]*\]\{[^}]*forced-color-adjust:\s*none/);
    expect(css).toMatch(/@media \(forced-colors:\s*active\)\{[^{]*h1[^{]*mark:not\(\.orn\)\{color:\s*canvastext\}/i);
    expect(css).toMatch(/@media print and \((?:max-width:\s*960px|width\s*<=\s*960px)\)\{\.hero__stage\[[^\]]*\]\{height:\s*400px\}/);
    expect(css).toMatch(/@media print\{[^{]*\.hero__copy\[[^\]]*\]\{break-inside:\s*avoid\}/);
  });

  test('the canvas is aria-hidden; her headline and sub-line stay the h1 and the paragraph beside it', () => {
    const { root } = load('index');
    const canvas = root.querySelectorAll('[data-hero-stage] canvas');
    expect(canvas).toHaveLength(1);
    expect(canvas[0].getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('[data-hero] h1#hero-h.display[data-v]')).toBeTruthy();
    expect(root.querySelector('[data-hero] p.hero__sub[data-v]')).toBeTruthy();
  });
});

describe('the hero payload (§3.10)', () => {
  const boot = () => {
    const scripts = [...load('index').root.querySelectorAll('script[type=module][src]')].map((s) => s.getAttribute('src')!.slice('/_astro/'.length));
    const hits = scripts.filter((f) => read(f).includes('[data-hero-stage]'));
    expect(hits, 'the boot entry').toHaveLength(1);
    return hits[0];
  };
  const lazy = () => {
    const b = boot();
    const eager = staticClosure([b]);
    const targets = [...eager].flatMap((f) => importsOf(f).dyn);
    expect(targets.some((f) => /^monolith\./.test(f)), 'boot lazy-imports the monolith').toBe(true);
    return [...staticClosure(targets)].filter((f) => !eager.has(f));
  };

  test('the boot chunk, with its static imports, is ≤ 2 KB gzip', () => {
    const total = [...staticClosure([boot()])].reduce((n, f) => n + gz(f), 0);
    expect(total).toBeLessThanOrEqual(2 * 1024);
  });

  test('the lazy hero graph (monolith + three.js + their imports) is ≤ 150 KB gzip and ≤ 125 KB brotli', () => {
    const files = lazy();
    expect(files.length).toBeGreaterThan(0);
    const g = files.reduce((n, f) => n + gz(f), 0), b = files.reduce((n, f) => n + br(f), 0);
    expect(g).toBeLessThanOrEqual(150 * 1024);
    expect(b).toBeLessThanOrEqual(125 * 1024);
    // the graph is really three.js: guards against measuring an empty stub
    expect(files.map(read).join('').includes('WebGLRenderer')).toBe(true);
  });

  test('no other page ever references the hero chunks', () => {
    const files = new Set(lazy());
    files.add(boot());
    for (const p of PAGES.filter((p) => p !== 'index')) {
      const graph = pageGraph(p);
      expect([...files].filter((f) => graph.has(f)), p).toEqual([]);
      expect(load(p).raw.includes('monolith'), p).toBe(false);
    }
  });

  test('RectAreaLight and its LTC tables are in no chunk', () => {
    for (const f of fs.readdirSync(ASTRO).filter((f) => f.endsWith('.js'))) {
      const src = read(f);
      expect(/isRectAreaLight\s*=\s*(?:!0|true)/.test(src), `${f}: the RectAreaLight class`).toBe(false);
      expect(/\bLTC_(?:FLOAT|HALF)_[12]\s*=(?!=)/.test(src), `${f}: the LTC tables`).toBe(false);
      expect(src.includes('RectAreaLightUniformsLib'), f).toBe(false);
    }
  });
});
