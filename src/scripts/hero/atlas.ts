/**
 * hero/atlas.ts · v2 WP1 (SPEC-V2 §3.3). The glaze of all thirty faces on one 2048 × 1024 canvas (8 × 4 cells of
 * 256²), drawn once at runtime. Cell i holds tile i (row-major, crossword.ts); 30 of the 32 cells are used. Each cell:
 *   1. her flat colour;
 *   2. a ±7 % pooled-glaze radial (lighter where the glaze pools, a touch darker at the rim);
 *   3. ±3 % seeded grain, so it reads as fired material rather than plastic;
 *   4. 22 px of edge occlusion where the tile meets its neighbours: 7 % flush, 30 % in a void;
 *   5. her 4.5 px rust rim (inset 9 px, radius 26) on the white tiles;
 *   6. her letter in Inter (450, or 700 for the R; 88 px, or 40 px for the tiny E), centred on its cap height, white
 *      on dark tiles and rust on light ones; the ⊥ is the T turned by π.
 */
import { COLORS, GRID, LETTER_ON_LIGHT, isVoid, letterColor, type Tile } from '../../lib/crossword';

export const CELL = 256;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 4;

/** the atlas cell of tile `i`, as a uv offset (the canvas is uploaded with flipY: row 0 is the top of the texture) */
export function cellUv(i: number): [number, number] {
  return [(i % ATLAS_COLS) / ATLAS_COLS, (ATLAS_ROWS - 1 - Math.floor(i / ATLAS_COLS)) / ATLAS_ROWS];
}

/** Inter (the site's own --font-sans stack, with Astro's hashed family name), loaded or given up on after 600 ms */
async function letterFamily(): Promise<string> {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'Inter, sans-serif';
  let timer = 0;
  try {
    await Promise.race([
      Promise.all([document.fonts.load(`450 88px ${family}`), document.fonts.load(`700 88px ${family}`)]),
      new Promise((res) => { timer = window.setTimeout(res, 600); }),
    ]);
  } catch {
    /* draw with the fallback face */
  } finally {
    clearTimeout(timer);
  }
  return family;
}

/** a rounded-rectangle path (arcTo, so browsers without CanvasRenderingContext2D.roundRect draw it too) */
function roundedRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** draws tile `tile` into the cell whose top-left corner is (ox, oy); the caller has translated and clipped to it */
function drawCell(g: CanvasRenderingContext2D, tile: Tile, family: string, ox: number, oy: number): void {
  const S = CELL;
  g.fillStyle = COLORS[tile.c];
  g.fillRect(0, 0, S, S);
  // the glaze pools slightly thicker in the middle of a tile and thins toward its rim
  const pool = g.createRadialGradient(S * 0.46, S * 0.42, S * 0.05, S / 2, S / 2, S * 0.74);
  pool.addColorStop(0, 'rgba(255,255,255,0.07)');
  pool.addColorStop(0.7, 'rgba(255,255,255,0)');
  pool.addColorStop(1, 'rgba(60,20,0,0.07)');
  g.fillStyle = pool;
  g.fillRect(0, 0, S, S);
  // a fine, quiet grain (image data ignores the transform: absolute coordinates)
  const img = g.getImageData(ox, oy, S, S);
  const d = img.data;
  let seed = (tile.l ? tile.l.charCodeAt(0) : 7) * 9301 + S;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const n = (seed / 2147483647 - 0.5) * 7;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, ox, oy);
  // soft occlusion where the tile meets its neighbours (deeper in a void)
  const ao = isVoid(tile) ? 0.3 : 0.07;
  const E = 22;
  for (const [x0, y0, x1, y1] of [[0, 0, E, 0], [S, 0, S - E, 0], [0, 0, 0, E], [0, S, 0, S - E]]) {
    const lg = g.createLinearGradient(x0, y0, x1, y1);
    lg.addColorStop(0, `rgba(40,12,0,${ao})`);
    lg.addColorStop(1, 'rgba(40,12,0,0)');
    g.fillStyle = lg;
    g.fillRect(0, 0, S, S);
  }
  if (tile.o) {
    g.strokeStyle = LETTER_ON_LIGHT;
    g.lineWidth = 4.5;
    roundedRect(g, 9, 9, S - 18, S - 18, 26);
    g.stroke();
  }
  if (tile.l) {
    g.fillStyle = letterColor(tile);
    g.font = `${tile.bold ? 700 : 450} ${tile.tiny ? 40 : 88}px ${family}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const capH = g.measureText(tile.l).actualBoundingBoxAscent;
    g.save();
    g.translate(S / 2, S / 2);
    if (tile.flip) g.rotate(Math.PI);
    g.fillText(tile.l, 0, capH / 2);
    g.restore();
  }
}

/** the 2048 × 1024 atlas canvas, every tile in its cell */
export async function buildAtlas(): Promise<HTMLCanvasElement> {
  const family = await letterFamily();
  const cv = document.createElement('canvas');
  cv.width = CELL * ATLAS_COLS;
  cv.height = CELL * ATLAS_ROWS;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  GRID.flat().forEach((tile, i) => {
    const ox = (i % ATLAS_COLS) * CELL, oy = Math.floor(i / ATLAS_COLS) * CELL;
    g.save();
    g.translate(ox, oy);
    g.beginPath();
    g.rect(0, 0, CELL, CELL);
    g.clip();
    drawCell(g, tile, family, ox, oy);
    g.restore();
  });
  return cv;
}
