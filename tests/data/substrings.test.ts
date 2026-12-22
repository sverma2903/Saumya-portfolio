/**
 * The verbatim guard for every string we SELECT from her text (SPEC §8.5): v2's case list (cases.ts: titles, lines and
 * tags) and her labels. (v2 WP0 M2: the v1 selections — index readouts, Key-plan overrides, decisions and role rows —
 * went with their modules.)
 */
import { describe, expect, test } from 'vitest';
import fixture from '../fixtures/original-site.json';
import { labels } from '@/content/site';
import { caseRefs } from '@/data/cases';
import { isVerbatim } from '@/lib/verbatim';

describe('cases.ts VerbatimRefs (v2: titles, lines and tags of the six cases)', () => {
  const refs = caseRefs();
  test('there are refs to check', () => expect(refs.length).toBeGreaterThan(20));
  test.each(refs.map((r) => [r.where, r] as const))('%s', (_, r) => {
    expect(isVerbatim(r.ref), `${r.ref.src}: "${r.ref.text}"`).toBe(true);
  });
});

describe('site.ts labels are verbatim from her original pages', () => {
  const pages = (fixture as { pages: Record<string, { strings: string[]; ignored: string[] }> }).pages;
  const all = Object.values(pages).flatMap((p) => [...p.strings, ...p.ignored]);
  const flat = [labels.selected, labels.story, labels.loves, labels.architecture, labels.conceptAnalysis, labels.nav.about, labels.nav.play, labels.nav.resume];
  test.each(flat)('%s', (l) => expect(all).toContain(l));
});
