#!/usr/bin/env node
/**
 * tools/build-fonts.mjs · v2 WP0 (SPEC-V2 §2.1). Writes the four self-hosted font files astro.config.mjs serves, and
 * their licence texts, from the two fontsource packages:
 *
 *   sv-serif-roman.woff2   Source Serif 4 (opsz file) → instanced at opsz 36, wght 300–600, renamed "SV Serif", subset
 *   sv-serif-italic.woff2  the same for the italic
 *   inter-roman.woff2      Inter (wght 100–900), subset only
 *   inter-italic.woff2     Inter italic (wght 100–900), subset only
 *   OFL-source-serif-4.txt / OFL-inter.txt   the packages' LICENSE files (with a note on the modified serif)
 *
 *   node tools/build-fonts.mjs          (npm run fonts) regenerate src/assets/fonts/*
 *   node tools/build-fonts.mjs --list   print the character set only
 *
 * Needs python3 with fontTools and brotli. The serif is only ever set at 22 px and up, so its optical size is pinned to
 * the display cut (36) instead of shipping the 2-axis file. Adobe reserves the font name "Source" (OFL Reserved Font
 * Name), so the modified serif is renamed "SV Serif" in every name record that carries the family or PostScript name
 * (IDs 1/3/4/6/16/17/21/22/25, and the named-instance PostScript names); the copyright and licence records are kept.
 *
 * Kept in every file: printable ASCII (U+0020–007E) plus every other character found anywhere in src/ (her content,
 * the chrome copy, scripts, comments: the set errs on the generous side), each only where the font has it; every
 * OpenType layout feature with the glyphs it reaches; the weight axis; hinting; all name records. Outlines are copied,
 * never redrawn. The subset flags are v1's (tools/subset-fonts.mjs, which this replaces).
 *
 * tests/dist/fonts.test.ts fails when a character on a built page is in a source font but not in its file (new copy
 * with a new character): run `npm run fonts`, then rebuild.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src', 'assets', 'fonts');
const NM = path.join(ROOT, 'node_modules');
const SERIF = '@fontsource-variable/source-serif-4';
const INTER = '@fontsource-variable/inter';

/** output name → { source file in node_modules, instance (serif only) } */
export const FONTS = {
  'sv-serif-roman.woff2': { src: `${SERIF}/files/source-serif-4-latin-opsz-normal.woff2`, instance: true },
  'sv-serif-italic.woff2': { src: `${SERIF}/files/source-serif-4-latin-opsz-italic.woff2`, instance: true },
  'inter-roman.woff2': { src: `${INTER}/files/inter-latin-wght-normal.woff2` },
  'inter-italic.woff2': { src: `${INTER}/files/inter-latin-wght-italic.woff2` },
};
const LICENSES = {
  'OFL-source-serif-4.txt': {
    from: `${SERIF}/LICENSE`,
    note:
      'SV Serif (sv-serif-roman.woff2, sv-serif-italic.woff2) is a Modified Version of Source Serif 4\n' +
      '(© 2014 - 2021 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name ‘Source’),\n' +
      'taken from the fontsource package @fontsource-variable/source-serif-4: instanced at opsz 36 and wght 300–600,\n' +
      'subset, and renamed so that it does not use the Reserved Font Name. It is distributed under the same licence.\n',
  },
  'OFL-inter.txt': {
    from: `${INTER}/LICENSE`,
    note: 'inter-roman.woff2 and inter-italic.woff2 are subsets of Inter, from the fontsource package @fontsource-variable/inter.\n',
  },
};

const TEXT = /\.(ts|js|mjs|astro|json|css|md|svg|html)$/i;
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (TEXT.test(e.name)) out.push(p);
  }
  return out;
}

/** printable ASCII + every non-ASCII code point in src/ */
export function codepoints() {
  const set = new Set();
  for (let c = 0x20; c <= 0x7e; c++) set.add(c);
  for (const f of walk(path.join(ROOT, 'src'))) for (const ch of fs.readFileSync(f, 'utf8')) { const c = ch.codePointAt(0); if (c > 0x7e) set.add(c); }
  return [...set].sort((a, b) => a - b);
}

/** fontTools.varLib.instancer: pin opsz to the display cut, keep wght 300–600, rename away from "Source" */
const INSTANCE_PY = `
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
src, dst = sys.argv[1], sys.argv[2]
# recalcTimestamp=False keeps head.modified from the source, so reruns are byte-identical (no spurious binary diffs)
t = instancer.instantiateVariableFont(TTFont(src, recalcTimestamp=False), {'opsz': 36, 'wght': (300, 600)})
for rec in t['name'].names:
    if rec.nameID in (0, 7, 13, 14):  # copyright, trademark, licence: kept as published
        continue
    s = rec.toUnicode()
    r = s.replace('Source Serif 4', 'SV Serif').replace('SourceSerif4', 'SVSerif')
    if r != s:
        rec.string = r
t.save(dst)
`;

const SUBSET_FLAGS = ['--flavor=woff2', '--layout-features=*', '--layout-scripts=*', '--name-IDs=*', '--name-languages=*', '--name-legacy', '--notdef-outline', '--legacy-kern'];

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const cps = codepoints();
  if (process.argv.includes('--list')) {
    console.log(cps.map((c) => `U+${c.toString(16).toUpperCase().padStart(4, '0')} ${String.fromCodePoint(c)}`).join('\n'));
    process.exit(0);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-fonts-'));
  const list = path.join(tmp, 'unicodes.txt');
  fs.writeFileSync(list, cps.map((c) => c.toString(16)).join(' '));
  const py = path.join(tmp, 'instance.py');
  fs.writeFileSync(py, INSTANCE_PY);
  try {
    let total = 0;
    for (const [name, { src, instance }] of Object.entries(FONTS)) {
      const from = path.join(NM, src);
      const to = path.join(OUT, name);
      let input = from;
      if (instance) {
        input = path.join(tmp, name.replace(/\.woff2$/, '.ttf'));
        execFileSync('python3', [py, from, input], { stdio: 'inherit' });
      }
      execFileSync('python3', ['-m', 'fontTools.subset', input, `--unicodes-file=${list}`, `--output-file=${to}`, ...SUBSET_FLAGS], { stdio: 'inherit' });
      const a = fs.statSync(from).size;
      const b = fs.statSync(to).size;
      total += b;
      console.log(`${name.padEnd(24)} ${(a / 1024).toFixed(1).padStart(6)} KB → ${(b / 1024).toFixed(1).padStart(6)} KB`);
    }
    for (const [name, { from, note }] of Object.entries(LICENSES)) {
      fs.writeFileSync(path.join(OUT, name), `${note}\n${fs.readFileSync(path.join(NM, from), 'utf8')}`);
    }
    console.log(`${cps.length} code points · ${(total / 1024).toFixed(1)} KB in all (${path.relative(ROOT, OUT)})`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
