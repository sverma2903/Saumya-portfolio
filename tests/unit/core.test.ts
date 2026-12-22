/**
 * core/* APIs under a tiny DOM shim (no jsdom dependency): prefs (v2: motion from the OS — get, on and change dispatch).
 * v2 WP0 M2: the keys.registerShortcut tests went with core/keys.ts (SPEC-V2 §7.1, §10).
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';

class FakeElement extends EventTarget {
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  tagName: string;
  constructor(tag = 'DIV') { super(); this.tagName = tag; }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
}
const store = new Map<string, string>();
const html = new FakeElement('HTML');
const meta = new FakeElement('META');
const win = new EventTarget();
const doc = Object.assign(new EventTarget(), {
  documentElement: html,
  readyState: 'complete',
  querySelector: (s: string) => (s.includes('theme-color') ? meta : null),
});
Object.assign(globalThis, {
  window: win,
  document: doc,
  Element: FakeElement,
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
});

describe('prefs (v2: motion follows the OS; nothing is stored)', async () => {
  // a prefers-reduced-motion MediaQueryList the test can flip
  const mql = Object.assign(new EventTarget(), { matches: false, media: '(prefers-reduced-motion: reduce)' });
  const queries: string[] = [];
  Object.assign(globalThis, { matchMedia: (q: string) => { queries.push(q); return mql; } });
  const flip = (reduce: boolean) => { mql.matches = reduce; mql.dispatchEvent(Object.assign(new Event('change'), { matches: reduce })); };
  const prefs = await import('@/scripts/core/prefs');
  beforeEach(() => { store.clear(); html.dataset = { motion: 'full' }; mql.matches = false; });

  test('get(motion) reads the OS', () => {
    expect(prefs.get('motion')).toBe('full');
    mql.matches = true;
    expect(prefs.get('motion')).toBe('reduce');
    expect(prefs.motionOK()).toBe(false);
    expect(queries.every((q) => q === '(prefers-reduced-motion: reduce)')).toBe(true);
  });
  test('motion is the only key, and nothing writes: no set(), no storage', () => {
    expect(Object.keys(prefs).sort()).toEqual(['REDUCE_QUERY', 'get', 'initPrefs', 'motionOK', 'on']);
    prefs.get('motion');
    expect(store.size).toBe(0);
  });
  test('initPrefs() keeps html[data-motion] with the OS and dispatches sv:prefs; on() hears it until unsubscribed', () => {
    const seen: string[] = [];
    const h = (e: Event) => seen.push(JSON.stringify((e as CustomEvent).detail));
    win.addEventListener('sv:prefs', h);
    const cb = vi.fn();
    const off = prefs.on('motion', cb);
    prefs.initPrefs();
    flip(true);
    expect(html.dataset.motion).toBe('reduce');
    flip(true); // no change, no event
    off();
    flip(false);
    expect(html.dataset.motion).toBe('full');
    win.removeEventListener('sv:prefs', h);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith('reduce');
    expect(seen).toEqual(['{"key":"motion","value":"reduce"}', '{"key":"motion","value":"full"}']);
  });
});
