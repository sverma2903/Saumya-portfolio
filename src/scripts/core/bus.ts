/**
 * bus.ts · v2 WP0. The only channel between packages: `sv:*` CustomEvents on window.
 * Nothing imports another package's internals; shared helpers come from core/* only.
 *
 * v2 events: sv:prefs (the OS motion setting changed, prefs.ts) and sv:fig-open (open the lightbox for an element).
 * The rest are v1's, typed only so the v1 scripts that still send or hear them compile; WP0 M2 deletes those scripts
 * and prunes the types.
 */
import type { PrefKey, PrefValues } from './prefs';

export interface SvEvents {
  /** a preference changed: in v2 only `motion`, when the OS setting changes (prefs.ts) */
  'sv:prefs': { key: PrefKey; value: PrefValues[PrefKey] };
  /** open the lightbox for a figure (any → WP4) */
  'sv:fig-open': { el: Element };
  /** v1 (until M2): theme changed */
  'sv:theme': { theme: PrefValues['theme'] };
  /** v1 (until M2): view changed */
  'sv:view': { view: PrefValues['view'] };
  /** v1 (until M2): the current level while reading a case */
  'sv:level': { index: number; label: string; elev: string };
  /** v1 (until M2): the home Viewport activated a sheet */
  'sv:plate': { slug: string };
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
