/**
 * contents.ts · v2 (SPEC-V2 §5.2; WP3). The contents list's three rules, at ≥ 1280 px only (below that the list is
 * display:none and nothing here runs):
 *
 *   shown      once the cover has fully scrolled past, and until the Next block enters the viewport;
 *   hidden     whenever a wide block (`.chapter > .is-wide`: wide media, features, runs, stories, splits, tabs, …)
 *              intersects the list's own vertical band — an IntersectionObserver whose root margin is that band
 *              (8 px of air above and below), rebuilt when the viewport changes — so it never overlaps her content;
 *   current    aria-current="location" on the last chapter whose top has passed 40 % of the viewport height.
 *
 * The list fades (opacity, --dur) and turns visibility:hidden after the fade (CSS: `.contents.is-on`). A jump from the
 * list moves focus to the chapter's label (h2[tabindex=-1]) without a second scroll, so the reader's place and focus
 * agree.
 */
import { rafThrottle } from '../core/dom';

const MQ = '(min-width: 1280px)';
const AIR = 8;

export function initContents(): void {
  const nav = document.querySelector<HTMLElement>('[data-contents]');
  if (!nav || typeof IntersectionObserver !== 'function') return;
  const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[data-contents-for]'));
  const chapters = links.map((a) => document.getElementById(a.dataset.contentsFor ?? ''));
  const cover = document.querySelector<HTMLElement>('[data-case-head] [data-case-cover]');
  const next = document.querySelector<HTMLElement>('[data-next]');
  const wide = Array.from(document.querySelectorAll<HTMLElement>('main section.chapter > .is-wide'));
  const mq = matchMedia(MQ);
  const blocked = new Set<Element>();
  let io: IntersectionObserver | null = null;
  let current = -1;

  const render = (): void => {
    if (!mq.matches) return;
    const vh = innerHeight;
    const past = cover ? cover.getBoundingClientRect().bottom <= 0 : true;
    const before = next ? next.getBoundingClientRect().top >= vh : true;
    nav.classList.toggle('is-on', past && before && blocked.size === 0);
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
    io = null;
    blocked.clear();
    if (!mq.matches) { nav.classList.remove('is-on'); return; }
    const r = nav.getBoundingClientRect();
    const top = Math.max(0, Math.floor(r.top) - AIR);
    const bottom = Math.max(0, Math.floor(innerHeight - r.bottom) - AIR);
    io = new IntersectionObserver((entries) => {
      for (const e of entries) (e.isIntersecting ? blocked.add(e.target) : blocked.delete(e.target));
      update();
    }, { rootMargin: `-${top}px 0px -${bottom}px 0px`, threshold: 0 });
    for (const w of wide) io.observe(w);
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
