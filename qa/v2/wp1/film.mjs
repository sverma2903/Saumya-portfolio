/** qa/v2/wp1/film.mjs · a filmstrip of the hero timeline, frozen at steps: node qa/v2/wp1/film.mjs <t|press> <out.png> <ms,ms,…> [--port=N] */
import { withServer, browser, closeBrowser } from '../../../tools/shoot.mjs';
import sharp from 'sharp';
const [kind, out, list] = process.argv.slice(2);
process.env.SHOOT_PORT = (process.argv.find((a) => a.startsWith('--port=')) ?? '--port=4713').slice(7);
const times = list.split(',').map(Number);
const tiles = [];
await withServer(async (base) => {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  for (const t of times) {
    const pg = await ctx.newPage();
    await pg.goto(`${base}/?hero=${kind}:${t}`, { waitUntil: 'load' });
    await pg.waitForFunction(() => window.__hero);
    await pg.evaluate(() => window.__hero.whenSettled());
    await pg.waitForFunction(() => getComputedStyle(document.querySelector('.hero__stage canvas')).opacity === '1', null, { timeout: 10000 }).catch(() => {});
    await pg.waitForTimeout(200);
    tiles.push(await pg.screenshot({ clip: { x: 740, y: 200, width: 540, height: 580 } }));
    await pg.close();
  }
});
await closeBrowser();
const W = 270, H = 290;
const imgs = await Promise.all(tiles.map((t) => sharp(t).resize(W, H).toBuffer()));
const cols = Math.min(6, imgs.length), rows = Math.ceil(imgs.length / cols);
await sharp({ create: { width: cols * W, height: rows * H, channels: 3, background: '#fff' } })
  .composite(imgs.map((input, i) => ({ input, left: (i % cols) * W, top: Math.floor(i / cols) * H }))).toFile(out); // format from the extension (.png, .webp)
console.log('saved', out);
