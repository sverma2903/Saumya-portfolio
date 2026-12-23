/**
 * state.ts · WP4 (SPEC-V2 §6.3). The one place a media plate's state is written, so the plate, its view (the ground
 * and the fade-in) and its pause button never disagree.
 *
 *   idle     nothing mounted yet (no src)                       → the ground (stage colour or --tint), ▶
 *   loading  src set, pixels not decoded yet                     → the ground; her pixels fade in once they are
 *   ready    a still image (or a video's first frame) decoded    → her pixels
 *   playing  a GIF/video is moving                               → her pixels; the button says Pause
 *   paused   stopped by the reader, by reduced motion, or by the two-large-GIFs rule → the still frame, ▶
 *   parked   unmounted far away (> 3 viewports) to free decode memory → the ground
 */
export type MediaState = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'parked';

/** Write the state on a plate-like host (the plate root, or a walkthrough stage) and everything that mirrors it. */
export function setState(host: HTMLElement, state: MediaState): void {
  host.dataset.state = state;
  const view = host.querySelector<HTMLElement>('[data-ph-host]');
  if (view) view.dataset.state = state;
  const playing = state === 'playing';
  for (const mc of host.querySelectorAll<HTMLElement>('[data-mc]')) {
    mc.toggleAttribute('data-playing', playing);
    const t = mc.querySelector<HTMLElement>('[data-mc-pause]');
    if (t) t.setAttribute('aria-label', (playing ? t.dataset.labelPause : t.dataset.labelPlay) ?? '');
  }
}

/** Is the element inside a link or button (a decorative plate in a card)? Then it must not carry controls. */
export const inInteractive = (el: Element): boolean => !!el.parentElement?.closest('a[href], button');
