/**
 * plates.ts · WP4 (SPEC-V2 §6.3). The one media module every page with a Plate loads (Plate.astro's <script>;
 * deduped by Astro).
 *
 *   · the fade-in: a lazy still that is not decoded yet is held on its ground (view[data-state=loading]) and fades in
 *     over 150 ms once decoded; pixels already decoded never wait, and the page's LCP image is never held
 *   · hands every managed GIF/video plate to gif.ts / video.ts (plates hosted by a walkthrough are left to it)
 *   · the controls: Pause/Play, Mute, Teachable's ▶ — and the lightbox trigger (button.plate__open[data-enlarge]) →
 *     openDetail (detail-open.ts: the viewer and panzoom load on first use). One delegated click listener
 *   · a plate inside a link or button can't carry controls (no nested interactive elements), so it is marked
 *     data-still: its GIF shows its still frame and its video the first frame (WCAG 2.2.2)
 *   · print: every managed source is attached first, so a printout shows frames, never grounds (print.ts, loaded on
 *     every page, makes every lazy image eager)
 */
import { $$, ready } from '../core/dom';
import { openDetail } from './detail-open';
import { manageGif, toggleGif, isManagedGif, mountAllForPrint } from './gif';
import { manageVideo, toggleVideo, playWithSound, toggleMute, isManagedVideo, attachAllForPrint } from './video';
import { inInteractive, setState } from './state';

/** Hold a still that is still loading on its ground; fade it in once every layer is decoded (§6.3). */
function fadeIn(plate: HTMLElement): void {
  if (plate.dataset.priority === 'high') return; // the LCP never waits on a fade
  for (const host of plate.querySelectorAll<HTMLElement>('[data-ph-host]')) {
    const pending = [...host.querySelectorAll<HTMLImageElement>(':scope > img.plate__media')].filter((i) => !(i.complete && i.naturalWidth));
    if (!pending.length) continue;
    host.dataset.state = 'loading';
    let left = pending.length;
    const one = () => { if (--left === 0) host.dataset.state = 'ready'; };
    for (const img of pending) {
      img.addEventListener('load', () => { (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(one); }, { once: true });
      img.addEventListener('error', one, { once: true });
    }
  }
}

function init(root: ParentNode = document): void {
  for (const plate of $$<HTMLElement>('[data-plate]', root)) {
    if (plate.dataset.wired) continue;
    plate.dataset.wired = '';
    if (inInteractive(plate)) {
      for (const c of plate.querySelectorAll('[data-mc], [data-mc-sound], .plate__open')) c.remove();
      plate.dataset.still = '';
    }
    const kind = plate.dataset.kind;
    if (kind === 'image') { fadeIn(plate); continue; }
    if (plate.dataset.managed === 'host') continue; // a walkthrough drives this one
    const gif = plate.querySelector<HTMLImageElement>('img[data-gif]');
    if (gif) { manageGif(gif, plate); continue; }
    const vid = plate.querySelector<HTMLVideoElement>('video[data-vid]');
    if (vid) manageVideo(vid, plate);
  }
}

// ---------- the controls and the trigger (one delegated listener) ----------
document.addEventListener('click', (e) => {
  const t = e.target instanceof Element ? e.target : null;
  const btn = t?.closest<HTMLElement>('[data-mc-pause], [data-mc-mute], [data-mc-sound], .plate__open[data-enlarge]');
  if (!btn) return;
  const plate = btn.closest<HTMLElement>('[data-plate]');
  if (!plate) return;
  if (btn.matches('.plate__open[data-enlarge]')) { openDetail(plate, btn); return; }
  // walkthrough stages and the player handle their own buttons
  if (btn.closest('[data-walk-stage], [data-player]')) return;
  if (btn.matches('[data-mc-sound]')) { playWithSound(plate); return; }
  if (btn.matches('[data-mc-mute]')) { toggleMute(plate); return; }
  if (isManagedGif(plate)) toggleGif(plate);
  else if (isManagedVideo(plate)) toggleVideo(plate);
});

export { openDetail };

// ---------- print: frames, never grounds ----------
addEventListener('beforeprint', () => {
  mountAllForPrint();
  attachAllForPrint();
  for (const v of $$<HTMLElement>('[data-ph-host]:is([data-state="loading"], [data-state="idle"], [data-state="parked"])')) v.dataset.state = 'ready';
});

ready(() => init());
export { init as initPlates, setState };
