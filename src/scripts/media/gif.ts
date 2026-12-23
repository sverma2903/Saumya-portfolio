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
 * gz; Safari), compositing frames 0…N with their disposal. The file itself is never re-encoded. The moment Pause is
 * pressed the motion stops: the canvas takes the frame drawImage hands over until the poster replaces it.
 *
 * Hover-play (SPEC-V2 §8.5): a `still` GIF inside a [data-hover-play] ancestor plays while that ancestor is hovered
 * (mouse or pen) or holds focus, and returns to its still on leave; never under reduced motion or Save-Data.
 *
 * Save-Data (html[data-save]): every GIF starts paused, and no still frame is decoded unless its bytes are already
 * here: the ground and ▶ stand in; an explicit Play loads the original. A still decode never starts a second download
 * of a file another part of the page is fetching (bytes.ts), and with ImageDecoder its own request stops at the frame.
 */
import { observe, viewportMargin } from '../core/io';
import { motionOK, saveData } from '../core/dom';
import { on as onPref } from '../core/prefs';
import { setState } from './state';
import { isHeld, onHold } from './hold';
import { frameStream, load, peek } from './bytes';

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
async function decodeNative(src: string, frame: number, canvas: HTMLCanvasElement, w: number, aspect: number): Promise<boolean> {
  const D = Decoder();
  if (!D) return false;
  const s = await frameStream(src);
  if (!s) return false;
  try {
    const dec = new D({ data: s.body, type: 'image/gif' });
    const { image } = await dec.decode({ frameIndex: frame });
    draw(canvas, image, w, aspect);
    image.close();
    dec.close();
    return true;
  } catch {
    return false;
  } finally {
    s.done();
  }
}

/** gifuct-js (no ImageDecoder): the whole file's bytes (bytes.ts: one download), frames 0…N composited. */
async function decodeFallback(src: string, frame: number, canvas: HTMLCanvasElement, w: number, aspect: number): Promise<boolean> {
  try {
    const [{ compositeFrame }, blob] = await Promise.all([import('./gifuct'), load(src)]);
    if (!blob) return false;
    const full = compositeFrame(await blob.arrayBuffer(), frame);
    if (!full) return false;
    draw(canvas, full, w, aspect);
    full.width = 0; // release the full-size frame
    return true;
  } catch {
    return false;
  }
}

/**
 * Decode ONE frame of a GIF and draw it into `canvas` at `w` px wide (× the file's aspect): ImageDecoder, else
 * gifuct-js. The shared still path for the plates, the walkthrough stage, the player and the lightbox.
 */
export function decodePoster(src: string, frame: number, canvas: HTMLCanvasElement, w: number, aspect: number): Promise<boolean> {
  return Decoder() ? decodeNative(src, frame, canvas, w, aspect) : decodeFallback(src, frame, canvas, w, aspect);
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
  // Save-Data: a still costs the file's bytes up to its frame; none is decoded unless those bytes are already here
  if (saveData() && !peek(img.dataset.src ?? img.src)) return Promise.resolve(false);
  let job = jobs.get(canvas);
  if (!job) {
    const src = img.dataset.src ?? img.src;
    const still = plate.hasAttribute('data-still');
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
  void posterPlate(g.plate);
}

function mount(g: Gif): void {
  if (g.img.getAttribute('src')) return;
  setState(g.plate, 'loading');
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
    if (img.complete && img.naturalWidth) onLoad(g); else setState(plate, 'loading');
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
  if (plate.dataset.state === 'playing' || plate.dataset.state === 'loading') {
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
