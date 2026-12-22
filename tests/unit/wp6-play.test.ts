/**
 * Play data invariants: the pin board staging (tests/unit/wp6-play.test.ts; WP5 renames it play.test.ts).
 * v2 WP0 M2: the tile-grid tests went with components/play/tiles.ts (her grid is the home hero now, WP1's
 * src/lib/crossword.ts).
 */
import { describe, expect, test } from 'vitest';
import { BEZEL, LAPTOP_BBOX, PINS, deviceAspect, scaledBBox } from '@/components/play/board';
import { play } from '@/content/site';
import { fileOf } from '@/lib/staging';
import dims from '@/data/dims.json';

describe('the pin board (SPEC §5.4)', () => {
  test('all five items are staged, in her order', () => {
    expect(play.items.map((it) => PINS[fileOf(it.media[0])]?.key)).toEqual(['conversense', 'expresslanes', 'teachable', 'orbit', 'educademy']);
  });
  test('rotations −0.6°, +0.4°, −0.3°, +0.5°, −0.4°', () => {
    expect(play.items.map((it) => PINS[fileOf(it.media[0])].rot)).toEqual([-0.6, 0.4, -0.3, 0.5, -0.4]);
  });
  test('ExpressLanes: the laptop bbox is inside her file, and at 1.2× in its 1:1 stage no laptop pixel is clipped', () => {
    const [w, h] = (dims as Record<string, number[]>)['sgdIeQ2FYc9vdl8NcEV3RS8g.jpg'];
    expect([LAPTOP_BBOX.w, LAPTOP_BBOX.h]).toEqual([w, h]);
    expect(LAPTOP_BBOX.x0).toBeGreaterThanOrEqual(0);
    expect(LAPTOP_BBOX.x1).toBeLessThan(w);
    expect(LAPTOP_BBOX.y1).toBeLessThan(h);
    const conf = PINS['sgdIeQ2FYc9vdl8NcEV3RS8g.jpg'];
    expect(conf.scale).toBe(1.2);
    const b = scaledBBox(conf.scale!, conf.box);
    for (const v of Object.values(b)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    // …and 1.3× would clip its left and right edges: the check has teeth
    const over = scaledBBox(1.3, conf.box);
    expect(over.l).toBeLessThan(0);
    expect(over.r).toBeGreaterThan(1);
  });
  test('deviceAspect: a bare screen keeps its own aspect; a ring makes the device squatter', () => {
    expect(deviceAspect(868, 1920)).toBeCloseTo(868 / 1920, 6);
    expect(deviceAspect(868, 1920, BEZEL.ring)).toBeGreaterThan(868 / 1920);
  });
});
