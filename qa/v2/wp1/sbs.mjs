#!/usr/bin/env node
/** Side by side for review: node qa/v2/wp1/sbs.mjs <left.png> <right.png> <out.png> [scale] (magenta gutter, top-aligned) */
import sharp from 'sharp';
const [l, r, out, s = '1'] = process.argv.slice(2);
const load = async (f) => { const img = sharp(f); const m = await img.metadata(); const w = Math.round(m.width * +s), h = Math.round(m.height * +s); return { buf: await img.resize(w, h).png().toBuffer(), w, h }; };
const [a, b] = await Promise.all([load(l), load(r)]);
await sharp({ create: { width: a.w + b.w + 12, height: Math.max(a.h, b.h), channels: 3, background: '#ff00ff' } })
  .composite([{ input: a.buf, left: 0, top: 0 }, { input: b.buf, left: a.w + 12, top: 0 }]).png().toFile(out);
console.log('saved', out);
