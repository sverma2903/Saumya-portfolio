/**
 * crossword.ts · v2 WP1 (SPEC-V2 §3.3). Her crossword, in one place: the 5 × 6 grid of her original home hero (DATA
 * across, DESIGN down, NERDS across, a stray I, the upside-down ⊥), its palette, the reading order of its words and
 * the re-deal of its plain coloured tiles. The WebGL monolith (scripts/hero/*) and the flat tiles
 * (components/hero/FlatTiles.astro) both draw from this file, so they always agree.
 *
 * Pure data and pure functions: no DOM, no three.js (the unit tests import it directly).
 */

/** her tile colours, sampled from her Framer hero (`white` tiles carry a rust rim when `o` is set) */
export const COLORS = {
  rust: '#A63D00', ox: '#7A1F06', orange: '#D86523', peach: '#FFD2B8', burnt: '#B34117', red: '#C73F1A',
  tan: '#B86434', bright: '#FF8A45', clay: '#C87456', vivid: '#D45004', white: '#FFFFFF',
} as const;
export type ColorKey = keyof typeof COLORS;

/**
 * One tile. `l` its letter; `o` a white tile with a rust rim; `flip` the ⊥ (her T, upside-down); `small` the little
 * peach cube; `shift` the tile that sits a third of a tile out of line; `tiny` the small E; `bold` the heavy R.
 */
export type Tile = { c: ColorKey; l?: string; o?: 1; flip?: 1; small?: 1; shift?: 1; tiny?: 1; bold?: 1 };

export const ROWS = 6;
export const COLS = 5;

/** rows top to bottom, columns left to right */
export const GRID: Tile[][] = [
  [{ c: 'white', l: 'D', o: 1 }, { c: 'ox', l: 'A' }, { c: 'white', l: 'T', flip: 1, o: 1 }, { c: 'orange', l: 'A' }, { c: 'peach', small: 1 }],
  [{ c: 'white', l: 'E', o: 1 }, { c: 'rust' }, { c: 'ox' }, { c: 'white', l: 'I', o: 1 }, { c: 'orange' }],
  [{ c: 'ox', l: 'S' }, { c: 'white', o: 1 }, { c: 'ox' }, { c: 'white', o: 1 }, { c: 'burnt', shift: 1 }],
  [{ c: 'rust', l: 'I' }, { c: 'orange' }, { c: 'burnt' }, { c: 'red' }, { c: 'peach' }],
  [{ c: 'tan', l: 'G' }, { c: 'bright' }, { c: 'white', o: 1 }, { c: 'rust' }, { c: 'white', o: 1 }],
  [{ c: 'white', l: 'N', o: 1 }, { c: 'tan', l: 'E', tiny: 1 }, { c: 'clay', l: 'R', bold: 1 }, { c: 'ox', l: 'D' }, { c: 'vivid', l: 'S' }],
];

/** reading order of the 14 letter tiles: DATA, (D)ESIGN, (N)ERDS, the stray I */
export const WORDS: [number, number][][] = [
  [[0, 0], [0, 1], [0, 2], [0, 3]],
  [[1, 0], [2, 0], [3, 0], [4, 0], [5, 0]],
  [[5, 1], [5, 2], [5, 3], [5, 4]],
  [[1, 3]],
];

/** the 10 plain coloured blanks that re-deal on press (voids, the offset tile and the small cube keep theirs) */
export const DEAL = [[1, 1], [1, 2], [1, 4], [2, 2], [3, 1], [3, 2], [3, 3], [3, 4], [4, 1], [4, 3]] as const;

export const LABEL_WORDS = 'DATA, DESIGN and NERDS';

/** the colour a letter takes on a light tile (white, peach); dark tiles carry white letters */
export const LETTER_ON_LIGHT = COLORS.rust;
export const LETTER_ON_DARK = '#FFFFFF';

/** row-major index of a cell (0–29): the instance id in the monolith and the cell of its face in the atlas */
export const indexOf = (r: number, c: number): number => r * COLS + c;
export const isLight = (t: Tile): boolean => t.c === 'white' || t.c === 'peach';
/** her four blank white tiles: in the monolith they are set back into the slab as niches */
export const isVoid = (t: Tile): boolean => t.c === 'white' && !t.l;
export const letterColor = (t: Tile): string => (isLight(t) ? LETTER_ON_LIGHT : LETTER_ON_DARK);

/** the 14 letter cells in reading order (each cell once) */
export function readingOrder(): [number, number][] {
  const seen = new Set<number>();
  const out: [number, number][] = [];
  for (const word of WORDS) for (const [r, c] of word) {
    if (seen.has(indexOf(r, c))) continue;
    seen.add(indexOf(r, c));
    out.push([r, c]);
  }
  return out;
}

/* ---------- the re-deal ---------- */

/**
 * A deal: for each DEAL slot i, the DEAL cell (0–9) whose face that slot shows now. The first deal is her own
 * arrangement, [0, 1, …, 9].
 */
export type Deal = readonly number[];
export const FIRST_DEAL: Deal = DEAL.map((_, i) => i);

const dealColor = (cell: number): ColorKey => GRID[DEAL[cell][0]][DEAL[cell][1]].c;

/** the colour every DEAL slot shows under `deal` */
export const dealColors = (deal: Deal): ColorKey[] => deal.map(dealColor);

/** a small, fast, seedable PRNG (mulberry32): the same seed always gives the same sequence */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** the whole grid's colours, with `deal` applied */
function gridColours(deal: Deal): ColorKey[][] {
  const colours = GRID.map((row) => row.map((t) => t.c as ColorKey));
  deal.forEach((cell, i) => { colours[DEAL[i][0]][DEAL[i][1]] = dealColor(cell); });
  return colours;
}

/** how many horizontally adjacent tile pairs in the whole grid share a colour, with `deal` applied */
export function sameColourRowNeighbours(deal: Deal): number {
  let n = 0;
  for (const row of gridColours(deal)) for (let c = 1; c < row.length; c++) if (row[c] === row[c - 1]) n++;
  return n;
}

/** how many vertically adjacent tile pairs in the whole grid share a colour, with `deal` applied */
export function sameColourColumnNeighbours(deal: Deal): number {
  const colours = gridColours(deal);
  let n = 0;
  for (let r = 1; r < colours.length; r++) for (let c = 0; c < COLS; c++) if (colours[r][c] === colours[r - 1][c]) n++;
  return n;
}

/**
 * how many adjacent tile pairs in the whole grid share a colour, with `deal` applied: across and down (deviation from
 * §3.4, which counts across only: scored across only, a deal can stack three like cubes in a column, which reads as a
 * bar rather than a fresh deal)
 */
export const sameColourNeighbours = (deal: Deal): number => sameColourRowNeighbours(deal) + sameColourColumnNeighbours(deal);

const isDerangement = (next: Deal, current: Deal): boolean => next.every((cell, i) => dealColor(cell) !== dealColor(current[i]));

/**
 * The arrangement after press number `pressCount` (1, 2, …): a colour derangement of `current`, so no cube keeps its
 * colour. Fisher–Yates shuffles of the 10 cells are drawn from mulberry32(pressCount); the first 20 that are colour
 * derangements are kept (at most 500 draws), and the one with the fewest same-coloured neighbours, across and down,
 * wins (ties go to the earliest). Pure and deterministic: the same (current, pressCount) always gives the same deal.
 */
export function redeal(current: Deal, pressCount: number): number[] {
  const rand = mulberry32(pressCount);
  const found: number[][] = [];
  for (let draw = 0; draw < 500 && found.length < 20; draw++) {
    const p = current.slice();
    for (let i = p.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    if (isDerangement(p, current)) found.push(p);
  }
  // never reached with her palette (no colour appears more than twice among the 10), but always correct: sorting the
  // slots by colour and handing each the cell two places on gives a derangement whenever no colour fills half the slots
  if (!found.length) {
    const order = current.map((_, i) => i).sort((a, b) => dealColor(current[a]).localeCompare(dealColor(current[b])));
    const p = current.slice();
    order.forEach((slot, k) => { p[slot] = current[order[(k + 2) % order.length]]; });
    found.push(p);
  }
  let best = found[0];
  let bestScore = sameColourNeighbours(best);
  for (const p of found.slice(1)) {
    const s = sameColourNeighbours(p);
    if (s < bestScore) { best = p; bestScore = s; }
  }
  return best;
}
