/**
 * gif.ts · WP4 (SPEC-V2 §6.3). Every managed <img data-gif> is a small state machine:
 *
 *   idle ──(within 1 viewport · motion allowed · not paused by the reader)──▶ loading ──(load)──▶ playing
 *   playing ──(Pause)──▶ paused (the reader's)     playing ──(reduced motion)──▶ paused
 *   playing ──(> 3 viewports away)──▶ parked: src removed, which frees the decoded frames ──(back within 1)──▶ loading
 *   at most TWO large GIFs (> 400k CSS px²) play at once; extra ones pause by lowest visibility and resume on their own
 *
 * Paused shows the file's POSTER frame (media-staging: a complete state, never half-typed); a `still` plate (home
 * cards, Next) shows `gif.still ?? poster`. One frame is decoded into a <canvas> sized to the plate (× devicePixelRatio,
 * never above native), once per plate: with ImageDecoder where the browser has it, else with gifuct-js (lazy, 2.9 KB
 * gz; Safari) in a Worker, compositing frames 0…N with their disposal. Either way the download stops at the frame
 * (gif-scan.ts), and the file itself is never re-encoded. The moment Pause is pressed the motion stops: the canvas
 * takes the frame drawImage hands over until the poster replaces it.
 *
 * Loading: a mounted GIF shows its frames as they arrive (no hold until the last byte); its button already says Pause
 * (state.ts `moving`), so a ▶ never sits on a recording that is on its way.
 *
 * Hover-play (SPEC-V2 §8.5): a `still` GIF inside a [data-hover-play] ancestor plays while that ancestor is hovered
 * (mouse or pen) or holds focus, and returns to its still on leave; never under reduced motion or Save-Data.
 *
 * Save-Data (html[data-save]): every GIF starts paused. A `still` plate (it has no ▶) decodes its still frame, which
 * costs only the bytes up to it; any other GIF decodes no poster unless its bytes are already here: the ground and ▶
 * stand in, and an explicit Play loads the original. A still decode never starts a second download of a file another
 * part of the page is fetching (bytes.ts).
 */
import { observe, viewportMargin } from '../core/io';
import { motionOK, saveData } from '../core/dom';
import { on as onPref } from '../core/prefs';
import { isMoving, setState } from './state';
import { isHeld, onHold } from './hold';
import { frameStream, peek } from './bytes';
import { readThrough } from './gif-scan';
import type { Still } from './gifuct';

const LARGE = 400_000;
const MAX_LARGE = 2;

interface Gif {
  img: HTMLImageElement;
  plate: HTMLElement;
  src: string;
  canvas: HTMLCanvasElement | null;
  near: boolean;      // within 1 viewport
  far: boolean;       // beyond 3 viewports
  ratio: number;      // visible fraction (concurrency ranking)
  /** the reader's choice: 'auto' follows motion; 'play'/'pause' were pressed (reduced motion can't stop a pressed Play) */
  choice: 'auto' | 'play' | 'pause';
  /** a still plate (home card, Next, a plate inside a link): its still frame unless hover-play moves it */
  still: boolean;
  /** its [data-hover-play] ancestor is hovered or holds focus (and motion is allowed) */
  hover: boolean;
  autoPaused: boolean; // the two-large-GIFs rule
}

const gifs = new Map<HTMLElement, Gif>();
type DecoderCtor = new (init: { data: ReadableStream<Uint8Array> | ArrayBuffer; type: string }) => {
  decode(o: { frameIndex: number }): Promise<{ image: CanvasImageSource & { close(): void; displayWidth: number; displayHeight: number } }>;
  close(): void;
};
const Decoder = (): DecoderCtor | undefined => (window as unknown as { ImageDecoder?: DecoderCtor }).ImageDecoder;

function draw(canvas: HTMLCanvasElement, image: CanvasImageSource, w: number, aspect: number): void {
  const cw = Math.max(1, Math.round(w));
  const ch = Math.max(1, Math.round(cw / (aspect || 1)));
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, cw, ch);
}

/** ImageDecoder: one frame, from the shared bytes or a request that stops at the frame. false if unavailable. */
async function decodeNative(src: string, frame: number, canvas: HTMLCanvasElement, w: number, aspect: number, signal?: AbortSignal): Promise<boolean> {
  const D = Decoder();
  if (!D) return false;
  const s = await frameStream(src);
  if (!s) return false;
  let dec: InstanceType<DecoderCtor> | null = null;
  const stop = (): void => { try { dec?.close(); } catch { /* closed */ } };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    if (signal?.aborted) return false;
    dec = new D({ data: s.body, type: 'image/gif' });
    const { image } = await dec.decode({ frameIndex: frame });
    if (!signal?.aborted) draw(canvas, image, w, aspect);
    image.close();
    return !signal?.aborted;
  } catch {
    return false;
  } finally {
    signal?.removeEventListener('abort', stop);
    stop();
    s.done();
  }
}

// ---- gifuct-js (no ImageDecoder): composited in a Worker; on this thread, a frame per task, only if none can start ----
let worker: Worker | null | undefined; // undefined: not tried yet · null: unavailable
let jobId = 0;
const waiting = new Map<number, (r: Still | null | 'here') => void>();

function gifWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const w = new Worker(new URL('./gifuct.worker.ts', import.meta.url), { type: 'module' });
    w.addEventListener('message', (e: MessageEvent) => {
      const m = e.data as { id: number; fail?: boolean } & Partial<Still>;
      const done = waiting.get(m.id);
      if (!done) return;
      waiting.delete(m.id);
      done(m.fail || !m.data ? null : { w: m.w!, h: m.h!, data: m.data, frame: 0 });
    });
    // a Worker that cannot start (blocked, unsupported): every job waiting on it, and every later one, runs here
    w.addEventListener('error', (e) => {
      e.preventDefault();
      worker = null;
      w.terminate();
      for (const done of waiting.values()) done('here');
      waiting.clear();
    });
    worker = w;
  } catch {
    worker = null;
  }
  return worker;
}

async function composite(bytes: Uint8Array, index: number, signal?: AbortSignal): Promise<Still | null> {
  const w = gifWorker();
  if (w) {
    const r = await new Promise<Still | null | 'here'>((resolve) => {
      const id = ++jobId;
      waiting.set(id, resolve);
      signal?.addEventListener('abort', () => {
        if (!waiting.delete(id)) return;
        worker?.postMessage({ cancel: id });
        resolve(null);
      }, { once: true });
      // copied, not transferred: if the Worker fails to start, these bytes are composited here instead
      w.postMessage({ id, buf: bytes.buffer, index });
    });
    if (r !== 'here') return r;
  }
  const { compositeSteps } = await import('./gifuct');
  const it = compositeSteps(bytes, index);
  let t = performance.now();
  for (;;) {
    if (signal?.aborted) return null;
    const r = it.next();
    if (r.done) return r.value;
    if (performance.now() - t > 8) { await new Promise((res) => setTimeout(res, 0)); t = performance.now(); }
  }
}

/** gifuct-js: the bytes up to the frame (the shared download, or a request that stops there), composited off-thread. */
async function decodeFallback(src: string, frame: number, canvas: HTMLCanvasElement, w: number, aspect: number, signal?: AbortSignal): Promise<boolean> {
  const s = await frameStream(src);
  if (!s) return false;
  let bytes: Uint8Array | null;
  try { bytes = await readThrough(s.body, frame, signal); } finally { s.done(); }
  if (!bytes || signal?.aborted) return false;
  const still = await composite(bytes, frame, signal);
  bytes = null;
  if (!still || signal?.aborted) return false;
  try {
    const data = new ImageData(still.data as Uint8ClampedArray<ArrayBuffer>, still.w, still.h);
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(data);
      if (!signal?.aborted) draw(canvas, bmp, w, aspect);
      bmp.close();
    } else {
      const full = document.createElement('canvas');
      full.width = still.w;
      full.height = still.h;
      full.getContext('2d')?.putImageData(data, 0, 0);
      if (!signal?.aborted) draw(canvas, full, w, aspect);
      full.width = 0;
    }
    return !signal?.aborted;
  } catch {
    return false;
  }
}

/**
 * Decode ONE frame of a GIF and draw it into `canvas` at `w` px wide (× the file's aspect): ImageDecoder, else
 * gifuct-js. The shared still path for the plates, the walkthrough stage, the player and the lightbox. `signal` drops
 * a decode nobody needs any more (the canvas is then left as it was).
 */
export function decodePoster(src: string, frame: number, canvas: HTMLCanvasElement, w: number, aspect: number, signal?: AbortSignal): Promise<boolean> {
  return Decoder() ? decodeNative(src, frame, canvas, w, aspect, signal) : decodeFallback(src, frame, canvas, w, aspect, signal);
}

const jobs = new WeakMap<HTMLCanvasElement, Promise<boolean>>();

/**
 * Still-frame any GIF plate (managed, the player's) into its .plate__poster canvas at its rendered width × DPR
 * (≤ native). Decoded once per plate (again only if the plate has grown by more than a quarter since). The canvas is
 * revealed only while the GIF is not mounted: a Play pressed during the decode wins.
 */
export function posterPlate(plate: HTMLElement): Promise<boolean> {
  const img = plate.querySelector<HTMLImageElement>('img[data-gif]');
  const canvas = plate.querySelector<HTMLCanvasElement>('canvas.plate__poster');
  if (!img || !canvas) return Promise.resolve(false);
  const nw = Number(img.getAttribute('width')) || 1;
  const nh = Number(img.getAttribute('height')) || 1;
  const shown = img.getBoundingClientRect().width || canvas.getBoundingClientRect().width || nw;
  const w = Math.round(Math.min(nw, shown * Math.min(devicePixelRatio || 1, 2)));
  const reveal = (ok: boolean): boolean => {
    if (ok && !img.getAttribute('src')) canvas.hidden = false;
    return ok;
  };
  const have = Number(canvas.dataset.pw ?? 0);
  if (have && w <= have * 1.25) return Promise.resolve(reveal(true));
  const still = plate.hasAttribute('data-still');
  // Save-Data: a poster costs the file's bytes up to its frame (often most of the file): none is decoded unless those
  // bytes are already here, and the ground and ▶ stand in. A still plate has no ▶: its still frame (early in the file:
  // 0 and 17 for the home cards) is the only way her media shows, so it is decoded
  if (saveData() && !still && !peek(img.dataset.src ?? img.src)) return Promise.resolve(false);
  let job = jobs.get(canvas);
  if (!job) {
    const src = img.dataset.src ?? img.src;
    // a still plate shows the GIF's `still` frame where it has one (home cards, Next), else its poster
    const frame = Number((still && img.dataset.stillFrame) || img.dataset.poster || 0);
    job = decodePoster(src, frame, canvas, w, nw / nh).then((ok) => {
      jobs.delete(canvas);
      if (ok) { canvas.dataset.pw = String(canvas.width); canvas.dataset.frame = String(frame); }
      return ok;
    });
    jobs.set(canvas, job);
  }
  return job.then(reveal);
}

/**
 * Stop the motion at once. With its still already decoded, the canvas shows it; otherwise the canvas takes the frame
 * drawImage hands over (HTML: an animated image's default, i.e. first, frame) until the still replaces it.
 * `first`: always that first frame (a restart: exactly what the GIF shows again a frame later).
 */
function freeze(img: HTMLImageElement, canvas: HTMLCanvasElement | null, first = false): void {
  if (!canvas) return;
  if (canvas.dataset.pw && !first) { canvas.hidden = false; return; }
  if (!(img.getAttribute('src') && img.complete && img.naturalWidth)) return;
  delete canvas.dataset.pw;
  const nw = Number(img.getAttribute('width')) || img.naturalWidth;
  const nh = Number(img.getAttribute('height')) || img.naturalHeight;
  const cw = Math.max(1, Math.round(Math.min(nw, (img.getBoundingClientRect().width || nw) * Math.min(devicePixelRatio || 1, 2))));
  try { draw(canvas, img, cw, nw / nh); canvas.hidden = false; } catch { /* undecodable: the ground */ }
}

/** Hold a GIF plate on its first frame while its src is re-set (a restart): no blank frame between the two. */
export function freezePlate(plate: HTMLElement): void {
  const img = plate.querySelector<HTMLImageElement>('img[data-gif]');
  if (img) freeze(img, plate.querySelector<HTMLCanvasElement>('canvas.plate__poster'), true);
}

/** Pause any GIF plate that no manager owns (the Highlights player): motion stops now, then its still. */
export function pausePlate(plate: HTMLElement): void {
  const img = plate.querySelector<HTMLImageElement>('img[data-gif]');
  if (!img) return;
  freeze(img, plate.querySelector<HTMLCanvasElement>('canvas.plate__poster'));
  if (img.getAttribute('src')) img.removeAttribute('src');
  void posterPlate(plate);
}

const isLarge = (g: Gif): boolean => {
  const r = g.plate.getBoundingClientRect();
  return r.width * r.height > LARGE;
};

function showPaused(g: Gif): void {
  // 1 · stop the motion now; 2 · then the representative still frame (a complete state)
  freeze(g.img, g.canvas);
  if (g.img.getAttribute('src')) g.img.removeAttribute('src');
  setState(g.plate, 'paused');
  // without ImageDecoder a poster deep in a large file is a long decode: a GIF the two-large rule paused (it resumes by
  // itself) keeps the frame it stopped on
  if (g.autoPaused && !Decoder() && g.canvas && !g.canvas.hidden) return;
  void posterPlate(g.plate);
}

function mount(g: Gif): void {
  if (g.img.getAttribute('src')) return;
  setState(g.plate, 'loading', true);
  g.img.src = g.src;
}

function park(g: Gif): void {
  if (g.img.getAttribute('src')) g.img.removeAttribute('src');
  if (g.canvas) g.canvas.hidden = true;
  setState(g.plate, 'parked');
}

/** Loaded: once its first frame is decoded (a 10 MB GIF can take a moment), the motion replaces the ground or still. */
function onLoad(g: Gif): void {
  if (!g.img.getAttribute('src')) return;
  const src = g.img.src;
  (g.img.decode ? g.img.decode() : Promise.resolve()).catch(() => {}).then(() => {
    if (g.img.src !== src || !g.img.getAttribute('src')) return;
    if (g.canvas) g.canvas.hidden = true;
    setState(g.plate, 'playing');
  });
}

const live = (g: Gif): boolean => g.plate.dataset.state === 'playing' || g.plate.dataset.state === 'loading';
/** the two-large rule's ranking: on screen first, then a pressed Play, then the most visible, then the nearest */
const rank = (g: Gif): number => (g.ratio > 0 ? 4 : 0) + (g.choice === 'play' || g.hover ? 2 : 0) + (g.near ? 1 : 0);

/** Decide every GIF's state from its visibility, motion, the reader's choice, hover-play and the two-large rule. */
function evaluate(): void {
  const motion = motionOK();
  const all = [...gifs.values()];
  const wants = (g: Gif): boolean => g.near && !g.far && (g.choice === 'play' || g.hover || (g.choice === 'auto' && motion));
  // ≤ 2 large GIFs play at once: every large GIF that plays (even one scrolled just off screen) or wants to, counts
  const large = all.filter((g) => !g.far && isLarge(g) && (wants(g) || live(g)))
    .sort((a, b) => rank(b) - rank(a) || b.ratio - a.ratio);
  const blocked = new Set(large.slice(MAX_LARGE));
  const held = isHeld();
  for (const g of all) {
    // the lightbox is open over the page: nothing behind it decodes (its state and the reader's choice are kept)
    if (held) { if (live(g)) park(g); continue; }
    g.autoPaused = blocked.has(g);
    const st = g.plate.dataset.state;
    if (g.far) { if (st !== 'parked' && st !== 'idle') park(g); continue; }
    if (wants(g) && !g.autoPaused) {
      if (!live(g)) mount(g);
      continue;
    }
    if (!g.near) {
      // 1–3 viewports away: a playing GIF keeps its src (no churn at the edge of the zone), unless a third large GIF
      // needs its slot; then it parks at once: nobody sees it, and its still is drawn when it comes back
      if (g.autoPaused && live(g)) park(g);
      continue;
    }
    if (live(g)) showPaused(g);
    else if (st === 'idle' || st === 'parked') {
      // reduced motion / paused before it ever played / a still plate: its still, never the motion
      setState(g.plate, 'paused');
      void posterPlate(g.plate);
    }
  }
}

let queued = false;
const schedule = (): void => {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; evaluate(); });
};

/** A still GIF inside a [data-hover-play] ancestor moves while the ancestor is hovered (mouse, pen) or holds focus. */
function wireHover(g: Gif): void {
  const host = g.plate.closest<HTMLElement>('[data-hover-play]');
  if (!host) return;
  let over = false;
  let focus = false;
  const update = (): void => {
    const want = (over || focus) && motionOK() && !saveData();
    if (want === g.hover) return;
    g.hover = want;
    schedule();
  };
  host.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { over = true; update(); } });
  host.addEventListener('pointerleave', () => { over = false; update(); });
  host.addEventListener('focusin', () => { focus = true; update(); });
  host.addEventListener('focusout', (e) => { if (!host.contains(e.relatedTarget as Node | null)) { focus = false; update(); } });
  onPref('motion', () => { over = false; focus = false; update(); });
}

export function manageGif(img: HTMLImageElement, plate: HTMLElement): void {
  if (gifs.has(plate)) return;
  const src = img.dataset.src ?? img.getAttribute('src') ?? '';
  if (!src) return;
  img.dataset.src = src;
  const still = plate.hasAttribute('data-still');
  const g: Gif = {
    img, plate, src,
    canvas: plate.querySelector<HTMLCanvasElement>('canvas.plate__poster'),
    near: false, far: false, ratio: 0, autoPaused: false, hover: false,
    still,
    // Save-Data: nothing plays by itself (an explicit Play still does)
    choice: still || saveData() ? 'pause' : 'auto',
  };
  gifs.set(plate, g);
  img.addEventListener('load', () => onLoad(g));
  img.addEventListener('error', () => { if (g.img.getAttribute('src')) setState(g.plate, 'parked'); });
  // the LCP GIF arrives with a real src: adopt it as mounted (it may even have painted already)
  if (img.getAttribute('src')) {
    if (img.complete && img.naturalWidth) onLoad(g); else setState(plate, 'loading', true);
  } else if (g.choice === 'auto' && motionOK()) {
    // on its way to playing (it mounts within a viewport): its button says Pause and waits for hover or focus
    setState(plate, 'idle', true);
  }
  if (still) wireHover(g);
  observe(plate, (en) => { g.near = en.isIntersecting; schedule(); }, { rootMargin: viewportMargin(1) });
  observe(plate, (en) => { g.far = !en.isIntersecting; schedule(); }, { rootMargin: viewportMargin(3) });
  observe(plate, (en) => { g.ratio = en.intersectionRatio; if (isLarge(g)) schedule(); }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
}

/** Pause/Play from the button (the reader's choice overrides reduced motion for this one GIF). */
export function toggleGif(plate: HTMLElement): void {
  const g = gifs.get(plate);
  if (!g) return;
  if (isMoving(plate)) {
    g.choice = 'pause';
    showPaused(g);
  } else {
    // an explicit Play works even under reduced motion, and outranks the two-large rule
    g.choice = 'play';
    g.autoPaused = false;
    mount(g);
  }
  schedule();
}

export const isManagedGif = (plate: HTMLElement): boolean => gifs.has(plate);

/** Print: every GIF shows a frame (the file itself), never the ground. */
export function mountAllForPrint(): void {
  for (const g of gifs.values()) if (!g.img.getAttribute('src')) g.img.src = g.src;
}

// a change of the OS motion setting is a fresh, site-wide choice: it resets every per-GIF choice (a still stays still)
onHold(() => schedule());
onPref('motion', () => { for (const g of gifs.values()) g.choice = g.still || saveData() ? 'pause' : 'auto'; schedule(); });
