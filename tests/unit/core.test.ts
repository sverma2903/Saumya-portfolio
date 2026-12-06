/**
 * core/* APIs under a tiny DOM shim (no jsdom dependency): prefs (motion from the OS: get, on, change dispatch; v2 WP0),
 * keys registerShortcut guards (v1, until WP0 M2 deletes keys.ts).
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';

class FakeElement extends EventTarget {
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  tagName: string;
  type = '';
  parent: FakeElement | null = null;
  constructor(tag = 'DIV') { super(); this.tagName = tag; }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  closest(sel: string): FakeElement | null {
    // supports 'dialog[open]' and contenteditable selectors used by keys.ts
    let n: FakeElement | null = this;
    while (n) {
      if (sel.includes('dialog') && n.tagName === 'DIALOG' && n.attrs.has('open')) return n;
      if (sel.includes('contenteditable') && ['', 'true'].includes(n.attrs.get('contenteditable') ?? 'x')) return n;
      n = n.parent;
    }
    return null;
  }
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
Object.defineProperty(globalThis, 'navigator', { value: { platform: 'MacIntel', userAgent: 'Mac' }, configurable: true });

/** Dispatch a keydown on `document` (where keys.ts listens), as if it bubbled up from `target`. */
const key = (k: string, init: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}, target?: FakeElement) => {
  const e = Object.assign(new Event('keydown', { cancelable: true, bubbles: true }), { key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, isComposing: false, ...init });
  if (target) Object.defineProperty(e, 'target', { value: target });
  doc.dispatchEvent(e);
  return e;
};

describe('prefs (v2: motion follows the OS; nothing is stored)', async () => {
  // a prefers-reduced-motion MediaQueryList the test can flip
  const mql = Object.assign(new EventTarget(), { matches: false, media: '(prefers-reduced-motion: reduce)' });
  const queries: string[] = [];
  Object.assign(globalThis, { matchMedia: (q: string) => { queries.push(q); return mql; } });
  const flip = (reduce: boolean) => { mql.matches = reduce; mql.dispatchEvent(Object.assign(new Event('change'), { matches: reduce })); };
  const prefs = await import('@/scripts/core/prefs');
  beforeEach(() => { store.clear(); html.dataset = { motion: 'full' }; mql.matches = false; });

  test('get(motion) reads the OS; the v1 keys answer their v1 defaults', () => {
    expect(prefs.get('motion')).toBe('full');
    mql.matches = true;
    expect(prefs.get('motion')).toBe('reduce');
    expect(prefs.motionOK()).toBe(false);
    expect(queries.every((q) => q === '(prefers-reduced-motion: reduce)')).toBe(true);
    html.dataset.theme = 'dusk';
    expect(prefs.get('theme')).toBe('vellum');
    expect(prefs.get('view')).toBe('section');
    expect(prefs.get('keys')).toBe('on');
  });
  test('set() is a no-op: no storage, no dataset change, no event', () => {
    const seen: string[] = [];
    const h = (e: Event) => seen.push(JSON.stringify((e as CustomEvent).detail));
    win.addEventListener('sv:prefs', h);
    prefs.set('motion', 'reduce');
    prefs.set('view', 'plan');
    win.removeEventListener('sv:prefs', h);
    expect(store.size).toBe(0);
    expect(html.dataset).toEqual({ motion: 'full' });
    expect(seen).toEqual([]);
  });
  test('initPrefs() keeps html[data-motion] with the OS and dispatches sv:prefs; on() hears it until unsubscribed', () => {
    const seen: string[] = [];
    const h = (e: Event) => seen.push(JSON.stringify((e as CustomEvent).detail));
    win.addEventListener('sv:prefs', h);
    const cb = vi.fn();
    const off = prefs.on('motion', cb);
    const other = vi.fn();
    const offOther = prefs.on('view', other);
    prefs.initPrefs();
    flip(true);
    expect(html.dataset.motion).toBe('reduce');
    flip(true); // no change, no event
    off();
    flip(false);
    expect(html.dataset.motion).toBe('full');
    offOther();
    win.removeEventListener('sv:prefs', h);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith('reduce');
    expect(other).not.toHaveBeenCalled();
    expect(seen).toEqual(['{"key":"motion","value":"reduce"}', '{"key":"motion","value":"full"}']);
  });
});

describe('keys.registerShortcut', async () => {
  const keys = await import('@/scripts/core/keys');
  beforeEach(() => { html.dataset = { page: 'case', keys: 'on' }; });
  test('fires in scope, not out of scope; unregister works', () => {
    const h = vi.fn();
    const off = keys.registerShortcut('j', 'case', h);
    key('j');
    html.dataset.page = 'home';
    key('j');
    off();
    html.dataset.page = 'case';
    key('j');
    expect(h).toHaveBeenCalledTimes(1);
  });
  test('single-key shortcuts obey sv:keys; mod+k always works', () => {
    const j = vi.fn();
    const k = vi.fn();
    const off1 = keys.registerShortcut('v', 'all', j);
    const off2 = keys.registerShortcut('mod+k', 'all', k);
    html.dataset.keys = 'off';
    key('v');
    key('k', { metaKey: true });
    expect(j).not.toHaveBeenCalled();
    expect(k).toHaveBeenCalledTimes(1);
    off1(); off2();
  });
  test('ignored while typing (except mod+ shortcuts) and inside foreign dialogs', () => {
    const v = vi.fn();
    const pal = vi.fn();
    const off1 = keys.registerShortcut('v', 'all', v);
    const off2 = keys.registerShortcut('Escape', 'dialog:palette', pal);
    const input = new FakeElement('INPUT');
    input.type = 'text';
    key('v', {}, input);
    expect(v).not.toHaveBeenCalled();
    const dialog = new FakeElement('DIALOG');
    dialog.setAttribute('open', '');
    dialog.dataset.dialog = 'palette';
    const btn = new FakeElement('BUTTON');
    btn.parent = dialog;
    key('v', {}, btn);
    expect(v).not.toHaveBeenCalled();
    key('Escape', {}, btn);
    expect(pal).toHaveBeenCalledTimes(1);
    key('Escape');
    expect(pal).toHaveBeenCalledTimes(1);
    off1(); off2();
  });
  test('modifier keys never trigger single-key shortcuts; case-insensitive keys', () => {
    const j = vi.fn();
    const off = keys.registerShortcut('J', 'all', j);
    key('j', { ctrlKey: true });
    key('J');
    expect(j).toHaveBeenCalledTimes(1);
    off();
  });
  test('isTypingTarget + modLabel', () => {
    const ta = new FakeElement('TEXTAREA');
    const cb = new FakeElement('INPUT');
    cb.type = 'checkbox';
    expect(keys.isTypingTarget(ta as never)).toBe(true);
    expect(keys.isTypingTarget(cb as never)).toBe(false);
    expect(keys.modLabel()).toBe('⌘K');
  });
});
