/**
 * WP4 · media system: the staging decisions and build-time helpers the components rely on (SPEC-V2 §6.3).
 * The gifuct-js still path's pure parts (the frame scanner that stops a download at the frame, the compositor) run
 * here on her own files. (Behaviour — the GIF/video managers, hover-play, the Worker still, the player, the
 * walkthrough, the lightbox — is exercised in the browser by qa/v2/wp4/check.mjs; tests/dist/media.test.ts checks the
 * markup contracts.)
 * Replaces wp4b-media.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { staging } from '@/data/media-staging';
import { facts, fileOf } from '@/lib/staging';
import { groupFeatures } from '@/lib/features';
import { cases } from '@/content/site';
import type { Block } from '@/lib/blocks';
import { clock, containRect, enlargeable, hasAlpha, kindOf } from '@/components/media/media-lib';
import { newScan, readThrough, scanTo, truncated } from '@/scripts/media/gif-scan';
import { compositeFrame } from '@/scripts/media/gifuct';
import { decompressFrame, parseGIF } from 'gifuct-js';

const points = (poly: string): number[][] => poly.split(',').map((p) => p.trim().split(/\s+/).map((v) => parseFloat(v)));

describe('baked phones: the device silhouette', () => {
  const baked = Object.entries(staging).filter(([, s]) => s.frame === 'phone-baked');

  test('all five baked phones carry an outline (and keep the documented clip as a fallback)', () => {
    expect(baked.map(([f]) => f.slice(0, 6)).sort()).toEqual(['LDyuw9', 'fvgOb7', 'n8B6Uj', 'sXzdMl', 'so2bh2']);
    for (const [f, s] of baked) {
      expect(s.outline, f).toBeTruthy();
      expect(s.clip, f).toBeTruthy();
      expect(s.phone, f).toBe(true);
    }
  });

  test('outlines are valid polygon() points in % of the canvas', () => {
    for (const [f, s] of baked) {
      const p = points(s.outline!);
      expect(p.length, f).toBeGreaterThanOrEqual(40);
      for (const [x, y] of p) {
        expect(Number.isFinite(x) && Number.isFinite(y), f).toBe(true);
        expect(x, f).toBeGreaterThanOrEqual(0);
        expect(x, f).toBeLessThanOrEqual(100);
        expect(y, f).toBeGreaterThanOrEqual(0);
        expect(y, f).toBeLessThanOrEqual(100);
      }
    }
  });

  test('each silhouette hugs its device: extents within ±0.5 % of the device box (§8.6)', () => {
    for (const [f, s] of baked) {
      const p = points(s.outline!);
      const xs = p.map((q) => q[0]);
      const ys = p.map((q) => q[1]);
      const [t, r, b, l] = s.clip!.split(' ').map(parseFloat);
      expect(Math.abs(Math.min(...xs) - l), `${f} left`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(Math.max(...xs) - (100 - r)), `${f} right`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(Math.min(...ys) - t), `${f} top`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(Math.max(...ys) - (100 - b)), `${f} bottom`).toBeLessThanOrEqual(0.5);
    }
  });

  test('only baked phones are clipped', () => {
    for (const [f, s] of Object.entries(staging)) {
      if (s.outline || s.clip) expect(s.frame, f).toBe('phone-baked');
    }
  });
});

describe('GIF posters: complete, representative states (checked by eye on contact sheets)', () => {
  const reviewed: Record<string, number> = {
    'xVY62d93p5rA2uqmmKmIQwjR8I.gif': 330,
    '0JYHrpqh8iEliclxggLD75ZEjk0.gif': 190,
    'aOQ6T1UV764GiQaZId5sGFokWHg.gif': 135,
    '0lWQvXlWN92Ca4YkYqStcDEKY.gif': 210,
    'fvgOb7paqb8aI3RLh9ZvVpZoU8.gif': 108,
    'sXzdMl4SEFeL4sF51iLLjSHVoDo.gif': 24,
    'LDyuw9DTp9W6eRcAL624pBSTJHU.gif': 60,
    'so2bh2Z1W0CGtqzMd31ce39P24g.gif': 55,
    'n8B6UjNXYmQuUj8qsFbQGT75Vdo.gif': 56,
    'hc5LSNViBiB98sAACx272BNZYw.gif': 50,
  };
  test('every GIF has a reviewed poster frame inside the file', () => {
    for (const [f, s] of Object.entries(staging)) {
      if (!s.gif) continue;
      expect(reviewed[f], `${f} has no reviewed poster`).toBeDefined();
      expect(s.gif.poster, f).toBe(reviewed[f]);
      expect(s.gif.poster, f).toBeLessThan(s.gif.frames);
      expect(facts(f).format, f).toBe('GIF');
    }
  });
});

describe('GIF stills (SPEC-V2 §5.1, §6.3)', () => {
  test('the home cards\' stills: Cloudflare opens on frame 0, CSBS on its complete "Before" hold (17)', () => {
    expect(staging['xVY62d93p5rA2uqmmKmIQwjR8I.gif'].gif?.still).toBe(0);
    expect(staging['hc5LSNViBiB98sAACx272BNZYw.gif'].gif?.still).toBe(17);
  });
});

describe('v2 frames (§6.3)', () => {
  test('no browser bar, "before" surround or section cut is staged any more', () => {
    for (const [f, s] of Object.entries(staging)) {
      expect(['browser', 'before'], f).not.toContain(s.frame as string);
      expect('compare' in s, f).toBe(false);
    }
  });
  test('the desktop captures and the legacy screens fall back to the plate; their GIF and zoom facts are kept', () => {
    for (const f of ['xVY62d93p5rA2uqmmKmIQwjR8I.gif', '0lWQvXlWN92Ca4YkYqStcDEKY.gif', 'kDWwW64PagR7INZeCK4xW3Duw.mp4', 'pIpSTafpDbOaomutvkKp5sbo0.png']) {
      expect(staging[f]?.frame, f).toBeUndefined();
    }
    expect(staging['lR8M0Y29rJGG4GIE3nmmHsmo08.jpg']).toEqual({ zoom: 'deep' });
    expect(staging['0NxDsXYd3Emz4a15bzaYYrGgqpc.jpg']).toEqual({ frame: 'plate', zoom: 'deep' }); // over her block's 'bare'
  });
});

describe('media-lib (build-time helpers)', () => {
  test('transparency is read from the file header', () => {
    expect(hasAlpha('ynF3JX3AYbXmF5u4ZKwl04aGc.png')).toBe(true); // the Cloudflare laptop (transparent)
    expect(hasAlpha('iaZFTmw1LjJ6sFQCiaDCjYl5wOU.jpg')).toBe(false);
    expect(hasAlpha('hc5LSNViBiB98sAACx272BNZYw.gif')).toBe(false);
  });
  test('kinds, clock, enlargeable, facts', () => {
    expect(kindOf('xVY62d93p5rA2uqmmKmIQwjR8I.gif')).toBe('gif');
    expect(kindOf('kDWwW64PagR7INZeCK4xW3Duw.mp4')).toBe('video');
    expect(kindOf('WgCbjKzHjiwauZbYEdrJmoKdl7Q.jpg')).toBe('image');
    expect(clock(47.8)).toBe('0:48');
    expect(clock(125)).toBe('2:05');
    expect(enlargeable('UHWtZDl7VBaFhCnX2PHWVnA.webp')).toBe(false); // a logo, not a figure
    expect(enlargeable('lR8M0Y29rJGG4GIE3nmmHsmo08.jpg')).toBe(true);
    // the facts a plate is built from: real format by magic bytes, native size from dims.json
    expect(facts('WgCbjKzHjiwauZbYEdrJmoKdl7Q.jpg')).toMatchObject({ w: 3526, h: 1005, format: 'PNG', src: '/media/WgCbjKzHjiwauZbYEdrJmoKdl7Q.jpg' });
  });
  test('containRect centres a layer inside its stage padding', () => {
    expect(containRect(1.6, 1.6, 8)).toEqual({ l: 8, t: 8, w: 84, h: 84 });
    const tall = containRect(1, 2, 0); // a square in a 2:1 box
    expect(tall.h).toBe(100);
    expect(tall.w).toBe(50);
    expect(tall.l).toBe(25);
  });
});

describe('feature renderers per case (§6.2)', () => {
  const sectionOf = (slug: string, id: string) => {
    const cs = cases.find((c) => c.slug === slug)!;
    return cs.sections.find((s) => s.id === id)!;
  };
  const featureMedia = (blocks: Block[], indices: number[]) =>
    indices.map((i) => {
      const b = blocks[i];
      return b.t === 'feature' ? fileOf(b.media[0]).slice(0, 6) : '';
    });

  test('Cloudflare W1–W4: four stacked features (W4 is her final screen, lR8M0Y)', () => {
    const sec = sectionOf('cloudflare', 'prototype');
    const groups = groupFeatures(sec.blocks).filter((g) => g.kind === 'block' && g.renderer);
    expect(groups.map((g) => (g.kind === 'block' ? g.renderer : ''))).toEqual(['stacked', 'stacked', 'stacked', 'stacked']);
    const last = sec.blocks[groups[3].kind === 'block' ? groups[3].index : 0];
    expect(last.t === 'feature' && fileOf(last.media[0])).toBe('lR8M0Y29rJGG4GIE3nmmHsmo08.jpg');
  });

  test('PFF Highlights: one player run of 5 (1 GIF + 4 MP4)', () => {
    const sec = sectionOf('pff', 'highlights');
    const runs = groupFeatures(sec.blocks).filter((g) => g.kind === 'run');
    expect(runs.length).toBe(1);
    const run = runs[0];
    expect(run.kind === 'run' && run.renderer).toBe('player');
    const idx = run.kind === 'run' ? run.indices : [];
    expect(idx.length).toBe(5);
    expect(featureMedia(sec.blocks, idx)).toEqual(['0lWQvX', 'kDWwW6', 'TJ24G6', 'Eh8LAs', 'HuYD94']);
  });

  test('U-Up and Educademy: phone walkthroughs (Educademy returns to so2bh2)', () => {
    const uup = cases.find((c) => c.slug === 'u-up')!;
    const edu = cases.find((c) => c.slug === 'educademy')!;
    const phoneRun = (cs: typeof uup) => {
      for (const sec of cs.sections) {
        const run = groupFeatures(sec.blocks).find((g) => g.kind === 'run' && g.renderer === 'phone');
        if (run && run.kind === 'run') return featureMedia(sec.blocks, run.indices);
      }
      return [];
    };
    expect(phoneRun(uup)).toEqual(['fvgOb7', 'sXzdMl', 'LDyuw9']);
    expect(phoneRun(edu)).toEqual(['so2bh2', 'n8B6Uj', 'so2bh2']);
  });

  test('CSBS 01–04: split rows; 01 bleeds right, 02 (flipped) bleeds left — each file is cropped at that edge', () => {
    const sec = sectionOf('csbs', 'prototype');
    const singles = groupFeatures(sec.blocks).filter((g) => g.kind === 'block' && g.renderer);
    expect(singles.map((g) => (g.kind === 'block' ? g.renderer : ''))).toEqual(['split', 'split', 'split', 'split']);
    const bleeds = singles.map((g) => {
      const b = sec.blocks[g.kind === 'block' ? g.index : 0];
      return b.t === 'feature' ? [staging[fileOf(b.media[0])]?.bleed, !!b.flip] : [];
    });
    expect(bleeds).toEqual([['right', false], ['left', true], [undefined, false], [undefined, true]]);
    // a bleed is always on the side the figure sits against in its row: right in a normal row, left in a flipped one
    for (const [side, flip] of bleeds) if (side) expect(side).toBe(flip ? 'left' : 'right');
  });
});

describe('per-file staging decisions checked against her original pages', () => {
  test('logo material composed on white sits on a white `soft` ground (its white canvas vanishes, as on her site)', () => {
    expect(staging['cVgfb0s0hG7fYwQ76o8ctXWHqe8.png']).toMatchObject({ frame: 'soft' });
    expect(facts('cVgfb0s0hG7fYwQ76o8ctXWHqe8.png').format).toBe('PNG');
    expect(hasAlpha('cVgfb0s0hG7fYwQ76o8ctXWHqe8.png')).toBe(true); // transparent, with one white logo box inside
  });
  test('text-bearing artefacts that need the wide area stay legible (her page gave them ≈ 430 px / 250 px each)', () => {
    for (const f of ['ah6Xf97OKA9xBM9n64Z5qtdWmQg.jpg', 'yLHVdvapLHy1NeiXIk5N40FOF8.jpg']) expect(staging[f]?.wide, f).toBe(true);
    for (const f of ['L2rNvBTpjcL8sFrG805usBfPg.png', 'AsmhYZ4yHfi7hGF0yfEI44gXUY.png', 'nEWiq0mcXzcoXwQIWAaNrTXvA4.png', 'tmypcLaZrlWiXDWV5IsQHRdIIs0.png']) {
      expect(staging[f], f).toMatchObject({ frame: 'print', wide: true });
    }
  });
});

describe('GIF stills without ImageDecoder: the bytes up to the frame, composited (gif-scan.ts, gifuct.ts)', () => {
  const bytesOf = (f: string) => new Uint8Array(fs.readFileSync(path.join('public/media', f)));
  const same = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.prototype.every.call(a, (v: number, i: number) => v === b[i]);
  const gifs = Object.entries(staging).filter(([, s]) => s.gif);

  test('the scanner counts every frame of her GIFs (as staged) and ends each file at its trailer', () => {
    for (const [f, s] of gifs) {
      const buf = bytesOf(f);
      const st = newScan();
      expect(scanTo(buf, buf.length, Number.MAX_SAFE_INTEGER, st), f).toBe(buf.length);
      expect(st.frames, f).toBe(s.gif!.frames);
    }
  });

  test('the CSBS card still (frame 17) needs only the bytes up to it, and decodes exactly as from the whole file', () => {
    const buf = bytesOf('hc5LSNViBiB98sAACx272BNZYw.gif');
    const end = scanTo(buf, buf.length, 17, newScan());
    expect(end).toBeGreaterThan(0);
    expect(end).toBeLessThan(buf.length / 2);
    const cut = truncated(buf, end);
    expect(cut[cut.length - 1]).toBe(0x3b);
    const a = compositeFrame(cut, 17)!;
    const b = compositeFrame(buf, 17)!;
    expect(a.frame).toBe(17);
    expect([a.w, a.h]).toEqual([b.w, b.h]);
    expect(same(a.data, b.data)).toBe(true);
    // a complete frame: every pixel painted (her capture has no transparent hole)
    let transparent = 0;
    for (let i = 3; i < a.data.length; i += 4) if (a.data[i] === 0) transparent++;
    expect(transparent).toBe(0);
  });

  test('a stream is read only until the frame has ended, then cancelled (frame 0 of the 6 MB Cloudflare GIF)', async () => {
    const buf = bytesOf('xVY62d93p5rA2uqmmKmIQwjR8I.gif');
    let pulled = 0;
    let cancelled = false;
    const CHUNK = 64 * 1024;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (pulled >= buf.length) { c.close(); return; }
        c.enqueue(buf.slice(pulled, pulled + CHUNK));
        pulled += CHUNK;
      },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    const got = await readThrough(body, 0);
    expect(got).not.toBeNull();
    expect(cancelled).toBe(true);
    expect(pulled).toBeLessThan(buf.length / 4);
    const end = scanTo(buf, buf.length, 0, newScan());
    expect(same(got!, truncated(buf, end))).toBe(true);
    expect(compositeFrame(got!, 0)?.frame).toBe(0);
  });

  test('painting from colour indices equals gifuct-js\'s own RGBA patches, composited (U-Up sXzdMl, its poster 24)', () => {
    const buf = bytesOf('sXzdMl4SEFeL4sF51iLLjSHVoDo.gif');
    const gif = parseGIF(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
    const W = gif.lsd.width, H = gif.lsd.height;
    const ref = new Uint8ClampedArray(W * H * 4);
    const frames = gif.frames.filter((f) => 'image' in f);
    for (let i = 0; i <= 24; i++) {
      const fr = decompressFrame(frames[i] as Parameters<typeof decompressFrame>[0], gif.gct, true);
      const d = fr.dims;
      for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
        const s = (y * d.width + x) * 4, o = ((y + d.top) * W + x + d.left) * 4;
        if (fr.patch[s + 3]) ref.set(fr.patch.subarray(s, s + 4), o);
      }
    }
    expect(same(compositeFrame(buf, 24)!.data, ref)).toBe(true);
  });

  test('a frame past the end clamps to the last frame; bytes that are no GIF decode to nothing', () => {
    const buf = bytesOf('sXzdMl4SEFeL4sF51iLLjSHVoDo.gif');
    const frames = staging['sXzdMl4SEFeL4sF51iLLjSHVoDo.gif'].gif!.frames;
    expect(compositeFrame(buf, frames + 50)?.frame).toBe(frames - 1);
    expect(compositeFrame(new Uint8Array([1, 2, 3, 4]), 0)).toBeNull();
  });
});
