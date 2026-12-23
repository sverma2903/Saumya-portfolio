/**
 * Her crossword (src/lib/crossword.ts · v2 WP1, SPEC-V2 §3.3, §9 WP1 acceptance 1): the grid of her original home
 * hero, the reading order of its words, its quirks, and the re-deal of its plain coloured tiles.
 */
import { describe, expect, test } from 'vitest';
import {
  COLORS, COLS, DEAL, FIRST_DEAL, GRID, LABEL_WORDS, ROWS, WORDS, dealColors, indexOf, isVoid, letterColor, mulberry32,
  readingOrder, redeal, sameColourColumnNeighbours, sameColourNeighbours, sameColourRowNeighbours, type Deal,
} from '@/lib/crossword';
import { ui } from '@/data/ui';

const at = ([r, c]: readonly [number, number]) => GRID[r][c];
const spell = (cells: readonly (readonly [number, number])[]) => cells.map((rc) => at(rc).l ?? '·').join('');

describe('her grid', () => {
  test('30 tiles: 6 rows of 5', () => {
    expect(GRID).toHaveLength(ROWS);
    for (const row of GRID) expect(row).toHaveLength(COLS);
    expect(GRID.flat()).toHaveLength(30);
  });

  test('her letters read DATAEISIGNERDS in row-major order', () => {
    expect(GRID.flat().map((t) => t.l ?? '').join('')).toBe('DATAEISIGNERDS');
    expect(GRID.map((row) => row.map((t) => t.l ?? '·').join('')).join('/')).toBe('DATA·/E··I·/S····/I····/G····/NERDS');
  });

  test('WORDS spells DATA, DESIGN, NERDS and the stray I (each letter tile once)', () => {
    expect(spell(WORDS[0])).toBe('DATA');
    expect(at([0, 0]).l + spell(WORDS[1])).toBe('DESIGN');
    expect(at([5, 0]).l + spell(WORDS[2])).toBe('NERDS');
    expect(spell(WORDS[3])).toBe('I');
    const cells = readingOrder();
    expect(cells).toHaveLength(14);
    expect(new Set(cells.map(([r, c]) => indexOf(r, c))).size).toBe(14);
    const letters = GRID.flatMap((row, r) => row.flatMap((t, c) => (t.l ? [indexOf(r, c)] : [])));
    expect(cells.map(([r, c]) => indexOf(r, c)).sort((a, b) => a - b)).toEqual(letters);
  });

  test('her quirks: exactly 4 voids, 1 small cube, 1 shifted tile, 1 ⊥; the tiny E and the bold R', () => {
    const flat = GRID.flat();
    expect(flat.filter(isVoid)).toHaveLength(4);
    expect(flat.filter((t) => t.small)).toHaveLength(1);
    expect(flat.filter((t) => t.shift)).toHaveLength(1);
    expect(flat.filter((t) => t.flip).map((t) => t.l)).toEqual(['T']);
    expect(flat.filter((t) => t.tiny).map((t) => t.l)).toEqual(['E']);
    expect(flat.filter((t) => t.bold).map((t) => t.l)).toEqual(['R']);
    expect(at([0, 4])).toMatchObject({ c: 'peach', small: 1 });
    expect(at([2, 4])).toMatchObject({ c: 'burnt', shift: 1 });
    // every void and every letter on white carries her rust rim
    for (const t of flat) if (t.c === 'white') expect(t.o).toBe(1);
  });

  test('every tile is one of her colours; letters are rust on light tiles and white on dark ones', () => {
    for (const t of GRID.flat()) expect(Object.keys(COLORS)).toContain(t.c);
    expect(letterColor(at([0, 0]))).toBe(COLORS.rust);
    expect(letterColor(at([0, 1]))).toBe('#FFFFFF');
  });

  test('the label words are the ones her tiles spell, and both accessible names say them', () => {
    expect(LABEL_WORDS).toBe('DATA, DESIGN and NERDS');
    expect(ui.hero.pressLabel).toContain(LABEL_WORDS);
    expect(ui.hero.flatLabel).toContain(LABEL_WORDS);
  });
});

describe('the re-deal', () => {
  test('DEAL holds the 10 plain coloured cells (no letter, no void, not the small cube or the shifted tile)', () => {
    expect(DEAL).toHaveLength(10);
    const plain = GRID.flatMap((row, r) => row.flatMap((t, c) => (!t.l && t.c !== 'white' && !t.small && !t.shift ? [indexOf(r, c)] : [])));
    expect(DEAL.map(([r, c]) => indexOf(r, c))).toEqual(plain);
    // no colour fills more than two of them, so a colour derangement always exists
    const counts = new Map<string, number>();
    for (const c of dealColors(FIRST_DEAL)) counts.set(c, (counts.get(c) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });

  test('mulberry32 is deterministic per seed', () => {
    const a = mulberry32(7), b = mulberry32(7), c = mulberry32(8);
    const sa = [a(), a(), a()], sb = [b(), b(), b()];
    expect(sa).toEqual(sb);
    expect(c()).not.toBe(sa[0]);
    for (const v of sa) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });

  const run = (n: number) => {
    const out: number[][] = [];
    let cur: Deal = FIRST_DEAL;
    for (let press = 1; press <= n; press++) { cur = redeal(cur, press); out.push([...cur]); }
    return out;
  };

  test('presses 1–50 in sequence are deterministic, and after every press no DEAL cube keeps its colour', () => {
    const a = run(50), b = run(50);
    expect(a).toEqual(b);
    let prev: Deal = FIRST_DEAL;
    for (const deal of a) {
      expect([...deal].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      const before = dealColors(prev), after = dealColors(deal);
      after.forEach((col, i) => expect(col, `slot ${i}`).not.toBe(before[i]));
      prev = deal;
    }
    // every press is a new arrangement
    expect(new Set(a.map((d) => d.join())).size).toBeGreaterThan(40);
  });

  test('redeal is pure: it never mutates its input', () => {
    const cur = [...FIRST_DEAL];
    redeal(cur, 3);
    expect(cur).toEqual([...FIRST_DEAL]);
  });

  test('of its candidates it keeps the one with the fewest same-coloured neighbours, across and down', () => {
    // the winner is never worse than a plain derangement drawn from the same seed
    let cur: Deal = FIRST_DEAL;
    for (let press = 1; press <= 20; press++) {
      const next = redeal(cur, press);
      const rand = mulberry32(press);
      const p = cur.slice();
      for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
      const deranged = dealColors(p).every((c, i) => c !== dealColors(cur)[i]);
      if (deranged) expect(sameColourNeighbours(next)).toBeLessThanOrEqual(sameColourNeighbours(p));
      cur = next;
    }
  });

  test('a deal never stacks like cubes into a bar: over 50 presses no column holds three of a colour in a row, and no deal has more like pairs down than her own', () => {
    expect(sameColourNeighbours(FIRST_DEAL)).toBe(sameColourRowNeighbours(FIRST_DEAL) + sameColourColumnNeighbours(FIRST_DEAL));
    const hers = sameColourColumnNeighbours(FIRST_DEAL);
    let across = 0;
    for (const deal of run(50)) {
      expect(sameColourColumnNeighbours(deal)).toBeLessThanOrEqual(hers);
      across += sameColourRowNeighbours(deal);
      const colours = GRID.map((row) => row.map((t) => t.c as string));
      deal.forEach((cell, i) => { colours[DEAL[i][0]][DEAL[i][1]] = GRID[DEAL[cell][0]][DEAL[cell][1]].c; });
      for (let r = 2; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const three = colours[r][c] === colours[r - 1][c] && colours[r][c] === colours[r - 2][c];
        expect(three, `column ${c}, rows ${r - 2}–${r}: ${deal.join()}`).toBe(false);
      }
    }
    // and across stays all but clean
    expect(across).toBeLessThanOrEqual(2);
  });
});
