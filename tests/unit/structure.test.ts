/**
 * Case structure (lib/blocks-ctx.ts, lib/features.ts; SPEC-V2 §5.2, §6; WP3): block ids and contexts, heading levels,
 * wide resolution, the label-repeats-heading rule, the stats numeral rule, the enlarge and pan-strip names, and the
 * feature renderers.
 */
import { describe, expect, test } from 'vitest';
import { cases } from '@/content/site';
import {
  ENLARGE_MAX, chapterCtxs, enlargeLabel, enlargeOf, isNumeralRow, labelRepeatsHeading, resolveWide, splitChildCtx, stripsOf,
  triggersOf,
} from '@/lib/blocks-ctx';
import { groupFeatures, singleRenderer } from '@/lib/features';
import type { Block } from '@/lib/blocks';

const bySlug = (s: string) => cases.find((c) => c.slug === s)!;

describe('blocks-ctx', () => {
  test('ids are unique per page and follow `${section}-${i}`', () => {
    for (const cs of cases) {
      const chs = chapterCtxs(cs);
      const ids = chs.flatMap((c) => c.ctxs.map((x) => x.id));
      expect(new Set(ids).size).toBe(ids.length);
      chs.forEach((c) => c.ctxs.forEach((x, i) => expect(x.id).toBe(`${c.section.id}-${i}`)));
      const hids = chs.flatMap((c) => c.ctxs.flatMap((x) => (x.headingId ? [x.headingId] : [])));
      expect(new Set(hids).size).toBe(hids.length);
      expect(hids.some((h) => ids.includes(h))).toBe(false);
    }
  });
  test('hl is 3 until an `h` has appeared in the chapter, then 4; the context is her nearest `h`, else the label', () => {
    const [proto] = chapterCtxs(bySlug('cloudflare')).filter((c) => c.section.id === 'prototype');
    expect(proto.ctxs.every((c) => c.hl === 3)).toBe(true); // Cloudflare Prototype has no `h`
    expect(proto.ctxs.every((c) => c.context === proto.section.label)).toBe(true);
    const [emp] = chapterCtxs(bySlug('cloudflare')).filter((c) => c.section.id === 'empathize');
    expect(emp.ctxs[0].headingId).toBe('empathize-why-i-redesigned-r2');
    expect(emp.ctxs.slice(1).every((c) => c.hl === 4)).toBe(true);
    expect(emp.ctxs.filter((c) => c.headingId)).toHaveLength(3);
    const hs = emp.section.blocks.flatMap((b) => (b.t === 'h' ? [b.text] : []));
    expect(emp.ctxs[0].context).toBe(hs[0]);
    expect(emp.ctxs[emp.ctxs.length - 1].context).toBe(hs[hs.length - 1]);
    expect(emp.ctxs.every((c) => c.chapter.id === 'empathize' && c.chapter.label === emp.section.label && c.slug === 'cloudflare')).toBe(true);
  });
  test('split children get `-l${j}` / `-r${j}` ids and are nested', () => {
    const cs = bySlug('u-up');
    const chs = chapterCtxs(cs);
    const emp = chs.find((c) => c.section.id === 'empathize')!;
    const i = emp.section.blocks.findIndex((b) => b.t === 'split');
    const l = splitChildCtx(emp.ctxs[i], 'l', 0);
    const r = splitChildCtx(emp.ctxs[i], 'r', 0);
    expect(l.id).toBe(`empathize-${i}-l0`);
    expect(r.id).toBe(`empathize-${i}-r0`);
    expect(l.wide || r.wide).toBe(false);
    expect(l.inSplit && r.inSplit).toBe(true);
  });
  test('wide resolution: explicit, staging, auto-promotion, always-wide types', () => {
    const cf = bySlug('cloudflare');
    const find = (sid: string, pred: (b: (typeof cf.sections)[0]['blocks'][0]) => boolean) => cf.sections.find((s) => s.id === sid)!.blocks.find(pred)!;
    expect(resolveWide(find('empathize', (b) => b.t === 'media' && !!b.wide))).toBe(true);
    expect(resolveWide(find('define', (b) => b.t === 'media' && b.items[0].src.includes('WgCbjK')))).toBe(true); // staging wide
    expect(resolveWide(find('empathize', (b) => b.t === 'h'))).toBe(false);
    expect(resolveWide(find('prototype', (b) => b.t === 'feature'))).toBe(true);
  });
});

describe('blocks-ctx: v2 rules', () => {
  test('always wide: feature, stories, timeline, insights, split, tabs, concept; never wide: prose, stats, cta, callout', () => {
    const all = cases.flatMap((c) => c.sections.flatMap((s) => s.blocks));
    for (const b of all) {
      if (['feature', 'stories', 'timeline', 'insights', 'split', 'tabs', 'concept'].includes(b.t)) expect(resolveWide(b), b.t).toBe(true);
      if (['h', 'h3', 'lede', 'p', 'small', 'list', 'stats', 'cta', 'callout', 'spacer'].includes(b.t)) expect(resolveWide(b), b.t).toBe(false);
    }
  });
  test('cards are wide with four or more columns, or plain cards with images', () => {
    const cards = cases.flatMap((c) => c.sections.flatMap((s) => s.blocks)).filter((b): b is Extract<Block, { t: 'cards' }> => b.t === 'cards');
    for (const b of cards) expect(resolveWide(b)).toBe((b.cols ?? 1) >= 4 || ((b.variant ?? 'plain') === 'plain' && b.items.some((i) => i.img)));
  });
  test('a chapter label is hidden only where it repeats her first heading (Cloudflare and Orbit "Reflection")', () => {
    const hidden = cases.flatMap((c) => c.sections.filter(labelRepeatsHeading).map((s) => `${c.slug}#${s.id}`));
    expect(hidden).toEqual(['cloudflare#reflection', 'orbit#reflection']);
  });
  test('stats: a row of figures gets the large numerals; any phrase makes the row a phrase row', () => {
    expect(isNumeralRow(['6', '3', '900'])).toBe(true);
    expect(isNumeralRow(['50%', '~ 600 K', '6'])).toBe(true);
    expect(isNumeralRow(['~ 320 M', '&gt; 80%', '195%'])).toBe(true);
    expect(isNumeralRow(['~60%', '~ 10%', 'High AI adoption'])).toBe(false);
    expect(isNumeralRow(['44,000 users', '&gt; 13 PB of user data', '&gt; 3 community-built alternatives'])).toBe(false);
    const rows = cases.flatMap((c) => c.sections.flatMap((s) => s.blocks.flatMap((b) => (b.t === 'stats' ? [{ slug: c.slug, num: isNumeralRow(b.items.map((i) => i.v)) }] : []))));
    expect(rows.filter((r) => !r.num).map((r) => r.slug)).toEqual(['cloudflare', 'pff']);
  });
  test('every enlarge name is her caption or context, ≤ 160 characters, unique within a gallery', () => {
    for (const cs of cases) {
      for (const ch of chapterCtxs(cs)) {
        ch.section.blocks.forEach((b, i) => {
          if (b.t !== 'media' || b.frame === 'soft') return;
          const names = b.items.map((_, j) => enlargeOf(ch.ctxs[i], { caption: b.caption, i: j, n: b.items.length }).label);
          for (const n of names) {
            expect(n.length, n).toBeLessThanOrEqual(ENLARGE_MAX);
            expect(n).toMatch(/^Enlarge(: | image, )/);
          }
          expect(new Set(names).size).toBe(names.length);
        });
      }
    }
    expect(enlargeLabel({ context: 'Personas' })).toBe('Enlarge image, Personas');
    expect(enlargeLabel({ caption: 'Her <strong>caption</strong>', context: 'x', i: 1, n: 3 })).toBe('Enlarge: Her caption (2 of 3)');
    expect(enlargeLabel({ caption: 'word '.repeat(60), context: 'x' }).length).toBeLessThanOrEqual(ENLARGE_MAX);
  });
  test('enlarge names are unique on each page, and every trigger a block renders has one', () => {
    const pages: Record<string, string[]> = {};
    for (const cs of cases) {
      const chs = chapterCtxs(cs);
      const map = chs[0].ctxs[0].enlarge!;
      expect(map).toBeTruthy();
      // one map for the page, shared by every ctx (a split child's ctx keeps it)
      expect(chs.every((ch) => ch.ctxs.every((c) => c.enlarge === map))).toBe(true);
      const names: string[] = [];
      const visit = (b: Block, ctx: ReturnType<typeof chapterCtxs>[0]['ctxs'][0]) => {
        if (b.t === 'split') {
          b.left.forEach((c, j) => visit(c, splitChildCtx(ctx, 'l', j)));
          b.right.forEach((c, j) => visit(c, splitChildCtx(ctx, 'r', j)));
          return;
        }
        triggersOf(b, ctx.context).forEach((o, k) => {
          if (!o) return;
          // what the block's component asks for (the stored name wins over the caller's own caption / context)
          const n = enlargeOf({ ...ctx, context: o.context }, { caption: o.caption, i: k }).label;
          expect(n).toBe(map[ctx.id]?.[k]);
          names.push(n);
        });
      };
      for (const ch of chs) ch.section.blocks.forEach((b, i) => visit(b, ch.ctxs[i]));
      for (const n of names) {
        expect(n.length, n).toBeLessThanOrEqual(ENLARGE_MAX);
        expect(n).toMatch(/^Enlarge(: | image, )/);
      }
      expect(names.length).toBe(Object.values(map).flatMap((a) => a.filter(Boolean)).length);
      const dup = names.filter((n, i) => names.indexOf(n) !== i);
      expect(dup, cs.slug).toEqual([]);
      pages[cs.slug] = names;
    }
    // her repeats, numbered in page order: three images under one heading, two features of one title, a caption she
    // repeats (Orbit's concepts 4 and 5), a gallery under one caption
    expect(pages.cloudflare).toEqual(expect.arrayContaining(['Enlarge image, Mapping the Pain Points (1 of 3)', 'Enlarge image, Mapping the Pain Points (3 of 3)']));
    expect(pages.orbit).toEqual(expect.arrayContaining(['Enlarge image, Workload Balance Dashboard (1 of 2)', 'Enlarge image, Workload Balance Dashboard (2 of 2)']));
    expect(pages.orbit.filter((n) => n.startsWith('Enlarge: The scan generates draft evidence statements')).length).toBeGreaterThan(1);
    expect(pages.educademy).toEqual(expect.arrayContaining(['Enlarge: See Detailed Competitive Analysis (1 of 2)', 'Enlarge: See Detailed Competitive Analysis (2 of 2)']));
    // a name that is already unique keeps no number
    expect(pages.cloudflare).toContain('Enlarge: Separate tab vs. inline on the bucket page');
    // a walkthrough member (one trigger) takes its one name, whatever position its run numbers it by
    const pff = chapterCtxs(bySlug('pff'));
    const run = pff.flatMap((ch) => ch.groups.flatMap((g) => (g.kind === 'run' ? g.indices.map((i) => ch.ctxs[i]) : [])));
    expect(run.length).toBeGreaterThan(2);
    for (const [i, c] of run.entries()) expect(enlargeOf(c, { i, n: run.length }).label).toBe(c.enlarge![c.id]![0]);
  });
  test('pan-strip region names are unique on each page', () => {
    for (const cs of cases) {
      const names = chapterCtxs(cs).flatMap((ch) => ch.section.blocks.flatMap((b, i) => stripsOf(b).map((k) => ch.ctxs[i].strips?.[String(k)])));
      expect(names.every(Boolean)).toBe(true);
      expect(new Set(names).size, cs.slug).toBe(names.length);
    }
  });
});

describe('features: renderer selection (SPEC §6.2)', () => {
  const runs = (slug: string, sid: string) => groupFeatures(bySlug(slug).sections.find((s) => s.id === sid)!.blocks);
  test('U-Up and Educademy overviews are phone walkthroughs', () => {
    expect(runs('u-up', 'overview').filter((g) => g.kind === 'run')).toEqual([{ kind: 'run', renderer: 'phone', indices: [7, 8, 9] }]);
    expect(runs('educademy', 'overview').filter((g) => g.kind === 'run')).toMatchObject([{ renderer: 'phone', indices: [4, 5, 6] }]);
  });
  test('PFF Highlights is the player', () => {
    expect(runs('pff', 'highlights').filter((g) => g.kind === 'run')).toMatchObject([{ renderer: 'player', indices: [2, 3, 4, 5, 6] }]);
  });
  test('Cloudflare W1–W4 are stacked; CSBS 01–04 and Educademy lo-fi are split rows; Orbit/PFF decisions stacked', () => {
    const r = (slug: string, sid: string) => bySlug(slug).sections.find((s) => s.id === sid)!.blocks.flatMap((b) => (b.t === 'feature' ? [singleRenderer(b)] : []));
    expect(r('cloudflare', 'prototype')).toEqual(['stacked', 'stacked', 'stacked', 'stacked']);
    expect(r('csbs', 'prototype')).toEqual(['split', 'split', 'split', 'split']);
    expect(r('educademy', 'prototype')).toEqual(['split']);
    expect(r('orbit', 'prototype')).toEqual(['stacked', 'stacked', 'stacked', 'stacked', 'stacked']);
    expect(r('pff', 'ideate')).toEqual(['stacked', 'stacked', 'stacked', 'stacked']);
  });
});
