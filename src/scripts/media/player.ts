/**
 * player.ts · WP4 (SPEC-V2 §6 `feature` run, player — PFF Highlights).
 *   ≥ 1024: the WAI-ARIA tabs pattern (vertical, automatic activation; arrows, Home, End). Plays only while ≥ 35 % of
 *           the player is visible. Auto-advance runs once through (video `ended`, or the GIF's known length) and stops
 *           after the last step; selecting a step turns it off, and the selected step then loops (WCAG 2.2.2).
 *   < 1024: stacked; only the most visible step (≥ 35 %) plays, muted, with Pause.
 *   Motion off: nothing autoplays or advances; videos wait on their first frame, the GIF on its poster. Selecting a
 *           step (a click, or the arrows' automatic activation) only shows that step's first frame or poster: motion
 *           starts only from its ▶ (SPEC-V2 §2.5).
 *   Timing: the GIF step advances after its own length (Plate's data-secs: staging gif.secs), a video on `ended`.
 *   Memory: only the selected step's media is mounted (desktop); within 1.5 viewports a video shows its first frame
 *   and the GIF's bytes are fetched ahead; beyond 3 viewports every source is removed (the GIF manager's rule).
 *   One download per file (polish r1): a FINISHED warm-up is mounted through an object URL and its poster decoded
 *   from it (media/bytes.ts); an unfinished one is cancelled at Play and the <img> takes the file itself, so her
 *   frames paint as they stream (review r2) instead of a blank panel until the last byte.
 *   Save-Data (html[data-save]): no warm-up, no video priming, no autoplay, no poster decode; an explicit Play still
 *   loads the original (a selected tab shows a video's first frame). No warm-up either on a 3g-or-slower link.
 */
import { $$, motionOK, ready, saveData, slowLink } from '../core/dom';
import { observe, viewportMargin } from '../core/io';
import { on as onPref } from '../core/prefs';
import { isMoving, setState, type MediaState } from './state';
import { freezePlate, pausePlate, posterPlate } from './gif';
import { isHeld, onHold } from './hold';
import { load, release, settledUrl } from './bytes';

const wide = matchMedia('(min-width: 1024px)');
const TH = [0, 0.35, 0.5, 0.75, 1];

function wire(root: HTMLElement): void {
  if (root.dataset.wired) return;
  root.dataset.wired = '';
  const tabsEl = root.querySelector<HTMLElement>('[data-player-tabs]');
  const tabs = $$<HTMLElement>('[data-player-tab]', root);
  const panels = $$<HTMLElement>('[data-player-panel]', root);
  const plates = panels.map((p) => p.querySelector<HTMLElement>('[data-plate]')!);
  if (!tabsEl || tabs.length !== panels.length) return;
  const tabsBox: HTMLElement = tabsEl;
  const vids = plates.map((p) => p.querySelector<HTMLVideoElement>('video[data-vid]'));
  const gifs = plates.map((p) => p.querySelector<HTMLImageElement>('img[data-gif]'));
  const secs = plates.map((p) => Number(p.dataset.secs) || 20);
  const ratios = panels.map(() => 0);
  const isNear = panels.map(() => false);
  let active = 0, auto = true, chosen = false, desktop = false, visible = false, timer = 0, printing = false;
  const userPaused = new Set<number>();
  /** steps whose ▶ the reader pressed: the only way a step moves while autoplay is off (reduced motion, Save-Data) */
  const userPlayed = new Set<number>();
  /** per step: the pending GIF mount (a newer play() or a stop() supersedes it before its bytes arrive) */
  const pending = panels.map(() => 0);
  let seq = 0;
  /** autoplay (not a reader's Play): Motion on and no Save-Data */
  const autoOK = () => motionOK() && !saveData();

  const srcOf = (i: number) => (vids[i]?.dataset.src ?? gifs[i]?.dataset.src ?? '').replace(/#t=[\d.]+$/, '');

  /** pause step i (a GIF freezes, then shows its poster); `park` removes its source altogether */
  function stop(i: number, park = false) {
    const v = vids[i], g = gifs[i];
    clearTimeout(timer);
    pending[i] = 0;
    if (v) {
      v.pause();
      if (park && v.getAttribute('src')) { v.removeAttribute('src'); v.load(); setState(plates[i], 'idle'); }
      else if (isMoving(plates[i]) && plates[i].dataset.state !== 'playing') setState(plates[i], (plates[i].dataset.state as MediaState) ?? 'idle');
    }
    if (g && park) {
      if (g.getAttribute('src')) g.removeAttribute('src');
      // the bytes go too (a finished download is in the HTTP cache, so coming back costs no network)
      release(srcOf(i));
      warmed.delete(i);
      if (plates[i].dataset.state !== 'paused') setState(plates[i], 'idle');
      else if (isMoving(plates[i])) setState(plates[i], 'paused');
    } else if (g && g.getAttribute('src')) {
      pausePlate(plates[i]);
      setState(plates[i], 'paused');
    } else if (g && isMoving(plates[i])) {
      // its mount was still on its way (bytes not here yet): it stays on its poster, or its ground
      setState(plates[i], plates[i].dataset.state === 'paused' ? 'paused' : 'idle');
    }
  }

  /** what a step shows while it may not play: a video its first frame, the GIF its poster */
  function rest(i: number) {
    if (!gifs[i]) { prime(i); return; }
    if (gifs[i]!.getAttribute('src')) { stop(i); return; }
    if (plates[i].dataset.state !== 'paused') setState(plates[i], 'paused');
    void posterPlate(plates[i]);
  }

  /** within 1.5 viewports: a video's first frame; the GIF's bytes fetched ahead (or its poster, if it may not play) */
  const warmed = new Set<number>();
  function near(i: number) {
    if (vids[i]) { if (!saveData()) prime(i); return; }
    if (!gifs[i] || gifs[i]!.getAttribute('src')) return;
    if (autoOK() && !userPaused.has(i)) {
      // the one download of this file (bytes.ts): play() and the poster use these same bytes
      if (!warmed.has(i) && !slowLink()) { warmed.add(i); void load(srcOf(i)); }
    } else rest(i);
  }

  /** first frame for videos (#t), mounted GIFs; nothing plays yet */
  function prime(i: number) {
    const v = vids[i];
    if (v && !v.getAttribute('src')) { v.preload = 'metadata'; v.src = `${srcOf(i)}#t=0.001`; setState(plates[i], 'loading'); }
  }

  function play(i: number, fromStart = false) {
    const v = vids[i], g = gifs[i];
    const loop = chosen || !desktop;
    if (v) {
      prime(i);
      setState(plates[i], (plates[i].dataset.state as MediaState) ?? 'loading', true); // on its way: Pause
      v.muted = true;
      v.loop = loop;
      if (fromStart) v.currentTime = 0;
      v.play().catch(() => {});
      return;
    }
    if (g) {
      if (fromStart && g.getAttribute('src')) { freezePlate(plates[i]); g.removeAttribute('src'); }
      const cv = plates[i].querySelector<HTMLCanvasElement>('canvas.plate__poster');
      const start = async () => {
        if (!g.getAttribute('src')) return;
        await (g.decode ? g.decode() : Promise.resolve()).catch(() => {}); // the first frame is ready to paint
        if (!g.getAttribute('src')) return;
        if (cv) cv.hidden = true; // the poster stays up until the GIF is ready to take over
        setState(plates[i], 'playing');
        clearTimeout(timer);
        if (desktop && auto && !chosen && i < tabs.length - 1) timer = window.setTimeout(() => advance(i), secs[i] * 1000);
      };
      if (g.getAttribute('src') && g.complete) void start();
      else {
        const st = plates[i].dataset.state;
        setState(plates[i], st === 'paused' || st === 'playing' ? st : 'loading', true); // on its way: Pause
        g.addEventListener('load', () => void start(), { once: true });
        // a finished warm-up is mounted from its bytes (no second request); an unfinished one is cancelled and the
        // <img> takes the file itself at once, so its frames paint as they arrive (never a blank box until the last byte)
        const token = (pending[i] = ++seq);
        const src = srcOf(i);
        const url = settledUrl(src);
        if (!url) release(src);
        requestAnimationFrame(() => { if (pending[i] === token) g.src = url ?? src; });
      }
    }
  }

  function advance(from: number) {
    if (!auto || chosen || from !== active) return;
    if (from >= tabs.length - 1) { auto = false; return; } // once through: stop after the last step
    select(from + 1, false);
  }

  // a selection plays its step where autoplay is allowed; under reduced motion or Save-Data only the step's own ▶ does
  const mayPlay = (i: number) => !isHeld() && visible && !userPaused.has(i) && (autoOK() || userPlayed.has(i));

  function select(i: number, byUser: boolean) {
    if (byUser) { chosen = true; auto = false; userPaused.delete(i); }
    const prev = active;
    active = i;
    for (const [k, t] of tabs.entries()) {
      const on = k === i;
      t.toggleAttribute('aria-current', false);
      if (desktop) {
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        panels[k].hidden = !on;
      }
    }
    if (prev !== i) stop(prev, true);
    if (mayPlay(i)) play(i, !byUser || prev !== i);
    else if (isNear[i]) rest(i);
  }

  function mode() {
    if (printing) return;
    desktop = wide.matches;
    if (desktop) {
      tabsBox.setAttribute('role', 'tablist');
      tabsBox.setAttribute('aria-orientation', 'vertical');
      if (tabsBox.dataset.labelledby && document.getElementById(tabsBox.dataset.labelledby)) tabsBox.setAttribute('aria-labelledby', tabsBox.dataset.labelledby);
      for (const [k, t] of tabs.entries()) {
        t.setAttribute('role', 'tab');
        t.setAttribute('aria-controls', panels[k].id);
        panels[k].setAttribute('role', 'tabpanel');
        panels[k].setAttribute('aria-labelledby', t.id);
      }
      select(active, false);
    } else {
      tabsBox.removeAttribute('role'); tabsBox.removeAttribute('aria-orientation'); tabsBox.removeAttribute('aria-labelledby');
      for (const [k, t] of tabs.entries()) {
        for (const a of ['role', 'aria-controls', 'aria-selected', 'tabindex']) t.removeAttribute(a);
        panels[k].hidden = false;
        panels[k].removeAttribute('role'); panels[k].removeAttribute('aria-labelledby');
      }
      stackedPlay();
    }
  }

  /** stacked: only the most visible step plays */
  function stackedPlay() {
    if (desktop || isHeld() || printing) return;
    let best = -1;
    for (const [k, r] of ratios.entries()) if (r >= 0.35 && (best < 0 || r > ratios[best])) best = k;
    for (const k of panels.keys()) if (k !== best) stop(k);
    if (best >= 0) {
      active = best;
      if (!userPaused.has(best) && (autoOK() || userPlayed.has(best))) { if (plates[best].dataset.state !== 'playing') play(best); }
      else rest(best);
    }
  }

  // ── events ──
  for (const [k, v] of vids.entries()) {
    if (!v) continue;
    v.addEventListener('loadeddata', () => { if (plates[k].dataset.state === 'loading') setState(plates[k], v.paused ? 'ready' : 'playing'); });
    v.addEventListener('playing', () => setState(plates[k], 'playing'));
    v.addEventListener('pause', () => { if (v.getAttribute('src') && !v.ended) setState(plates[k], 'paused'); });
    v.addEventListener('ended', () => { setState(plates[k], 'paused'); if (desktop) advance(k); });
  }
  tabs.forEach((t, k) => t.addEventListener('click', () => { if (desktop) select(k, true); }));
  tabsBox.addEventListener('keydown', (e) => {
    if (!desktop) return;
    const n = tabs.length;
    let to = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') to = (active + 1) % n;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') to = (active - 1 + n) % n;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = n - 1;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(active, true); return; }
    if (to < 0) return;
    e.preventDefault();
    select(to, true);
    tabs[to].focus();
  });
  // the one pause button of each panel (the capture itself opens the lightbox: plates.ts)
  root.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-mc-pause]') : null;
    if (!b) return;
    const k = panels.findIndex((p) => p.contains(b));
    if (k < 0) return;
    if (desktop && k !== active) select(k, true);
    // the button does what it says: Pause while the step plays or is on its way to (state.ts `moving`)
    if (isMoving(plates[k])) { userPaused.add(k); userPlayed.delete(k); stop(k); if (desktop) auto = false; }
    else { userPaused.delete(k); userPlayed.add(k); if (desktop) { chosen = true; auto = false; } play(k); }
  });

  observe(root, (en) => {
    visible = en.isIntersecting && en.intersectionRatio >= 0.35;
    if (!desktop || printing) return;
    if (!visible) { stop(active); return; }
    if (mayPlay(active)) { if (plates[active].dataset.state !== 'playing') play(active); }
    else rest(active);
  }, { threshold: [0, 0.35] });
  for (const [k, p] of panels.entries()) {
    observe(p, (en) => { ratios[k] = en.isIntersecting ? en.intersectionRatio : 0; stackedPlay(); }, { threshold: TH });
    // a hidden (unselected) panel never intersects: it is parked already, and near() skips it
    observe(p, (en) => { isNear[k] = en.isIntersecting; if (en.isIntersecting && !p.hidden) near(k); }, { rootMargin: viewportMargin(1.5) });
    observe(p, (en) => { if (!en.isIntersecting && !printing) stop(k, true); }, { rootMargin: viewportMargin(3) });
  }

  // the lightbox is open over the page: stand down (the reader's choices are kept), resume on close
  onHold((held) => {
    if (held) { for (const k of panels.keys()) if (plates[k].dataset.state === 'playing' || plates[k].dataset.state === 'loading') stop(k); return; }
    if (!desktop) { stackedPlay(); return; }
    if (mayPlay(active)) play(active);
  });
  // print: every step prints, each with a frame of its file (the sheet is narrower than 1024: the stacked layout, and
  // WalkthroughPlayer's print rule shows the panels the tabs had hidden); what was attached only for print goes after
  const forPrint: (HTMLImageElement | HTMLVideoElement)[] = [];
  addEventListener('beforeprint', () => {
    printing = true; // the print layout's width never re-lays the player out (nor stops what is attached for it)
    for (const k of panels.keys()) {
      const m = vids[k] ?? gifs[k];
      if (!m || m.getAttribute('src')) continue;
      if (m instanceof HTMLVideoElement) { m.preload = 'auto'; m.src = `${srcOf(k)}#t=0.001`; } else m.src = srcOf(k);
      forPrint.push(m);
    }
  });
  addEventListener('afterprint', () => {
    printing = false;
    for (const m of forPrint.splice(0)) {
      const k = panels.findIndex((p) => p.contains(m));
      if (k === active && plates[k].dataset.state === 'playing') continue;
      m.removeAttribute('src');
      if (m instanceof HTMLVideoElement) m.load();
    }
    if (desktop !== wide.matches) mode();
  });

  wide.addEventListener('change', mode);
  onPref('motion', () => {
    userPlayed.clear(); // a change of the OS setting is a fresh, site-wide choice
    if (!motionOK()) { for (const k of panels.keys()) if (plates[k].dataset.state === 'playing' || plates[k].dataset.state === 'loading') stop(k); }
    else if (desktop) { if (visible) select(active, false); }
    else stackedPlay();
  });
  mode();
}

ready(() => { for (const p of $$<HTMLElement>('[data-player]')) wire(p); });
