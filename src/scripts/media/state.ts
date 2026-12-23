/**
 * state.ts · WP4 (SPEC-V2 §6.3). The one place a media plate's state is written, so the plate, its view (the ground
 * and the fade-in) and its pause button never disagree.
 *
 *   idle     nothing mounted yet (no src)                       → the ground (stage colour or --tint)
 *   loading  src set, pixels not decoded yet                     → the ground (a GIF shows its frames as they arrive)
 *   ready    a still image (or a video's first frame) decoded    → her pixels
 *   playing  a GIF/video is moving                               → her pixels; the button says Pause
 *   paused   stopped by the reader, by reduced motion, Save-Data or the two-large-GIFs rule → the still frame, ▶
 *   parked   unmounted far away (> 3 viewports) to free decode memory → the ground
 *
 * `moving` is where the media is headed, which is what its button names: a GIF or video that is loading in order to
 * play is already "moving" (its button says Pause, shows only on hover or focus, and a press stops it); one that is
 * loading only to show its first frame (a video primed under reduced motion) is not (▶, Play). It defaults to
 * state === 'playing'.
 */
export type MediaState = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'parked';

/** Write the state on a plate-like host (the plate root, or a walkthrough stage) and everything that mirrors it. */
export function setState(host: HTMLElement, state: MediaState, moving = state === 'playing'): void {
  host.dataset.state = state;
  host.toggleAttribute('data-moving', moving);
  const view = host.querySelector<HTMLElement>('[data-ph-host]');
  if (view) view.dataset.state = state;
  for (const mc of host.querySelectorAll<HTMLElement>('[data-mc]')) {
    mc.toggleAttribute('data-playing', moving);
    const t = mc.querySelector<HTMLElement>('[data-mc-pause]');
    if (t) t.setAttribute('aria-label', (moving ? t.dataset.labelPause : t.dataset.labelPlay) ?? '');
  }
}

/** Is the host's media moving, or loading in order to move (what its button says: Pause)? */
export const isMoving = (host: HTMLElement): boolean => host.hasAttribute('data-moving');

/** Is the element inside a link or button (a decorative plate in a card)? Then it must not carry controls. */
export const inInteractive = (el: Element): boolean => !!el.parentElement?.closest('a[href], button');
