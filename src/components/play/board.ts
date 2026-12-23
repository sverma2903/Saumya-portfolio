/**
 * board.ts · v2 WP5 (SPEC-V2 §5.4). How each of her five Play items sits on its stage. Presentation only: her titles,
 * tags, links, stages (`tone`) and media come from site.ts `play.items`, in her order.
 *
 *   row     her five items in two rows at ≥ 1024 px: row A (Conversense, ExpressLanes, Teachable) three across on 4:5
 *           stages, row B (Orbit, Educademy) two across on 3:2 stages. Below 1024 every stage is 4:5 (STAGE.a),
 *           except the fifth item, which spans both columns on a 3:2 stage at 640–1023 (PinBoard.astro)
 *   box     the item's stage aspect (w / h) on the wide board: STAGE[row]
 *   device  the phone videos: the device is sized BY HEIGHT (a share of the stage height) and centred on the stage
 *   scale   ExpressLanes only, the documented exception: her 3840 × 3984 JPG is contained in its 4:5 stage and scaled
 *           1.2×, which clips only the uniform #f2f2f2 margin around the laptop (LAPTOP_BBOX; tests/unit/play.test.ts)
 *   pad     Orbit: her laptop contained with 6 % padding over her backdrop (which covers the stage, her `fit: 'cover'`)
 * Nothing is rotated, taped or lifted: the stages stand square on the page.
 */
export type PlayKind = 'device' | 'scaled' | 'layered' | 'natural';
export type PlayRow = 'a' | 'b';
export interface PlayConf {
  key: 'conversense' | 'expresslanes' | 'teachable' | 'orbit' | 'educademy';
  kind: PlayKind;
  row: PlayRow;
  /** the stage aspect (w / h) on the wide board */
  box: number;
  /** device height as a share of the stage height (device kind) */
  device?: number;
  scale?: number;
  /** laptop padding in % (layered kind) */
  pad?: number;
}

/** The stage aspects: row A, and every stage below 1024 px but the fifth at 640–1023, are 4:5; row B is 3:2 on the wide board. */
export const STAGE: Record<PlayRow, number> = { a: 4 / 5, b: 3 / 2 };

export const PINS: Record<string, PlayConf> = {
  'GHjG21Lo2f64p4k0y3obKTFGgck.mp4': { key: 'conversense', kind: 'device', row: 'a', box: STAGE.a, device: 0.84 },
  'sgdIeQ2FYc9vdl8NcEV3RS8g.jpg': { key: 'expresslanes', kind: 'scaled', row: 'a', box: STAGE.a, scale: 1.2 },
  '6GwunOSeX0YVHJspIvJG7W3Q.mp4': { key: 'teachable', kind: 'device', row: 'a', box: STAGE.a, device: 0.84 },
  'T8tenCXKluVSCNxnIJ2yBvycmw.jpg': { key: 'orbit', kind: 'layered', row: 'b', box: STAGE.b, pad: 6 },
  'bDbWbcvql01Q5iZy5tdbwCEUt0.jpg': { key: 'educademy', kind: 'natural', row: 'b', box: STAGE.b },
};

/** Every stage aspect an item can stand in: its wide-board box, and 4:5 below 1024 px. */
export function stagesOf(c: PlayConf): number[] {
  return [...new Set([c.box, STAGE.a])];
}

/**
 * The laptop's bounding box inside `sgdIeQ2FYc9vdl8NcEV3RS8g.jpg`, measured from the file (every pixel that differs from
 * its uniform #f2f2f2 canvas by more than 6/255): x 337–3502, y 1020–2958 of 3840 × 3984.
 */
export const LAPTOP_BBOX = { w: 3840, h: 3984, x0: 337, x1: 3502, y0: 1020, y1: 2958 };

/**
 * Where the laptop lands in the stage (0–1 on both axes) when the image is contained in a `box`-aspect stage and scaled
 * by `scale` about the centre. Every edge must stay inside [0, 1]: then no laptop pixel is clipped.
 */
export function scaledBBox(scale: number, box = 1, bb = LAPTOP_BBOX): { l: number; r: number; t: number; b: number } {
  const a = bb.w / bb.h;
  // contained: height-limited when the image is narrower than the box
  const [iw, ih] = a < box ? [a / box, 1] : [1, box / a];
  const x0 = (1 - iw) / 2;
  const y0 = (1 - ih) / 2;
  const f = (v: number) => 0.5 + scale * (v - 0.5);
  return {
    l: f(x0 + iw * (bb.x0 / bb.w)),
    r: f(x0 + iw * ((bb.x1 + 1) / bb.w)),
    t: f(y0 + ih * (bb.y0 / bb.h)),
    b: f(y0 + ih * ((bb.y1 + 1) / bb.h)),
  };
}

/** The Teachable video's device geometry (the media system's `bezel-dark`: a ring 3.6 % of the device's width). */
export const BEZEL = { ring: 3.6, radius: 12 };
/** outer aspect (w / h) of a device whose screen is w × h inside a ring of `ring`% of the device's width */
export function deviceAspect(w: number, h: number, ring = 0): number {
  const p = ring / 100;
  return 1 / ((1 - 2 * p) * (h / w) + 2 * p);
}
