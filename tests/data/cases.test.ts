/**
 * data/cases.ts and data/ui (SPEC-V2 §8.1, §8.2; v2 WP0 M2 rewrote tests/data/sheets.test.ts as this file).
 * The six cases in her order, the 16:9 cover plates on real files, the deck and cycling rules, the legacy anchors
 * (moved unchanged), the ui sections, and alt(). Chapter heights moved to WP3's tests/data/chapter-heights.test.ts.
 */
import { describe, expect, test } from 'vitest';
import { cases, play, selected } from '@/content/site';
import { COVERS, STAGES, caseEntries, caseEntry, deckOf, nextCase, plateLayers } from '@/data/cases';
import { legacyAnchors, aliasesFor } from '@/data/legacy-anchors';
import { ui } from '@/data/ui';
import { alt } from '@/data/alt';
import { facts } from '@/lib/staging';

describe('cases.ts', () => {
  test('six entries in her order: four selected (her home cards), then the two further (her Play items)', () => {
    expect(caseEntries.map((e) => e.slug)).toEqual(cases.map((c) => c.slug));
    expect(caseEntries.map((e) => e.group)).toEqual(['selected', 'selected', 'selected', 'selected', 'further', 'further']);
    for (const e of caseEntries) expect(e.href).toBe(`/${e.slug}`);
    expect(caseEntries.filter((e) => e.card).map((e) => e.slug)).toEqual(selected.map((s) => s.slug));
    expect(caseEntries.filter((e) => e.mini).map((e) => e.href)).toEqual(play.items.filter((p) => p.href?.startsWith('/')).map((p) => p.href));
    expect(caseEntry('pff').title.text).toBe(selected[1].title);
    expect(() => caseEntry('nope')).toThrow();
  });
  test('cover plates are 16:9 and use real files; the stages are hers', () => {
    expect(Object.keys(COVERS)).toEqual(cases.map((c) => c.slug));
    for (const [slug, p] of Object.entries(COVERS)) {
      expect(p.aspect, slug).toBeCloseTo(16 / 9);
      expect(p.stage, slug).toBe(STAGES[slug as keyof typeof STAGES]);
      for (const l of p.layers) expect(facts(l.file).w, l.file).toBeGreaterThan(0);
      expect(plateLayers(p).map((l) => l.src.split('/').pop())).toEqual(p.layers.map((l) => l.file));
    }
    expect(STAGES.educademy).toBe('#bbb3fa');
  });
  test('decks and the cycling next case', () => {
    expect(deckOf('orbit').fromIndex).toBe(true);
    expect(deckOf('orbit').text).toBe(caseEntry('orbit').line.text);
    expect(deckOf('cloudflare')).toEqual({ text: cases[0].description, fromIndex: false });
    expect(cases.map((c) => nextCase(c.slug as never))).toEqual(['pff', 'csbs', 'u-up', 'orbit', 'educademy', 'cloudflare']);
  });
});

describe('legacy anchors (§5.2.9)', () => {
  test('every alias targets a real section (or an id inside one) and never collides with one', () => {
    for (const [slug, map] of Object.entries(legacyAnchors)) {
      const cs = cases.find((c) => c.slug === slug)!;
      const ids = cs.sections.map((s) => s.id);
      for (const [alias, target] of Object.entries(map)) {
        // a heading / feature-title / block id inside a chapter is prefixed by its chapter id; the built id itself is
        // checked on the page (tests/dist/links.test.ts)
        expect(ids.some((id) => target === id || target.startsWith(`${id}-`)), `${slug}#${alias} → ${target}`).toBe(true);
        expect(ids, `${slug}#${alias}`).not.toContain(alias);
      }
    }
    expect(aliasesFor('educademy', 'define')).toEqual(['persona']);
  });
});

describe('ui / alt.ts', () => {
  test('the ui sections are exactly §8.2', () => {
    expect(Object.keys(ui)).toEqual(['site', 'nav', 'footer', 'notFound', 'hero', 'home', 'case', 'media', 'about', 'play', 'og']);
  });
  test('alt() returns the draft or ""', () => {
    expect(alt('not-a-file.png')).toBe('');
    expect(alt('J2cpNxdkMPJ3EZmGxbCpvSfe6E.png')).toMatch(/mission assignment tool/);
  });
});
