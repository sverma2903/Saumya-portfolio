/**
 * strip.ts · WP4 (SPEC-V2 §6 `media` wide). Pan strips (Strip.astro), while they scroll (below 768 px, or always for
 * the filmstrip): the region semantics, edge fades that follow the scroll position, and mouse drag-to-scroll.
 *
 * The media is its own trigger (button.plate__open inside the scrolling content): a pan never opens the lightbox, a
 * tap does, and the click that ends a mouse drag is swallowed. The strip's one tab stop is that trigger (arrow keys
 * scroll the window it sits in); only a strip without one makes the window itself focusable.
 */
import { $$, rafThrottle, ready } from '../core/dom';

const narrow = matchMedia('(max-width: 767.98px)');

function wire(strip: HTMLElement): void {
  const win = strip.querySelector<HTMLElement>('[data-strip-win]');
  if (!win || strip.dataset.wired) return;
  strip.dataset.wired = '';
  const all = strip.classList.contains('strip--all');

  const edges = rafThrottle(() => {
    const max = win.scrollWidth - win.clientWidth;
    strip.toggleAttribute('data-at-start', win.scrollLeft <= 1);
    strip.toggleAttribute('data-at-end', max <= 1 || win.scrollLeft >= max - 1);
  });
  const sync = () => {
    const on = all || narrow.matches;
    win.toggleAttribute('data-strip-on', on);
    const trigger = !!win.querySelector('.plate__open[data-enlarge]');
    if (on) {
      if (trigger) win.removeAttribute('tabindex'); else win.tabIndex = 0;
      win.setAttribute('role', 'region');
      if (win.dataset.label) win.setAttribute('aria-label', win.dataset.label);
    } else {
      win.removeAttribute('tabindex');
      win.removeAttribute('role');
      win.removeAttribute('aria-label');
    }
    edges();
  };
  // keyboard focus on an item of a scrolling row brings the whole item clear of the edge fades
  win.addEventListener('focusin', (e) => {
    if (!win.hasAttribute('data-strip-on') || all) return;
    const item = (e.target as Element).closest('.gallery__item') ?? (e.target as Element);
    const wr = win.getBoundingClientRect();
    const ir = item.getBoundingClientRect();
    if (ir.width >= wr.width) return; // an image strip's trigger is the whole image: the reader pans it with the arrows
    const fade = parseFloat(getComputedStyle(strip).getPropertyValue('--_fade')) || 24;
    if (ir.left < wr.left + fade) win.scrollLeft -= wr.left + fade - ir.left;
    else if (ir.right > wr.right - fade) win.scrollLeft += ir.right - (wr.right - fade);
  });
  win.addEventListener('scroll', edges, { passive: true });
  narrow.addEventListener('change', sync);
  addEventListener('resize', edges, { passive: true });
  sync();

  // a mouse can drag the image sideways (touch and trackpads scroll natively)
  let x0 = 0, s0 = 0, moved = 0, pid = -1;
  win.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !win.hasAttribute('data-strip-on')) return;
    x0 = e.clientX; s0 = win.scrollLeft; moved = 0; pid = e.pointerId;
  });
  win.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const dx = e.clientX - x0;
    moved = Math.max(moved, Math.abs(dx));
    if (moved > 4) {
      if (!win.hasAttribute('data-dragging')) { win.setAttribute('data-dragging', ''); win.setPointerCapture(pid); }
      win.scrollLeft = s0 - dx;
    }
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = -1;
    win.removeAttribute('data-dragging');
  };
  win.addEventListener('pointerup', end);
  win.addEventListener('pointercancel', end);
  // a drag is not a click on the media underneath
  win.addEventListener('click', (e) => { if (moved > 4) { e.stopPropagation(); e.preventDefault(); moved = 0; } }, true);
}

ready(() => { for (const s of $$<HTMLElement>('[data-strip]')) wire(s); });
