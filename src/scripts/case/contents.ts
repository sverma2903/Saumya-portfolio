/**
 * contents.ts · v2 (SPEC-V2 §5.2; WP3). The contents list's three rules, at ≥ 1280 px only (below that the list is
 * display:none and nothing here runs):
 *
 *   shown      once the cover has fully scrolled past, and until the Next block enters the viewport;
 *   hidden     whenever a wide block (`.chapter > .is-wide`: wide media, features, runs, stories, splits, tabs, …)
 *              intersects the list's own vertical band — an IntersectionObserver whose root margin is that band
 *              (8 px of air above and below), rebuilt when the viewport changes — so it never overlaps her content;
 *   steady     once hidden, it comes back only when no wide block is within 40 % of the viewport of that band
 *              (a second observer on the band widened by NEAR) and Next is at least that far below the viewport, so
 *              a short gap between two wide blocks (or just before Next) never flashes it on and off: it stays quiet
 *              there, and hides immediately when a wide block reaches the band or Next enters;
 *   current    aria-current="location" on the last chapter whose top has passed 40 % of the viewport height.
 *
 * The list fades (opacity, --dur) and turns visibility:hidden after the fade (CSS: `.contents.is-on`). A jump from the
 * list moves focus to the chapter's label (h2[tabindex=-1]) without a second scroll, so the reader's place and focus
 * agree.
 */
import { rafThrottle } from '../core/dom';

const MQ = '(min-width: 1280px)';
const AIR = 8;
/** the clearance a hidden list needs above and below its band before it comes back, as a share of the viewport */
const NEAR = 0.4;

export function initContents(): void {
  const nav = document.querySelector<HTMLElement>('[data-contents]');
  if (!nav || typeof IntersectionObserver !== 'function') return;
  const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[data-contents-for]'));
  const chapters = links.map((a) => document.getElementById(a.dataset.contentsFor ?? ''));
  const cover = document.querySelector<HTMLElement>('[data-case-head] [data-case-cover]');
  const next = document.querySelector<HTMLElement>('[data-next]');
  const wide = Array.from(document.querySelectorAll<HTMLElement>('main section.chapter > .is-wide'));
  const mq = matchMedia(MQ);
  const blocked = new Set<Element>(); // wide blocks in the band: hide now
  const near = new Set<Element>(); // wide blocks within NEAR of the band: do not come back yet
  let io: IntersectionObserver | null = null;
  let ioNear: IntersectionObserver | null = null;
  let d = 0; // NEAR in px for the current viewport
  let current = -1;

  const render = (): void => {
    if (!mq.matches) return;
    const vh = innerHeight;
    const past = cover ? cover.getBoundingClientRect().bottom <= 0 : true;
    const nextTop = next ? next.getBoundingClientRect().top : Infinity;
    const on = nav.classList.contains('is-on');
    // hysteresis: hide as soon as the band is touched (or Next enters); show again only with clear space around it
    const stay = past && nextTop >= vh && blocked.size === 0;
    nav.classList.toggle('is-on', stay && (on || (near.size === 0 && nextTop >= vh + d)));
    let cur = -1;
    chapters.forEach((c, i) => { if (c && c.getBoundingClientRect().top <= vh * 0.4) cur = i; });
    if (cur !== current) {
      current = cur;
      links.forEach((a, i) => (i === cur ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
    }
  };
  const update = rafThrottle(render);

  /** observe the wide blocks against the list's band: [its top − AIR, its bottom + AIR] of the viewport */
  const watch = (): void => {
    io?.disconnect();
    ioNear?.disconnect();
    io = ioNear = null;
    blocked.clear();
    near.clear();
    if (!mq.matches) { nav.classList.remove('is-on'); return; }
    const r = nav.getBoundingClientRect();
    const top = Math.max(0, Math.floor(r.top) - AIR);
    const bottom = Math.max(0, Math.floor(innerHeight - r.bottom) - AIR);
    d = Math.round(innerHeight * NEAR);
    const into = (set: Set<Element>) => (entries: IntersectionObserverEntry[]) => {
      for (const e of entries) (e.isIntersecting ? set.add(e.target) : set.delete(e.target));
      update();
    };
    io = new IntersectionObserver(into(blocked), { rootMargin: `-${top}px 0px -${bottom}px 0px`, threshold: 0 });
    ioNear = new IntersectionObserver(into(near), { rootMargin: `${d - top}px 0px ${d - bottom}px 0px`, threshold: 0 });
    for (const w of wide) { io.observe(w); ioNear.observe(w); }
    update();
  };

  for (const a of links) {
    a.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const label = document.getElementById(`${a.dataset.contentsFor}-h`);
      // after the browser's own jump (the hash and the scroll stay native): focus follows, without a second scroll
      if (label) requestAnimationFrame(() => label.focus({ preventScroll: true }));
    });
  }

  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', rafThrottle(watch), { passive: true });
  mq.addEventListener('change', watch);
  watch();
}
