/**
 * bus.ts · v2 WP0. The only channel between packages: `sv:*` CustomEvents on window.
 * Nothing imports another package's internals; shared helpers come from core/* only.
 */
import type { PrefKey, PrefValues } from './prefs';

export interface SvEvents {
  /** a preference changed: in v2 only `motion`, when the OS setting changes (prefs.ts) */
  'sv:prefs': { key: PrefKey; value: PrefValues[PrefKey] };
  /** open the lightbox for a figure (any → WP4) */
  'sv:fig-open': { el: Element };
}
export type SvEventName = keyof SvEvents;

export function emit<K extends SvEventName>(name: K, detail: SvEvents[K]): void {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

/** Subscribe; returns an unsubscribe function. */
export function listen<K extends SvEventName>(name: K, cb: (detail: SvEvents[K], e: CustomEvent<SvEvents[K]>) => void): () => void {
  const h = (e: Event) => cb((e as CustomEvent<SvEvents[K]>).detail, e as CustomEvent<SvEvents[K]>);
  window.addEventListener(name, h);
  return () => window.removeEventListener(name, h);
}
