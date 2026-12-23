/**
 * detail.ts · WP4 (SPEC-V2 §6.2). The lightbox — loaded on first use (with @panzoom/panzoom and styles/detail.css).
 *
 *   open(el, trigger)  el = a [data-plate] (any figure) or another package's element (its first img/video). Prev/Next
 *                      step through every enlargeable figure on the page, in DOM order.
 *   stage              her ORIGINAL file (the same URL): an <img> (GIFs animate; paused, a GIF shows its poster frame,
 *                      decoded at native size), or a <video> (muted loop; the narrated one waits for its ▶ and plays
 *                      with sound). One pause button on a GIF or video, at the file's bottom-right.
 *   layout             the file and its caption form one group, centred: the file at fit (≤ 92vw × 86vh, never above
 *                      1:1), her caption (or the figure's context) 12 px under it at 15 px ink-2
 *   zoom               a click (or tap) on the file toggles fit ↔ 1:1 at the pointer; zoomed, a drag (or the wheel, or
 *                      the arrow keys) pans; a click beside the file at fit closes. Pinch on touch. No buttons, readout
 *                      or speed control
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
}

const dlg = document.querySelector<HTMLDialogElement>('dialog.detail');
const q = <T extends Element = HTMLElement>(s: string): T => dlg!.querySelector<T>(s)!;

let items: Item[] = [];
let idx = 0;
let trigger: HTMLElement | null = null;
let pz: PanzoomObject | null = null;
let fit = 1;
let loadToken = 0;

const canvas = q('[data-dt-canvas]');
const box = q('[data-dt-item]');
const img = q<HTMLImageElement>('[data-dt-img]');
const vid = q<HTMLVideoElement>('[data-dt-video]');
const poster = q<HTMLCanvasElement>('[data-dt-poster]');
const capEl = q('[data-dt-cap]');
const mc = q('[data-dt-mc]');
const toggleBtn = q<HTMLButtonElement>('[data-dt-act="toggle"]');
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
      if (capSrc) { const f = document.createDocumentFragment(); for (const n of capSrc.childNodes) f.append(n.cloneNode(true)); return f; }
      return tplCap ? tplCap.content.cloneNode(true) : null;
    },
    context: contextOf(plate.querySelector('.plate__open[data-enlarge]')?.getAttribute('aria-label') ?? ''),
    poster: Number(plate.querySelector<HTMLElement>('img[data-gif]')?.dataset.poster ?? 0),
    sound: !!plate.querySelector('[data-mc-sound]'),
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
  const phone = vw < 768;
  const top = phone ? 64 : 72;        // clear of the 44 px close button
  const bottom = phone ? 76 : 40;     // phones: the ‹ › row at the foot
  const side = phone ? 16 : 80;       // desktop: clear of the ‹ › at the sides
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
  mc.style.left = `${(vw + iw) / 2 - 12 - 36}px`;
  mc.style.top = `${y + ih - 12 - 36}px`;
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

function setMedia(state: 'loading' | 'ready' | 'playing' | 'paused'): void {
  box.dataset.state = state;
  mc.toggleAttribute('data-playing', state === 'playing');
  toggleBtn.setAttribute('aria-label', (state === 'playing' ? toggleBtn.dataset.labelPause : toggleBtn.dataset.labelPlay) ?? '');
}

function clearMedia(): void {
  loadToken++;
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
  setMedia('loading');
  mc.hidden = item.kind === 'image';
  if (item.kind === 'video') {
    vid.hidden = false;
    vid.muted = !item.sound;
    vid.loop = !item.sound;
    // the narrated video (38 MB, remote) waits on its first frame: its sound is the point, so it never starts by itself
    vid.preload = item.sound ? 'metadata' : 'auto';
    vid.src = item.sound ? `${item.src}#t=0.001` : item.src;
    vid.setAttribute('aria-label', item.alt);
    vid.addEventListener('loadeddata', () => {
      if (token !== loadToken) return;
      setMedia('paused');
      if (motionOK() && !item.sound) vid.play().catch(() => {});
    }, { once: true });
    return;
  }
  img.alt = item.alt;
  img.setAttribute('width', String(item.w));
  img.setAttribute('height', String(item.h));
  // reduced motion: a GIF opens on its poster frame, never on its motion
  if (item.kind === 'gif' && !motionOK()) { pauseGif(item, token); return; }
  const reveal = () => {
    if (token !== loadToken) return;
    img.hidden = false;
    setMedia(item.kind === 'gif' ? 'playing' : 'ready');
  };
  img.src = item.src;
  if (img.complete && img.naturalWidth) reveal();
  else img.decode().then(reveal, () => img.addEventListener('load', reveal, { once: true }));
}

function pauseGif(item: Item, token = loadToken): void {
  setMedia('paused');
  decodePoster(item.src, item.poster, poster, item.w, item.w / item.h).then((ok) => {
    if (token !== loadToken) return;
    if (ok) { poster.hidden = false; img.removeAttribute('src'); img.hidden = true; return; }
    // no decoder at all: the file's first frame, as the browser hands it over
    if (!img.getAttribute('src')) img.src = item.src;
    img.hidden = false;
  });
}

function toggleMedia(): void {
  const item = items[idx];
  if (!item) return;
  if (item.kind === 'video') {
    if (vid.paused) {
      if (item.sound) { vid.preload = 'auto'; vid.muted = false; }
      vid.play().catch(() => {});
    } else vid.pause();
    return;
  }
  if (item.kind === 'gif') {
    if (box.dataset.state === 'playing') pauseGif(item);
    else { poster.hidden = true; img.hidden = false; img.src = item.src; setMedia('playing'); }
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
