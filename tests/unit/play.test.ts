/**
 * Play staging invariants (tests/unit/play.test.ts; v2 WP5, replaces wp6-play.test.ts minus the tile tests, SPEC-V2 §9
 * WP5, §5.4). Her five items in her order, two rows (4:5 and 3:2 stages, 4:5 below 1024), nothing rotated, and the
 * ExpressLanes 1.2× exception that may clip only her uniform margin.
 */
import { describe, expect, test } from 'vitest';
import { BEZEL, LAPTOP_BBOX, PINS, STAGE, deviceAspect, scaledBBox, stagesOf } from '@/components/play/board';
import { play } from '@/content/site';
import { fileOf } from '@/lib/staging';
import dims from '@/data/dims.json';

const confs = play.items.map((it) => PINS[fileOf(it.media[0])]);

describe('the Play board (SPEC-V2 §5.4)', () => {
  test('all five items are staged, in her order', () => {
    expect(confs.map((c) => c?.key)).toEqual(['conversense', 'expresslanes', 'teachable', 'orbit', 'educademy']);
    expect(Object.keys(PINS)).toHaveLength(play.items.length);
  });
  test('row A (three across) on 4:5 stages, row B (two across) on 3:2; every stage is 4:5 below 1024', () => {
    expect(STAGE).toEqual({ a: 4 / 5, b: 3 / 2 });
    expect(confs.map((c) => c.row)).toEqual(['a', 'a', 'a', 'b', 'b']);
    for (const c of confs) {
      expect(c.box).toBe(STAGE[c.row]);
      expect(stagesOf(c)).toContain(STAGE.a);
    }
  });
  test('nothing is rotated: no conf carries a rotation', () => {
    for (const c of confs) expect(Object.keys(c)).not.toContain('rot');
  });
  test('the two videos stand as devices sized by height; the images are staged', () => {
    expect(confs.map((c) => c.kind)).toEqual(['device', 'scaled', 'device', 'layered', 'natural']);
    for (const c of confs.filter((c) => c.kind === 'device')) expect(c.device).toBeGreaterThan(0.5);
    expect(PINS['T8tenCXKluVSCNxnIJ2yBvycmw.jpg'].pad).toBe(6);
  });
  test('ExpressLanes is the only scaled item: 1.2×', () => {
    expect(confs.filter((c) => c.scale != null).map((c) => [c.key, c.scale])).toEqual([['expresslanes', 1.2]]);
  });
  test('ExpressLanes: the laptop bbox is inside her file, and at 1.2× in every stage it stands in no laptop pixel is clipped', () => {
    const [w, h] = (dims as Record<string, number[]>)['sgdIeQ2FYc9vdl8NcEV3RS8g.jpg'];
    expect([LAPTOP_BBOX.w, LAPTOP_BBOX.h]).toEqual([w, h]);
    expect(LAPTOP_BBOX.x0).toBeGreaterThanOrEqual(0);
    expect(LAPTOP_BBOX.x1).toBeLessThan(w);
    expect(LAPTOP_BBOX.y1).toBeLessThan(h);
    const conf = PINS['sgdIeQ2FYc9vdl8NcEV3RS8g.jpg'];
    for (const box of stagesOf(conf)) {
      const b = scaledBBox(conf.scale!, box);
      for (const v of Object.values(b)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      // …and 1.3× would clip its left and right edges: the check has teeth
      const over = scaledBBox(1.3, box);
      expect(over.l).toBeLessThan(0);
      expect(over.r).toBeGreaterThan(1);
    }
  });
  test('deviceAspect: a bare screen keeps its own aspect; a ring makes the device squatter', () => {
    expect(deviceAspect(868, 1920)).toBeCloseTo(868 / 1920, 6);
    expect(deviceAspect(868, 1920, BEZEL.ring)).toBeGreaterThan(868 / 1920);
  });
});
