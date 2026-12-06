/**
 * prefs.ts · v2 WP0 (SPEC-V2 §4.3). v2 has no site preferences: motion follows the OS, and nothing is stored.
 *
 *   get('motion')    'reduce' when the OS asks for reduced motion (prefers-reduced-motion), else 'full'
 *   on('motion', cb) called with the new value when the OS setting changes (the media managers listen)
 *   initPrefs()      (core/boot.ts) keeps html[data-motion] in step with the OS and dispatches
 *                    CustomEvent('sv:prefs', { detail: { key: 'motion', value } }) on window when it changes
 *
 * Compatibility (WP0 M1 → M2): the v1 keys `theme`, `view` and `keys` still type-check for the v1 case scripts that
 * survive until M2 deletes them; get() returns their v1 defaults ('vellum', 'section', 'on') and set() is a no-op for
 * every key. M2 prunes the types to motion only.
 */
import { emit } from './bus';

export type PrefValues = {
  motion: 'full' | 'reduce';
  theme: 'vellum' | 'dusk';
  view: 'section' | 'plan';
  keys: 'on' | 'off';
};
export type PrefKey = keyof PrefValues;

const DEFAULTS: PrefValues = { motion: 'full', theme: 'vellum', view: 'section', keys: 'on' };
export const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

function reduceQuery(): MediaQueryList | null {
  try {
    return typeof matchMedia === 'function' ? matchMedia(REDUCE_QUERY) : null;
  } catch {
    return null;
  }
}

/** The current value: motion from the OS (falling back to html[data-motion], set by the head script); v1 keys are fixed. */
export function get<K extends PrefKey>(key: K): PrefValues[K] {
  if (key !== 'motion') return DEFAULTS[key];
  const q = reduceQuery();
  const reduce = q ? q.matches : document.documentElement.dataset.motion === 'reduce';
  return (reduce ? 'reduce' : 'full') as PrefValues[K];
}

/** No-op: there are no site preferences in v2 (motion follows the OS). Kept so v1 callers compile until M2. */
export function set<K extends PrefKey>(_key: K, _value: PrefValues[K], _opts: { persist?: boolean } = {}): void {}

/** Subscribe to one key; returns an unsubscribe function. The callback does NOT fire for the current value. */
export function on<K extends PrefKey>(key: K, cb: (value: PrefValues[K]) => void): () => void {
  const h = (e: Event) => {
    const d = (e as CustomEvent<{ key: PrefKey; value: PrefValues[PrefKey] }>).detail;
    if (d && d.key === key) cb(d.value as PrefValues[K]);
  };
  window.addEventListener('sv:prefs', h);
  return () => window.removeEventListener('sv:prefs', h);
}

/** true when motion is allowed right now (the OS does not ask for reduced motion). */
export const motionOK = (): boolean => get('motion') === 'full';

let started = false;
/** Follow the OS: keep html[data-motion] current and tell listeners (sv:prefs) when it changes. */
export function initPrefs(): void {
  if (started) return;
  started = true;
  const q = reduceQuery();
  if (!q) return;
  const apply = (reduce: boolean) => {
    const value: PrefValues['motion'] = reduce ? 'reduce' : 'full';
    if (document.documentElement.dataset.motion === value) return;
    document.documentElement.dataset.motion = value;
    emit('sv:prefs', { key: 'motion', value });
  };
  apply(q.matches);
  q.addEventListener('change', (e) => apply(e.matches));
}
