/**
 * gifuct.ts · WP4 (SPEC-V2 §6.3 "Stills"). The still-frame decoder for browsers without ImageDecoder (Safari):
 * gifuct-js (2.9 KB gz), loaded only when ImageDecoder is missing, and run in a Worker (gifuct.worker.ts) so that a
 * still deep in a large GIF (frame 330 of 2662 × 1716) never freezes the page; only where a Worker cannot start does it
 * run on the main thread, one frame per task (gif.ts).
 *
 * It parses the bytes of her GIF up to the frame (gif-scan.ts stops the download there), then composites frames 0…N
 * onto plain RGBA pixels at the GIF's logical size, honouring each frame's disposal (1 keep · 2 clear its rect ·
 * 3 restore the pixels as they were before the frame), exactly as a browser plays it: a frame's transparent pixels let
 * the frame beneath show (GIF alpha is all or nothing). Frames are painted from their colour indices (gifuct-js's own
 * RGBA patches would triple the work). Frames after N are never decompressed. Nothing is re-encoded:
 * the pixels only paint a canvas, and her file stays the file. No DOM: it runs in a Worker and in unit tests alike.
 */
import { decompressFrame, parseGIF, type ParsedFrameWithoutPatch, type ParsedGif } from 'gifuct-js';

type GifFrame = Extract<ParsedGif['frames'][number], { image: unknown }>;
type Rect = { left: number; top: number; width: number; height: number };

export interface Still { w: number; h: number; data: Uint8ClampedArray; frame: number }

/** Clear a frame's rect to transparent (disposal 2), clipped to the canvas. */
function clear(out: Uint8ClampedArray, W: number, H: number, d: Rect): void {
  const x0 = Math.max(0, d.left), x1 = Math.min(W, d.left + d.width);
  const y0 = Math.max(0, d.top), y1 = Math.min(H, d.top + d.height);
  if (x1 <= x0) return;
  for (let y = y0; y < y1; y++) out.fill(0, (y * W + x0) * 4, (y * W + x1) * 4);
}

/**
 * Paint a frame over the canvas from its colour indices (gifuct-js without its RGBA patch: a third of the work): its
 * opaque pixels replace, its transparent index lets the canvas show. Colours go in as whole 32-bit pixels, laid out
 * byte by byte through a view of the same kind as the canvas's, so the order holds on any byte order.
 */
function paint(out32: Uint32Array, W: number, H: number, fr: ParsedFrameWithoutPatch): void {
  const d = fr.dims;
  const ct = fr.colorTable ?? [];
  const lut = new Uint32Array(256);
  const lut8 = new Uint8Array(lut.buffer);
  for (let i = 0; i < ct.length && i < 256; i++) { lut8[i * 4] = ct[i][0]; lut8[i * 4 + 1] = ct[i][1]; lut8[i * 4 + 2] = ct[i][2]; lut8[i * 4 + 3] = 255; }
  for (let i = ct.length; i < 256; i++) lut8[i * 4 + 3] = 255; // an index past the table paints black, as gifuct does
  const ti = typeof fr.transparentIndex === 'number' ? fr.transparentIndex : -1;
  const px = fr.pixels;
  const x0 = Math.max(0, d.left), x1 = Math.min(W, d.left + d.width);
  const y0 = Math.max(0, d.top), y1 = Math.min(H, d.top + d.height);
  for (let y = y0; y < y1; y++) {
    let s = (y - d.top) * d.width + (x0 - d.left);
    let o = y * W + x0;
    for (let x = x0; x < x1; x++, s++, o++) {
      const c = px[s];
      if (c !== ti) out32[o] = lut[c];
    }
  }
}

const toBuffer = (b: ArrayBuffer | Uint8Array): ArrayBuffer =>
  b instanceof Uint8Array ? (b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) : b;

/**
 * Composite frame `index` of the GIF in `buf`, one frame per step (a driver may yield between steps); the generator
 * returns the still, or null if the bytes do not parse.
 */
export function* compositeSteps(buf: ArrayBuffer | Uint8Array, index: number): Generator<void, Still | null> {
  let gif: ParsedGif;
  try { gif = parseGIF(toBuffer(buf)); } catch { return null; }
  const W = gif.lsd.width;
  const H = gif.lsd.height;
  const frames = gif.frames.filter((f): f is GifFrame => 'image' in f && !!(f as GifFrame).image);
  if (!W || !H || !frames.length) return null;
  const n = Math.max(0, Math.min(index, frames.length - 1));
  const out = new Uint8ClampedArray(W * H * 4);
  const out32 = new Uint32Array(out.buffer);
  let prev: { disposal: number; dims: Rect } | null = null;
  let saved: Uint8ClampedArray | null = null;
  for (let i = 0; i <= n; i++) {
    let fr: ParsedFrameWithoutPatch | undefined;
    try { fr = decompressFrame(frames[i], gif.gct, false); } catch { fr = undefined; }
    if (fr) {
      // the previous frame leaves the canvas as its disposal says
      if (prev?.disposal === 2) clear(out, W, H, prev.dims);
      else if (prev?.disposal === 3 && saved) out.set(saved);
      saved = fr.disposalType === 3 ? out.slice() : null;
      if (fr.dims.width && fr.dims.height) paint(out32, W, H, fr);
      prev = { disposal: fr.disposalType, dims: fr.dims };
    }
    if (i < n) yield;
  }
  return { w: W, h: H, data: out, frame: n };
}

/** The whole composite at once (a Worker's job, a unit test). */
export function compositeFrame(buf: ArrayBuffer | Uint8Array, index: number): Still | null {
  const it = compositeSteps(buf, index);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}
