/**
 * Vocabulary (v2 WP0 M2, SPEC-V2 §9 WP0 M2 task 9): none of v1's drawing-set words survive in what we add to a page.
 *
 * Scope, on every page: the text outside [data-v] (with <script>/<style> removed; the [data-chrome] text inside her
 * elements counts as ours), every aria-label, every title attribute, the <title>, og:image:alt, and the names scripts
 * set at runtime: the templates they fill (data-t-*) and the labels they copy into aria-label (data-label on a strip
 * window or the player, data-label-play / -pause / -mute / -unmute on a control; v1 shipped its strip names this way). A match is ignored when it falls inside one of her corpus strings
 * (pageAllowed(page)): an aria-label may quote her caption or heading, and she writes "account-level" and "high-level".
 */
import { parse, type HTMLElement, type Node } from 'node-html-parser';
import { beforeAll, describe, expect, test } from 'vitest';
import { pageAllowed } from '@/lib/verbatim';
import { stripHtml } from '@/lib/text';
import { distExists, load, PAGES } from './helpers';

beforeAll(() => {
  if (!distExists()) throw new Error('dist/ is missing — run `npm run build` first.');
});

const V1_VOCABULARY =
  /\bsheet\b|\bA-\d{3}\b|\bB-100\b|\bC-100\b|\bFIG\.|\blevels?\b|drawing index|cover sheet|key plan|decision schedule|match line|revision|elevation|section cut|title block|drawn by/i;

const norm = (s: string) => stripHtml(s);

/** Every piece of our text on the page, with where it came from. */
function ourText(raw: string): { where: string; text: string }[] {
  // <noscript> twins are parsed as markup here (their names count too)
  const root = parse(raw, { comment: false, blockTextElements: { script: true, style: true } });
  for (const el of root.querySelectorAll('script, style')) el.remove();
  const out: { where: string; text: string }[] = [];
  const push = (where: string, s: string | undefined | null) => {
    const t = norm(s ?? '');
    if (t) out.push({ where, text: t });
  };
  // the document's own <title> (an inline <svg><title> is an SVG's name, scanned below as text like any other)
  const docTitle = root.querySelectorAll('title').find((t) => !t.closest('svg'));
  push('<title>', docTitle?.text);
  push('og:image:alt', root.querySelector('meta[property="og:image:alt"]')?.getAttribute('content'));
  for (const el of root.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    for (const [k, v] of Object.entries(el.attributes)) {
      if (k === 'aria-label' || k === 'title' || k === 'data-label' || k.startsWith('data-label-') || k.startsWith('data-t-')) push(`${tag}[${k}]`, v);
    }
  }
  // text nodes outside [data-v], plus [data-chrome] inside it
  const walk = (n: Node, inV: boolean, inChrome: boolean) => {
    if (n.nodeType === 3) {
      if (!inV || inChrome) push('text', n.rawText);
      return;
    }
    const el = n as HTMLElement;
    if (el === docTitle) return; // counted once, above
    const v = inV || (el.hasAttribute?.('data-v') ?? false);
    const c = inChrome || (el.hasAttribute?.('data-chrome') ?? false);
    for (const k of el.childNodes) walk(k, v, c);
  };
  walk(root, false, false);
  return out;
}

/** True when the match at [i, j) of `s` sits inside a run of `s` that is one of her strings (or part of one). */
function insideHers(s: string, i: number, j: number, allowed: string[]): boolean {
  const cands = allowed.filter((a) => V1_VOCABULARY.test(a));
  if (!cands.length) return false;
  // word boundaries around the match: try 0–4 words of context on each side
  const lefts = [i];
  for (let k = i - 1, n = 0; k >= 0 && n < 4; k--) if (k === 0 || /\s/.test(s[k - 1])) { lefts.push(k); n++; }
  const rights = [j];
  for (let k = j + 1, n = 0; k <= s.length && n < 4; k++) if (k === s.length || /\s/.test(s[k])) { rights.push(k); n++; }
  for (const l of lefts) for (const r of rights) {
    const w = s.slice(l, r).trim();
    if (w.length < 12) {
      // a window this short says too little to be a quote: only a whole piece that IS one of her strings passes
      // (a bare "levels" is not "varying levels of tech literacy")
      if (w === s.trim() && cands.some((a) => a.trim() === w)) return true;
      continue;
    }
    if (cands.some((a) => a.includes(w))) return true;
  }
  return false;
}

describe.each(PAGES)('%s', (page) => {
  test('no v1 drawing-set vocabulary in our text, names, titles or share alt', () => {
    const { raw } = load(page);
    const allowed = pageAllowed(page).map((e) => e.text);
    const pieces = ourText(raw);
    expect(pieces.length).toBeGreaterThan(5); // the scan sees the page
    const bad: string[] = [];
    const g = new RegExp(V1_VOCABULARY.source, 'gi');
    for (const { where, text } of pieces) {
      for (const m of text.matchAll(g)) {
        if (!insideHers(text, m.index!, m.index! + m[0].length, allowed)) bad.push(`${where}: “${m[0]}” in “${text.slice(0, 140)}”`);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });
});

describe('the scan has teeth', () => {
  test('v1 words are caught; her own "high-level" is not', () => {
    const page = '<html><head><title>A-101 · Sheet</title></head><body><main><p>Key plan</p><button aria-label="Enlarge FIG. 2.1">x</button>'
      + '<p data-v>Revision cloud</p><span title="≈ 4 min · 3 levels"></span><p>Enlarge image, High-level user flow</p>'
      + '<svg role="img"><title>Sheet A-101 · key plan</title></svg><span>levels</span>'
      + '<div data-strip-win data-label="FIG. 3.2, scrollable"></div><button data-label-pause="Pause FIG. 2.1"></button></main></body></html>';
    const hits = ourText(page).filter((p) => V1_VOCABULARY.test(p.text));
    expect(hits.map((h) => `${h.where}: ${h.text}`)).toEqual([
      '<title>: A-101 · Sheet',
      'button[aria-label]: Enlarge FIG. 2.1',
      'span[title]: ≈ 4 min · 3 levels',
      'div[data-label]: FIG. 3.2, scrollable', // names scripts copy into aria-label at runtime
      'button[data-label-pause]: Pause FIG. 2.1',
      'text: Key plan',
      'text: Enlarge image, High-level user flow',
      'text: Sheet A-101 · key plan', // an inline SVG's <title> is our text too
      'text: levels',
    ]);
    // a bare short word never passes on a substring of hers; the whole of one of her strings does
    expect(insideHers('levels', 0, 6, ['Users with varying levels of tech literacy', 'account-level'])).toBe(false);
    expect(insideHers('level', 0, 5, ['account-level'])).toBe(false);
    expect(insideHers('Levels', 0, 6, ['Levels'])).toBe(true);
    const t = 'Enlarge image, High-level user flow';
    const m = /level/i.exec(t)!;
    expect(insideHers(t, m.index, m.index + 5, ['The high-level user flow.', 'High-level user flow'])).toBe(true);
    expect(insideHers('3 levels', 2, 8, ['High-level user flow'])).toBe(false);
  });
});
