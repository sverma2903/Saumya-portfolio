/**
 * data/chapter-heights.json (tools/chapter-heights.mjs; SPEC-V2 §5.2, §9 WP3): every chapter of every case has a
 * measured placeholder height for each chapter-grid range — xl (≥ 1280), l (961–1279), m (640–960), s (< 640) — and
 * nothing else: no plan-view keys, no chapters that no longer exist.
 */
import { describe, expect, test } from 'vitest';
import { cases } from '@/content/site';
import heights from '@/data/chapter-heights.json';

const KEYS = ['xl', 'l', 'm', 's'];
const table = heights as unknown as Record<string, Record<string, Record<string, number>> | string>;

describe.each(cases.map((c) => c.slug))('%s', (slug) => {
  const cs = cases.find((c) => c.slug === slug)!;
  test('every chapter has xl, l, m and s > 100 px', () => {
    const t = table[slug];
    expect(typeof t).toBe('object');
    for (const s of cs.sections) {
      const h = (t as Record<string, Record<string, number>>)[s.id];
      expect(h, `${slug}#${s.id}`).toBeTruthy();
      for (const k of KEYS) expect(h[k], `${slug}#${s.id} ${k}`).toBeGreaterThan(100);
    }
  });
  test('only her chapters, only the four keys', () => {
    const t = table[slug] as Record<string, Record<string, number>>;
    expect(Object.keys(t).sort()).toEqual(cs.sections.map((s) => s.id).sort());
    for (const h of Object.values(t)) expect(Object.keys(h).sort()).toEqual([...KEYS].sort());
  });
});

test('the table covers exactly her six cases', () => {
  expect(Object.keys(table).filter((k) => !k.startsWith('_')).sort()).toEqual(cases.map((c) => c.slug).sort());
});
