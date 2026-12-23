/**
 * detail.ts · WP4 (SPEC-V2 §6.2). The lightbox — loaded on first use (with @panzoom/panzoom and styles/detail.css).
 *
 *   open(el, trigger)  el = a [data-plate] (any figure) or another package's element (its first img/video). Prev/Next
 *                      step through every enlargeable figure on the page, in DOM order.
 *   stage              her ORIGINAL file (the same URL): an <img> (GIFs animate; paused, a GIF shows its poster frame,
 *                      decoded at native size), or a <video> (muted loop; the narrated one waits for its ▶ and plays
 *                      with sound). One pause button on a GIF or video: at the file's bottom-right (beside a device
 *                      frame; below 1280 in the foot row between ‹ ›, never on her UI). A device keeps the page's
 *                      clip (its rounded screen or silhouette) and no hair box. Pause stops the
 *                      motion at once (the frame on screen, or the page's own decoded still, until the poster is
 *                      ready); under reduced motion a GIF opens on the page plate's still, never on an empty box. The
 *                      <img> stays in the accessibility tree with her alt while a still stands in for it.
 *   layout             the file and its caption form one group, centred: the file at fit (≤ 92vw × 86vh, never above
 *                      1:1), her caption (or the figure's context) 12 px under it at 15 px ink-2
 *   zoom               a click (or tap) on the file toggles fit ↔ 1:1 at the pointer; zoomed, a drag (or the wheel, or
 *                      the arrow keys) pans; a click beside the file at fit closes. Pinch on touch. No buttons, readout
 *                      or speed control. Zoomed, the ‹ › fade out and leave the tab order (inert)
 *   keys               Esc · ← → step (pan when zoomed) · Home End · + 1 → 1:1 · − 0 → fit · Space plays/pauses
 *   touch              a horizontal swipe at fit steps; the ‹ › buttons are the single-pointer alternative (2.5.7)
 *   a11y               showModal() makes the page inert; the dialog is named by the caption; a polite status line says
 *                      "Image i of n" on open and on every step; focus starts on Close and returns to the trigger
 * The dialog fades in over 150 ms (opacity only). Everything is cleaned up on close (sources removed).
 */
import detailCss from '../../styles/detail.css?url';
import Panzoom, { type PanzoomObject } from '@panzoom/panzoom';
import { motionOK } from '../core/dom';
import { setHold } from './hold';
import { decodePoster } from './gif';

/** The viewer's stylesheet: requested when this module first loads, and awaited before the dialog opens, so no page
 *  carries it in its first render (Astro would hoist a plain CSS import into every page's <head>). */
const cssReady: Promise<void> = new Promise((resolve) => {
  if (document.querySelector(`link[rel="stylesheet"][href="${detailCss}"]`)) { resolve(); return; }
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: detailCss });
  link.addEventListener('load', () => resolve(), { once: true });
  link.addEventListener('error', () => resolve(), { once: true });
  document.head.append(link);
});

type Kind = 'image' | 'gif' | 'video';
interface Item {
  el: Element;
  plate: HTMLElement | null;
  src: string;
  kind: Kind;
  w: number;
  h: number;
  alt: string;
  /** her caption (a clone of her figcaption, title or lede), else null */
  cap: () => Node | null;
  /** the visible fallback: the figure's context, read from its enlarge label */
  context: string;
  poster: number;
  sound: boolean;
  /** the page's frame clip of her file (a device's rounded screen or silhouette; percentages, so it scales), or '' */
  clip: string;
  /** a device frame (phone-video, phone-baked …): no hair box or ground around it, the disc beside it, never on it */
  device: boolean;
}

const dlg = document.querySelector<HTMLDialogElement>('dialog.detail');
const q = <T extends Element = HTMLElement>(s: string): T => dlg!.querySelector<T>(s)!;

let items: Item[] = [];
let idx = 0;
let trigger: HTMLElement | null = null;
let pz: PanzoomObject | null = null;
let fit = 1;
let loadToken = 0;
/** the GIF's own Pause / Play: a newer press supersedes a still that is still decoding */
let gifToken = 0;
let gifAbort: AbortController | null = null;
/** where the media is headed: what the pause button names (Pause while it moves or is on its way to) */
let moving = false;
/** the reader paused this video before it could start: it does not start by itself once loaded */
let vidHeld = false;

const canvas = q('[data-dt-canvas]');
const box = q('[data-dt-item]');
const img = q<HTMLImageElement>('[data-dt-img]');
const vid = q<HTMLVideoElement>('[data-dt-video]');
const poster = q<HTMLCanvasElement>('[data-dt-poster]');
const capEl = q('[data-dt-cap]');
const mc = q('[data-dt-mc]');
const toggleBtn = q<HTMLButtonElement>('[data-dt-act="toggle"]');
const navBtns = [q<HTMLButtonElement>('[data-dt-act="prev"]'), q<HTMLButtonElement>('[data-dt-act="next"]')];
const live = q('[data-dt-live]');
const tpl = (k: string, vars: Record<string, string | number>) =>
  (dlg!.dataset[k] ?? '').replace(/\{(\w+)\}/g, (m, n: string) => (n in vars ? String(vars[n]) : m));

// ────────────────────────────── collecting figures ──────────────────────────────

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Enlarge image, Opportunity (2 of 4)" → "Opportunity" (the templates are the dialog's data-t-*, from ui.media):
 *  the figure's context, shown under a figure that has no caption of hers. */
function contextOf(label: string): string {
  const ofn = esc(dlg!.dataset.tOfn ?? '').replace('\\{i\\}', '\\d+').replace('\\{n\\}', '\\d+');
  const s = ofn ? label.replace(new RegExp(`${ofn}$`), '') : label;
  for (const [k, slot] of [['tContext', 'context'], ['tCaption', 'caption']] as const) {
    const [pre, post = ''] = (dlg!.dataset[k] ?? '').split(`{${slot}}`);
    if (pre && s.startsWith(pre) && s.endsWith(post)) return s.slice(pre.length, s.length - post.length);
  }
  return s;
}

function topMedia(plate: HTMLElement): HTMLImageElement | HTMLVideoElement | null {
  const all = [...plate.querySelectorAll<HTMLImageElement | HTMLVideoElement>('.plate__media:not(.plate__media--ns)')];
  return all[all.length - 1] ?? null;
}

/**
 * The caption is a copy of her title or lede, kept to its words and emphasis: no second copy of an id (the legacy
 * anchors' spans, any other id), and no link inside the dialog (her link stays on the page; its text stays here, its ↗
 * goes). Her text is unchanged: the anchors carry none, the icon is aria-hidden.
 */
function quiet(f: DocumentFragment): DocumentFragment {
  for (const n of f.querySelectorAll('.legacy-anchor')) n.remove();
  for (const n of f.querySelectorAll('[id]')) n.removeAttribute('id');
  for (const a of f.querySelectorAll('a[href]')) {
    for (const i of a.querySelectorAll('svg.icon')) i.remove();
    a.replaceWith(...a.childNodes);
  }
  for (const n of f.querySelectorAll('[tabindex]')) n.removeAttribute('tabindex');
  return f;
}

/** The clip that frames her file on the page (a frame, never a change to the file), and whether it is a device. */
function frameOf(plate: HTMLElement): { clip: string; device: boolean } {
  const host = plate.querySelector<HTMLElement>('.plate__dev') ?? plate.querySelector<HTMLElement>('.plate__view');
  const c = host ? getComputedStyle(host).clipPath : 'none';
  const clip = c && c !== 'none' ? c : '';
  const device = /\bplate--(phone-video|phone-baked|dev-[\w-]+)\b/.test(plate.className);
  return { clip, device: device && !!clip };
}

function fromPlate(plate: HTMLElement): Item {
  const media = topMedia(plate);
  const isVid = media instanceof HTMLVideoElement;
  const isGif = !!media?.hasAttribute('data-gif');
  const capId = plate.dataset.capId;
  const tplCap = plate.querySelector<HTMLTemplateElement>('template[data-cap]');
  const capSrc = capId ? document.getElementById(capId) : null;
  return {
    el: plate,
    plate,
    src: (media?.dataset.src ?? media?.getAttribute('src') ?? '').split('#')[0],
    kind: isVid ? 'video' : isGif ? 'gif' : 'image',
    w: Number(media?.getAttribute('width')) || 1,
    h: Number(media?.getAttribute('height')) || 1,
    alt: (media?.getAttribute('alt') ?? media?.getAttribute('aria-label') ?? '') || '',
    cap: () => {
      if (capSrc) { const f = document.createDocumentFragment(); for (const n of capSrc.childNodes) f.append(n.cloneNode(true)); return quiet(f); }
      return tplCap ? quiet(tplCap.content.cloneNode(true) as DocumentFragment) : null;
    },
    context: contextOf(plate.querySelector('.plate__open[data-enlarge]')?.getAttribute('aria-label') ?? ''),
    poster: Number(plate.querySelector<HTMLElement>('img[data-gif]')?.dataset.poster ?? 0),
    sound: !!plate.querySelector('[data-mc-sound]'),
    ...frameOf(plate),
  };
}

/** Another package's element: its first img or video, shown as one figure without a caption. */
function fromForeign(el: Element): Item | null {
  const m = el.matches('img, video') ? (el as HTMLImageElement | HTMLVideoElement) : el.querySelector<HTMLImageElement | HTMLVideoElement>('img, video');
  if (!m) return null;
  const src = (m.dataset.src ?? m.getAttribute('src') ?? '').split('#')[0];
  if (!src) return null;
  const isVid = m instanceof HTMLVideoElement;
  return {
    el, plate: null, src, kind: isVid ? 'video' : /\.gif$/i.test(src) ? 'gif' : 'image',
    w: Number(m.getAttribute('width')) || (m as HTMLImageElement).naturalWidth || 1,
    h: Number(m.getAttribute('height')) || (m as HTMLImageElement).naturalHeight || 1,
    alt: m.getAttribute('alt') ?? m.getAttribute('aria-label') ?? '', cap: () => null, context: '', poster: 0, sound: false,
    clip: '', device: false,
  };
}

function collect(el: Element): { list: Item[]; at: number } {
  const plate = el.closest<HTMLElement>('[data-plate]');
  if (plate && plate.closest('main') && plate.querySelector('.plate__open[data-enlarge]')) {
    const plates = [...document.querySelectorAll<HTMLElement>('main [data-plate]')].filter((p) => p.querySelector('.plate__open[data-enlarge]'));
    return { list: plates.map(fromPlate), at: Math.max(0, plates.indexOf(plate)) };
  }
  if (plate) return { list: [fromPlate(plate)], at: 0 };
  const f = fromForeign(el);
  return { list: f ? [f] : [], at: 0 };
}

// ────────────────────────────── layout and zoom ──────────────────────────────

/** Place the file and its caption as one centred group (see the header); `keepZoom` keeps a reader's 1:1. */
function layout(item: Item, keepZoom = false): void {
  const vw = dlg!.clientWidth;
  const vh = dlg!.clientHeight;
  // below 1280 (phones, tablets, small laptops) the ‹ › and the pause disc sit in a row at the foot, so the file takes
  // the width: beside it they would cost 160 px and open a wide figure narrower than its track on the page (90vw)
  const compact = vw < 1280;
  const top = vw < 768 ? 64 : 72;     // clear of the 44 px close button
  const bottom = compact ? 76 : 40;   // the ‹ › row at the foot
  const side = compact ? 16 : 80;     // ≥ 1280: clear of the ‹ › at the sides
  const gap = 12;
  const maxW = Math.max(40, Math.min(vw * 0.92, vw - 2 * side));
  const capH = capEl.hidden ? 0 : capEl.getBoundingClientRect().height;
  const maxH = Math.max(40, Math.min(vh * 0.86, vh - top - bottom - (capH ? gap + capH : 0)));
  fit = Math.min(1, maxW / item.w, maxH / item.h);
  const iw = item.w * fit;
  const ih = item.h * fit;
  const groupH = ih + (capH ? gap + capH : 0);
  const y = top + Math.max(0, (vh - top - bottom - groupH) / 2);
  box.style.width = `${item.w}px`;
  box.style.height = `${item.h}px`;
  // centre with MARGINS, not left/top: panzoom's focal-point maths measures the element from its parent's origin plus
  // its margins, so an offset would make every zoom-at-the-pointer drift. The box scales about its own centre.
  box.style.marginLeft = `${vw / 2 - item.w / 2}px`;
  box.style.marginTop = `${y + ih / 2 - item.h / 2}px`;
  capEl.style.top = `${y + ih + gap}px`;
  // the pause disc: < 1280 centred in the foot row (styles/detail.css), never on her UI; ≥ 1024 at the file's
  // bottom-right corner, or beside a device's frame (its corner is her bezel or screen)
  mc.toggleAttribute('data-foot', compact);
  if (compact) { mc.style.left = ''; mc.style.top = ''; }
  else {
    mc.style.left = `${item.device ? (vw + iw) / 2 + 12 : (vw + iw) / 2 - 12 - 36}px`;
    mc.style.top = `${y + ih - (item.device ? 0 : 12) - 36}px`;
  }
  canvas.toggleAttribute('data-zoomable', fit < 0.999);
  const opts = { minScale: fit, maxScale: Math.max(1, fit), startScale: fit };
  if (!pz) {
    pz = Panzoom(box, {
      ...opts, animate: false, duration: 150, easing: 'cubic-bezier(.2, 0, 0, 1)',
      // canvas: a drag or pinch may start anywhere on the stage, not only on the file; the cursor is ours
      canvas: true, cursor: '', panOnlyWhenZoomed: true,
      handleStartEvent: (e: Event) => { e.preventDefault(); },
    });
    box.addEventListener('panzoomchange', onZoom as EventListener);
  } else {
    pz.setOptions(opts);
  }
  if (keepZoom && zoomed()) { onZoom(); return; }
  pz.zoom(fit, { animate: false, force: true });
  pz.pan(0, 0, { animate: false, force: true });
  onZoom();
}

const zoomed = (): boolean => !!pz && pz.getScale() > fit * 1.01;

function onZoom(): void {
  if (pz) box.style.setProperty('--_px', String(1 / pz.getScale()));
  const z = zoomed();
  canvas.toggleAttribute('data-zoomed', z);
  dlg!.toggleAttribute('data-zoomed', z);
  // zoomed, the ‹ › are faded out: they leave the tab order too (never an invisible focus); a focus on one moves to Close
  if (z && navBtns.some((b) => b === document.activeElement)) q<HTMLButtonElement>('[data-dt-act="close"]').focus({ preventScroll: true });
  for (const b of navBtns) b.inert = z;
}

function zoomTo(scale: number, point?: { clientX: number; clientY: number }, animate = false): void {
  if (!pz) return;
  if (scale <= fit * 1.001) { pz.zoom(fit, { animate }); pz.pan(0, 0, { animate, force: true }); return; }
  if (point) pz.zoomToPoint(scale, point, { animate });
  else pz.zoom(scale, { animate });
}

/** Is a client point on the file (at its current scale)? */
function onFile(x: number, y: number): boolean {
  const r = box.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/** Zoomed, a pan by (dx, dy) screen px. */
function panBy(dx: number, dy: number): void {
  if (!pz) return;
  const s = pz.getScale();
  const p = pz.getPan();
  pz.pan(p.x + dx / s, p.y + dy / s, { animate: false });
}

// ────────────────────────────── media ──────────────────────────────

function setMedia(state: 'loading' | 'ready' | 'playing' | 'paused', toward = state === 'playing'): void {
  box.dataset.state = state;
  moving = toward;
  mc.toggleAttribute('data-playing', toward);
  toggleBtn.setAttribute('aria-label', (toward ? toggleBtn.dataset.labelPause : toggleBtn.dataset.labelPlay) ?? '');
}

function clearMedia(): void {
  loadToken++;
  gifToken++;
  gifAbort?.abort();
  gifAbort = null;
  img.hidden = true;
  img.removeAttribute('src');
  img.alt = '';
  vid.pause();
  vid.hidden = true;
  if (vid.getAttribute('src')) { vid.removeAttribute('src'); vid.load(); }
  vid.removeAttribute('aria-label');
  poster.hidden = true;
  poster.width = 0;
  poster.height = 0;
}

function loadMedia(item: Item): void {
  clearMedia();
  const token = loadToken;
  mc.hidden = item.kind === 'image';
  box.dataset.kind = item.kind;
  box.style.clipPath = item.clip;
  box.toggleAttribute('data-device', item.device);
  box.toggleAttribute('data-clip', !!item.clip);
  if (item.kind === 'video') {
    vidHeld = false;
    setMedia('loading', motionOK() && !item.sound);
    vid.hidden = false;
    vid.muted = !item.sound;
    vid.loop = !item.sound;
    // the narrated video (38 MB, remote) waits on its first frame: its sound is the point, so it never starts by itself
    vid.preload = item.sound ? 'metadata' : 'auto';
    vid.src = item.sound ? `${item.src}#t=0.001` : item.src;
    vid.setAttribute('aria-label', item.alt);
    vid.addEventListener('loadeddata', () => {
      if (token !== loadToken) return;
      if (motionOK() && !item.sound && !vidHeld) vid.play().catch(() => setMedia('paused'));
      else setMedia('paused');
    }, { once: true });
    return;
  }
  // her file, named by her alt, is in the accessibility tree from the start; it is transparent until it has pixels
  // (detail.css), and stays (src-less, named) while a still stands in for a paused GIF
  img.alt = item.alt;
  img.setAttribute('width', String(item.w));
  img.setAttribute('height', String(item.h));
  img.hidden = false;
  // reduced motion: a GIF opens on its poster frame, never on its motion
  if (item.kind === 'gif' && !motionOK()) { stillGif(item, true); return; }
  setMedia('loading', item.kind === 'gif');
  const t = gifToken;
  const reveal = () => {
    if (token !== loadToken || t !== gifToken) return; // a newer Pause or Play has taken over
    setMedia(item.kind === 'gif' ? 'playing' : 'ready');
  };
  img.src = item.src;
  if (img.complete && img.naturalWidth) reveal();
  else img.decode().then(reveal, () => img.addEventListener('load', reveal, { once: true }));
}

/**
 * Something to show at once while the poster decodes: on Pause, the frame on screen (as the page plates do); on open
 * (reduced motion), the page plate's own decoded poster, scaled up. Drawn into the poster canvas; false if neither.
 */
function seedStill(item: Item, opening: boolean): boolean {
  const pc = item.plate?.querySelector<HTMLCanvasElement>('canvas.plate__poster');
  const pagePoster = pc && pc.dataset.pw && pc.dataset.frame === String(item.poster) && pc.width ? pc : null;
  const onScreen = !opening && img.getAttribute('src') && img.complete && img.naturalWidth ? img : null;
  const from = pagePoster ?? onScreen;
  if (!from) return false;
  try {
    poster.width = item.w;
    poster.height = item.h;
    const ctx = poster.getContext('2d');
    if (!ctx) return false;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, 0, 0, item.w, item.h);
  } catch {
    return false;
  }
  poster.hidden = false;
  return true;
}

/** A GIF stands still: the motion stops now (a seed still), then its poster frame at native size replaces the seed. */
function stillGif(item: Item, opening = false): void {
  const t = ++gifToken;
  const token = loadToken;
  gifAbort?.abort();
  const ac = (gifAbort = new AbortController());
  const seeded = seedStill(item, opening);
  img.removeAttribute('src'); // the motion stops; the <img> keeps its alt (and its place in the tree)
  // nothing to show yet: the tint ground of a loading file (detail.css), with ▶
  setMedia(seeded ? 'paused' : 'loading', false);
  // decoded off-screen, then drawn in one go: a stale decode can never paint over a newer still
  const scratch = document.createElement('canvas');
  decodePoster(item.src, item.poster, scratch, item.w, item.w / item.h, ac.signal).then((ok) => {
    if (t !== gifToken || token !== loadToken) { scratch.width = 0; return; }
    if (ok) {
      poster.width = scratch.width;
      poster.height = scratch.height;
      poster.getContext('2d')?.drawImage(scratch, 0, 0);
      poster.hidden = false;
    }
    scratch.width = 0;
    // nothing decoded and no seed (a network error): the tint ground and ▶ stay; the file never moves by itself
    setMedia(ok || seeded ? 'paused' : 'loading', false);
  });
}

/** Play a paused GIF: the still stays up until the file is ready to take over. */
function playGif(item: Item): void {
  const t = ++gifToken;
  const token = loadToken;
  gifAbort?.abort();
  gifAbort = null;
  setMedia(poster.hidden ? 'loading' : 'paused', true);
  img.src = item.src;
  const go = () => {
    if (t !== gifToken || token !== loadToken) return;
    poster.hidden = true;
    setMedia('playing');
  };
  if (img.complete && img.naturalWidth) go();
  else img.decode().then(go, () => img.addEventListener('load', go, { once: true }));
}

function toggleMedia(): void {
  const item = items[idx];
  if (!item) return;
  if (item.kind === 'video') {
    // the button does what it says: Pause while the video plays or is on its way to
    if (moving) {
      vidHeld = true;
      vid.pause();
      setMedia(vid.readyState >= 2 ? 'paused' : 'loading', false);
    } else {
      vidHeld = false;
      if (item.sound) { vid.preload = 'auto'; vid.muted = false; }
      setMedia(vid.readyState >= 2 ? 'paused' : 'loading', true);
      vid.play().catch(() => {});
    }
    return;
  }
  if (item.kind === 'gif') {
    if (moving) stillGif(item);
    else playGif(item);
  }
}

vid.addEventListener('play', () => setMedia('playing'));
vid.addEventListener('pause', () => { if (!vid.hidden && vid.getAttribute('src')) setMedia('paused'); });

// ────────────────────────────── showing a figure ──────────────────────────────

function fillCaption(item: Item): void {
  capEl.replaceChildren();
  const c = item.cap();
  if (c) capEl.append(c);
  else capEl.textContent = item.context;
  capEl.hidden = !capEl.textContent?.trim();
}

let liveTimer = 0;
/** Put figure i on the stage, and say which one it is (the polite status line: on open, and on every step). */
function show(i: number): void {
  if (!items.length) return;
  idx = (i + items.length) % items.length;
  const item = items[idx];
  fillCaption(item);
  layout(item);
  loadMedia(item);
  const single = items.length < 2;
  q<HTMLButtonElement>('[data-dt-act="prev"]').hidden = single;
  q<HTMLButtonElement>('[data-dt-act="next"]').hidden = single;
  window.clearTimeout(liveTimer);
  live.textContent = ''; // cleared first, so the same figure (a one-figure page, Home twice) is said again
  const text = tpl('tLive', { i: idx + 1, n: items.length });
  liveTimer = window.setTimeout(() => { live.textContent = text; }, 120);
}

// ────────────────────────────── open / close ──────────────────────────────

export function open(el: Element, from?: HTMLElement | null): void {
  cssReady.then(() => openStyled(el, from));
}

function openStyled(el: Element, from?: HTMLElement | null): void {
  if (!dlg) return;
  const { list, at } = collect(el);
  if (!list.length) return;
  items = list;
  trigger = from ?? null;
  if (!dlg.open) dlg.showModal();
  setHold(true);
  show(at);
  q<HTMLButtonElement>('[data-dt-act="close"]').focus({ preventScroll: true });
}

function close(): void {
  if (dlg?.open) dlg.close();
}

dlg?.addEventListener('close', () => {
  clearMedia();
  window.clearTimeout(liveTimer);
  live.textContent = '';
  setHold(false);
  const plate = items[idx]?.plate;
  items = [];
  if (pz) { pz.zoom(fit, { animate: false, force: true }); pz.pan(0, 0, { animate: false, force: true }); onZoom(); }
  const back = trigger && trigger.isConnected && trigger.getClientRects().length ? trigger
    : plate?.querySelector<HTMLElement>('.plate__open[data-enlarge]') ?? null;
  back?.focus({ preventScroll: true });
  trigger = null;
});

// ────────────────────────────── input ──────────────────────────────

dlg?.addEventListener('click', (e) => {
  const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-dt-act]') : null;
  if (!b) return;
  switch (b.dataset.dtAct) {
    case 'close': close(); break;
    case 'prev': show(idx - 1); break;
    case 'next': show(idx + 1); break;
    case 'toggle': toggleMedia(); break;
  }
});

// a click (not a drag) on the file toggles fit ↔ 1:1 at the pointer; beside it, at fit, it closes
let down = { x: 0, y: 0 };
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('click', (e) => {
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return; // a pan or a swipe, not a click
  if (zoomed()) { zoomTo(fit, undefined, motionOK()); return; }
  if (!onFile(e.clientX, e.clientY)) { close(); return; }
  if (fit < 0.999) zoomTo(1, { clientX: e.clientX, clientY: e.clientY }, motionOK());
});

// the cursor says what a click will do: zoom in on the file, zoom out when zoomed (a drag pans)
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') canvas.toggleAttribute('data-over-file', onFile(e.clientX, e.clientY));
});

// zoomed, the wheel (or a trackpad) pans; a pinch (ctrl + wheel) zooms between fit and 1:1
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!pz) return;
  if (e.ctrlKey) { pz.zoomWithWheel(e); if (!zoomed()) pz.pan(0, 0, { force: true }); return; }
  if (zoomed()) panBy(-e.deltaX, -e.deltaY);
}, { passive: false });

// a horizontal swipe at fit steps (panzoom pans only when zoomed)
let sx = 0, sy = 0, st = 0, pid = -1;
canvas.addEventListener('pointerdown', (e) => { if (zoomed() || e.pointerType === 'mouse') return; sx = e.clientX; sy = e.clientY; st = performance.now(); pid = e.pointerId; });
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId !== pid) return;
  pid = -1;
  const dx = e.clientX - sx, dy = e.clientY - sy;
  if (!zoomed() && items.length > 1 && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4 && performance.now() - st < 600) {
    show(idx + (dx < 0 ? 1 : -1));
  }
});

dlg?.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const onButton = (e.target as HTMLElement).closest('button, a[href]') != null;
  const step = Math.round(dlg.clientWidth * 0.1);
  switch (e.key) {
    case 'ArrowRight': e.preventDefault(); if (zoomed()) panBy(-step, 0); else show(idx + 1); break;
    case 'ArrowLeft': e.preventDefault(); if (zoomed()) panBy(step, 0); else show(idx - 1); break;
    case 'ArrowUp': if (zoomed()) { e.preventDefault(); panBy(0, step); } break;
    case 'ArrowDown': if (zoomed()) { e.preventDefault(); panBy(0, -step); } break;
    case '+': case '=': case '1': e.preventDefault(); if (fit < 0.999) zoomTo(1); break;
    case '-': case '_': case '0': e.preventDefault(); zoomTo(fit); break;
    case 'Home': e.preventDefault(); show(0); break;
    case 'End': e.preventDefault(); show(items.length - 1); break;
    case ' ': if (!onButton && items[idx]?.kind !== 'image') { e.preventDefault(); toggleMedia(); } break;
  }
});

/** The window changes size: at fit the figure re-fits; zoomed, the reader's scale and pan are kept. */
if (dlg) new ResizeObserver(() => { const item = items[idx]; if (dlg.open && item) layout(item, true); }).observe(dlg);
