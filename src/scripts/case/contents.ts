/**
 * contents.ts · v2 (SPEC-V2 §5.2; WP3). The contents list's rules, at ≥ 1280 px only (below that the list is
 * display:none and nothing here runs):
 *
 *   shown      once the cover has fully scrolled past, and until the Next block enters the viewport;
 *   hidden     at once whenever a wide block (`.chapter > .is-wide`: wide media, features, runs, stories, splits, tabs,
 *              …) intersects the list's own vertical band — an IntersectionObserver whose root margin is that band
 *              (8 px of air above and below), rebuilt when the viewport changes — so it never overlaps her content;
 *   steady     once hidden, it comes back only with clear space around its band: RELEASE (12 % of the viewport) behind
 *              it, where the reader is coming from, and AHEAD (30 %) in the direction they are scrolling. So it never
 *              flaps when the reader nudges back and forth at an edge, and once back it stays for at least AHEAD of
 *              scrolling: a gap between two wide blocks too short for that leaves it quiet instead of flashing it.
 *              The cover (its bottom against the viewport's top) and Next (its top against the viewport's bottom)
 *              take the same clearances;
 *   at rest    and whenever the reader pauses (no scroll for REST ms) with its band clear, it comes back whatever the
 *              clearance, so every stretch of text between her wide blocks gets it while it is being read;
 *   current    aria-current="location" on the last chapter whose top has passed 40 % of the viewport height.
 *
 * The list fades (opacity, --dur) and turns visibility:hidden after the fade (CSS: `.contents.is-on`). A jump from the
 * list moves focus to the chapter's label (h2[tabindex=-1]) without a second scroll, so the reader's place and focus
 * agree.
 */
import { rafThrottle } from '../core/dom';

const MQ = '(min-width: 1280px)';
const AIR = 8;
/** the clearance a hidden list needs before it comes back, as a share of the viewport height: behind its band … */
const RELEASE = 0.12;
/** … and ahead of it, in the scroll direction (so a stretch it is shown for is never shorter than this) */
const AHEAD = 0.3;
/** a pause in scrolling this long (ms) counts as reading: the list may come back with only its band clear */
const REST = 400;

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
  const nearDown = new Set<Element>(); // wide blocks within RELEASE above / AHEAD below the band
  const nearUp = new Set<Element>(); // wide blocks within AHEAD above / RELEASE below the band
  let observers: IntersectionObserver[] = [];
  let release = 0; // RELEASE and AHEAD in px for the current viewport
  let ahead = 0;
  let lastY = scrollY;
  let down = true; // the reader's last scroll direction (a fresh page reads downwards)
  let resting = true; // no scroll for REST ms
  let restTimer = 0;
  let current = -1;

  const render = (): void => {
    if (!mq.matches) return;
    const vh = innerHeight;
    const y = scrollY;
    if (y !== lastY) { down = y > lastY; lastY = y; }
    const coverBottom = cover ? cover.getBoundingClientRect().bottom : -Infinity;
    const nextTop = next ? next.getBoundingClientRect().top : Infinity;
    const on = nav.classList.contains('is-on');
    // hide as soon as the band is touched, the cover is back in view, or Next enters
    const stay = coverBottom <= 0 && nextTop >= vh && blocked.size === 0;
    // come back only with clear space: RELEASE behind the band, AHEAD of it
    const [above, below] = down ? [release, ahead] : [ahead, release];
    const clear = (down ? nearDown : nearUp).size === 0 && coverBottom <= -above && nextTop >= vh + below;
    nav.classList.toggle('is-on', stay && (on || clear || resting));
    let cur = -1;
    chapters.forEach((c, i) => { if (c && c.getBoundingClientRect().top <= vh * 0.4) cur = i; });
    if (cur !== current) {
      current = cur;
      links.forEach((a, i) => (i === cur ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
    }
  };
  const update = rafThrottle(render);

  /** observe the wide blocks against the list's band, [its top − AIR, its bottom + AIR] of the viewport, and against
   * the band widened by the clearances for either scroll direction */
  const watch = (): void => {
    for (const o of observers) o.disconnect();
    observers = [];
    blocked.clear();
    nearDown.clear();
    nearUp.clear();
    if (!mq.matches) { nav.classList.remove('is-on'); return; }
    const r = nav.getBoundingClientRect();
    const top = Math.max(0, Math.floor(r.top) - AIR);
    const bottom = Math.max(0, Math.floor(innerHeight - r.bottom) - AIR);
    release = Math.round(innerHeight * RELEASE);
    ahead = Math.round(innerHeight * AHEAD);
    const observe = (set: Set<Element>, up: number, dn: number): void => {
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) (e.isIntersecting ? set.add(e.target) : set.delete(e.target));
        update();
      }, { rootMargin: `${up - top}px 0px ${dn - bottom}px 0px`, threshold: 0 });
      for (const w of wide) io.observe(w);
      observers.push(io);
    };
    observe(blocked, 0, 0);
    observe(nearDown, release, ahead);
    observe(nearUp, ahead, release);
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

  addEventListener('scroll', () => {
    resting = false;
    clearTimeout(restTimer);
    restTimer = window.setTimeout(() => { resting = true; update(); }, REST);
    update();
  }, { passive: true });
  addEventListener('resize', rafThrottle(watch), { passive: true });
  mq.addEventListener('change', watch);
  watch();
}
