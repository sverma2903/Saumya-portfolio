/**
 * gif-scan.ts · WP4 (SPEC-V2 §6.3 "Stills"). Where frame N of a GIF ends in its bytes, read as they arrive.
 *
 * The still decoder without ImageDecoder (gifuct-js, gifuct.ts) needs a parseable file, but not the whole file: a GIF is
 * a header, a colour table and then one block after another (extensions and images, each a run of length-prefixed
 * sub-blocks). So the stream is read only until image N has ended, the request is cancelled there, and the bytes so
 * far plus a trailer (0x3B) are a complete, valid GIF whose last frame is N. A still costs the bytes up to its frame,
 * exactly as the ImageDecoder path does (frame 0 of a 6 MB file is a few hundred KB). Nothing is altered: these bytes
 * are only decoded onto a canvas.
 */

/** Resumable scan position: `pos` is always a block boundary; `frames` the images passed so far. */
export interface ScanState { pos: number; frames: number }

export const newScan = (): ScanState => ({ pos: 0, frames: 0 });

/** Skip a run of sub-blocks starting at q; the offset after its 0 terminator, or -1 if the bytes stop first. */
function subBlocks(buf: Uint8Array, len: number, q: number): number {
  while (q < len) {
    const n = buf[q];
    q += 1 + n;
    if (n === 0) return q;
  }
  return -1;
}

/**
 * Scan buf[0, len) on from `st` for the end of image `index` (0-based). Returns the byte offset just after it (or after
 * the trailer, or at the first byte that is no GIF block: the file ends there either way), or -1 while more bytes are
 * needed. Call again with the same state as more bytes arrive.
 */
export function scanTo(buf: Uint8Array, len: number, index: number, st: ScanState): number {
  if (st.pos === 0) {
    if (len < 13) return -1;
    const flags = buf[10];
    st.pos = 13 + (flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0);
  }
  let p = st.pos;
  while (p < len) {
    const b = buf[p];
    if (b === 0x3b) return p + 1; // the trailer: the whole file
    if (b === 0x21) {
      // an extension: introducer, label, sub-blocks
      const end = subBlocks(buf, len, p + 2);
      if (end < 0) return -1;
      p = st.pos = end;
      continue;
    }
    if (b === 0x2c) {
      // an image: descriptor (10 bytes), its own colour table, the LZW code size, sub-blocks
      if (p + 10 > len) return -1;
      const flags = buf[p + 9];
      const q = p + 10 + (flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0) + 1;
      const end = q <= len ? subBlocks(buf, len, q) : -1;
      if (end < 0) return -1;
      p = st.pos = end;
      if (st.frames++ === index) return p;
      continue;
    }
    return p; // not a block: the file is damaged here; what came before still decodes
  }
  return -1;
}

/** The first `end` bytes as a complete GIF: a trailer is added unless they already end with one. */
export function truncated(buf: Uint8Array, end: number): Uint8Array {
  if (end > 0 && buf[end - 1] === 0x3b) return buf.slice(0, end);
  const out = new Uint8Array(end + 1);
  out.set(buf.subarray(0, end));
  out[end] = 0x3b;
  return out;
}

/**
 * Read `body` until image `index` has ended (then cancel it), and return those bytes as a complete GIF; null if the
 * stream fails or `signal` aborts first.
 */
export async function readThrough(body: ReadableStream<Uint8Array>, index: number, signal?: AbortSignal): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const st = newScan();
  let buf = new Uint8Array(1 << 20);
  let len = 0;
  try {
    for (;;) {
      if (signal?.aborted) return null;
      const { done, value } = await reader.read();
      if (done) {
        const end = scanTo(buf, len, index, st);
        return len ? truncated(buf, end < 0 ? st.pos : end) : null;
      }
      if (len + value.length > buf.length) {
        const grown = new Uint8Array(Math.max(buf.length * 2, len + value.length));
        grown.set(buf.subarray(0, len));
        buf = grown;
      }
      buf.set(value, len);
      len += value.length;
      const end = scanTo(buf, len, index, st);
      if (end >= 0) return truncated(buf, end);
    }
  } catch {
    return null;
  } finally {
    reader.cancel().catch(() => {});
  }
}
