/**
 * gifuct.ts · WP4 (SPEC-V2 §6.3 "Stills"). The still-frame decoder for browsers without ImageDecoder (Safari):
 * gifuct-js (2.9 KB gz), imported lazily by gif.ts only when ImageDecoder is missing.
 *
 * It parses her GIF from the bytes bytes.ts already holds (or downloads once), then composites frames 0…N onto a
 * canvas at the GIF's logical size, honouring each frame's disposal (1 keep · 2 clear its rect · 3 restore the canvas
 * as it was before the frame), exactly as a browser plays it. Frames after N are never decompressed. Nothing is
 * re-encoded: the canvas only shows the frame, and her file stays the file.
 */
import { decompressFrame, parseGIF, type ParsedGif } from 'gifuct-js';

type GifFrame = Extract<ParsedGif['frames'][number], { image: unknown }>;

/** Frame `index` of the GIF in `buf`, composited at its logical size; null if the bytes do not parse. */
export function compositeFrame(buf: ArrayBuffer, index: number): HTMLCanvasElement | null {
  let gif: ParsedGif;
  try { gif = parseGIF(buf); } catch { return null; }
  const W = gif.lsd.width;
  const H = gif.lsd.height;
  const frames = gif.frames.filter((f): f is GifFrame => 'image' in f && !!(f as GifFrame).image);
  if (!W || !H || !frames.length) return null;
  const n = Math.max(0, Math.min(index, frames.length - 1));
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  const tmp = document.createElement('canvas');
  const tctx = tmp.getContext('2d');
  if (!ctx || !tctx) return null;
  let prev: { disposal: number; dims: { left: number; top: number; width: number; height: number } } | null = null;
  let saved: ImageData | null = null;
  for (let i = 0; i <= n; i++) {
    const fr = decompressFrame(frames[i], gif.gct, true);
    if (!fr) continue;
    // the previous frame leaves the canvas as its disposal says
    if (prev?.disposal === 2) ctx.clearRect(prev.dims.left, prev.dims.top, prev.dims.width, prev.dims.height);
    else if (prev?.disposal === 3 && saved) ctx.putImageData(saved, 0, 0);
    saved = fr.disposalType === 3 ? ctx.getImageData(0, 0, W, H) : null;
    const d = fr.dims;
    if (d.width && d.height) {
      tmp.width = d.width;
      tmp.height = d.height;
      tctx.putImageData(new ImageData(new Uint8ClampedArray(fr.patch), d.width, d.height), 0, 0);
      // drawImage (not putImageData): a frame's transparent pixels let the frame beneath show, as in playback
      ctx.drawImage(tmp, d.left, d.top);
    }
    prev = { disposal: fr.disposalType, dims: d };
  }
  return out;
}
