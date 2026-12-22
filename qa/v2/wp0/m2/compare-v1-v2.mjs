#!/usr/bin/env node
/**
 * v1 → v2 content comparison (v2 WP0 M2). Demolition must not lose anything of hers, so this compares every page of
 * the v1 reference build with this repo's dist/:
 *
 *   text   every piece of her text v1 rendered inside [data-v] (with v1's [data-chrome] removed and its skim joiners
 *          split into pieces) must still render inside a [data-v] element of v2 — on the same page, or (reported as
 *          "moved") on another page. v1's own chrome (sheet numbers, title blocks, key plan labels, levels, palette)
 *          never carried data-v, so it is not compared.
 *   media  every /media/ file a v1 page references (src, data-src, srcset, poster, preload, <noscript> twins, inline
 *          scripts) must still be referenced by v2 — same page, or elsewhere ("moved").
 *   links  every external href (http, https, mailto) of a v1 page must still be an href in v2 — same page, or elsewhere.
 *
 * Usage: node qa/v2/wp0/m2/compare-v1-v2.mjs [v1-dist] [v2-dist]   (defaults: the v1 reference build, ./dist)
 * Exit code 1 when anything is missing site-wide. The result is also written next to this script as
 * compare-v1-v2.result.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';

const V1 = path.resolve(process.argv[2] ?? '/home/user/v2-wt/v1-ref/dist');
const V2 = path.resolve(process.argv[3] ?? 'dist');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGES = ['index', 'about', 'fun', '404', 'cloudflare', 'pff', 'csbs', 'u-up', 'orbit', 'educademy'];
const SEP = '\u0001';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'" };
const decode = (s) => s
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
    if (e in ENT) return ENT[e];
    if (/^#x/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (/^#\d/.test(e)) return String.fromCodePoint(parseInt(e.slice(1), 10));
    return m;
  });
/** visible text: tags removed (a <br> is a space), entities decoded, soft hyphens / zero-width removed, collapsed */
const text = (html) => decode(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''))
  .replace(/[\u00ad\u200b\u200c\u200d\u2060]/g, '')
  .replace(/[\s\u00a0\u202f]+/g, ' ')
  .trim();

function load(dir, page) {
  const raw = fs.readFileSync(path.join(dir, `${page}.html`), 'utf8');
  const root = parse(raw, { comment: false, blockTextElements: { script: true, style: true, noscript: true } });
  return { raw, root };
}

/** Her text: each [data-v] element (outermost or nested), chrome removed, skim joiners split into pieces. */
function herPieces(root) {
  const out = [];
  for (const el of root.querySelectorAll('[data-v]')) {
    const self = parse(el.outerHTML, { comment: false }).firstChild;
    for (const c of self.querySelectorAll('[data-chrome]')) c.replaceWith(c.hasAttribute('data-join') ? SEP : '');
    for (const p of text(self.innerHTML.replaceAll(SEP, ` ${SEP} `)).split(SEP).map((s) => s.trim()).filter(Boolean)) out.push(p);
  }
  return out;
}
const mediaOf = (raw) => new Set([...raw.matchAll(/\/media\/([A-Za-z0-9_-]+\.[A-Za-z0-9]+)/g)].map((m) => m[1]));
const externalHrefs = (root) => new Set(root.querySelectorAll('a[href]').map((a) => decode(a.getAttribute('href'))).filter((h) => /^(https?:|mailto:)/i.test(h)));

const v1 = Object.fromEntries(PAGES.map((p) => [p, load(V1, p)]));
const v2 = Object.fromEntries(PAGES.map((p) => [p, load(V2, p)]));
const v2Text = Object.fromEntries(PAGES.map((p) => [p, herPieces(v2[p].root)]));
const v2Media = Object.fromEntries(PAGES.map((p) => [p, mediaOf(v2[p].raw)]));
const v2Links = Object.fromEntries(PAGES.map((p) => [p, externalHrefs(v2[p].root)]));
const allV2Media = new Set(PAGES.flatMap((p) => [...v2Media[p]]));
const allV2Links = new Set(PAGES.flatMap((p) => [...v2Links[p]]));

const result = { v1: V1, v2: V2, pages: {}, totals: { text: 0, media: 0, links: 0, moved: 0, missing: 0 }, missing: [] };
for (const page of PAGES) {
  const r = { text: { checked: 0, samePage: 0, moved: [], missing: [] }, media: { checked: 0, samePage: 0, moved: [], missing: [] }, links: { checked: 0, samePage: 0, moved: [], missing: [] } };
  // text
  for (const piece of new Set(herPieces(v1[page].root))) {
    r.text.checked++;
    if (v2Text[page].some((t) => t.includes(piece))) { r.text.samePage++; continue; }
    const where = PAGES.filter((p) => p !== page && v2Text[p].some((t) => t.includes(piece)));
    if (where.length) r.text.moved.push({ piece: piece.slice(0, 120), to: where });
    else r.text.missing.push(piece);
  }
  // media
  for (const f of mediaOf(v1[page].raw)) {
    r.media.checked++;
    if (v2Media[page].has(f)) r.media.samePage++;
    else if (allV2Media.has(f)) r.media.moved.push({ file: f, to: PAGES.filter((p) => v2Media[p].has(f)) });
    else r.media.missing.push(f);
  }
  // external links
  for (const h of externalHrefs(v1[page].root)) {
    r.links.checked++;
    if (v2Links[page].has(h)) r.links.samePage++;
    else if (allV2Links.has(h)) r.links.moved.push({ href: h, to: PAGES.filter((p) => v2Links[p].has(h)) });
    else r.links.missing.push(h);
  }
  result.pages[page] = r;
  result.totals.text += r.text.checked;
  result.totals.media += r.media.checked;
  result.totals.links += r.links.checked;
  for (const k of ['text', 'media', 'links']) {
    result.totals.moved += r[k].moved.length;
    result.totals.missing += r[k].missing.length;
    for (const m of r[k].missing) result.missing.push({ page, kind: k, what: m });
  }
}

fs.writeFileSync(path.join(HERE, 'compare-v1-v2.result.json'), `${JSON.stringify(result, null, 2)}\n`);
const pad = (s, n) => String(s).padEnd(n);
console.log(`v1 ${V1}\nv2 ${V2}\n`);
console.log(`${pad('page', 12)}${pad('text (same/moved/missing)', 30)}${pad('media', 22)}links`);
for (const [p, r] of Object.entries(result.pages)) {
  const f = (x) => `${x.checked}: ${x.samePage}/${x.moved.length}/${x.missing.length}`;
  console.log(`${pad(p, 12)}${pad(f(r.text), 30)}${pad(f(r.media), 22)}${f(r.links)}`);
}
for (const [p, r] of Object.entries(result.pages)) {
  for (const k of ['text', 'media', 'links']) for (const m of r[k].moved) console.log(`  moved   ${p} ${k}: ${JSON.stringify(m)}`);
}
for (const m of result.missing) console.log(`  MISSING ${m.page} ${m.kind}: ${String(m.what).slice(0, 160)}`);
const t = result.totals;
console.log(`\n${t.text} text pieces, ${t.media} media references, ${t.links} external links checked: ${t.moved} moved to another page, ${t.missing} missing.`);
process.exit(t.missing ? 1 : 0);
