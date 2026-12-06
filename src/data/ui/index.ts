/**
 * ui/ · v2 WP0 (SPEC-V2 §8.2). EVERY UI word we add ("chrome") lives here, one file per section; her words never do
 * (they are in src/content/*). Import as `import { ui, fill } from '../data/ui'`.
 *
 * WP0 seeded every file; from then on each file belongs to the package named in its header (SPEC-V2 §7.3), and a
 * package adds keys to its own file only. Arrow glyphs → ← ↗ are not in the fonts: render them with <Icon>, never in
 * these strings. Placeholders use {name}; fill them with fill().
 */
import { site } from './site';
import { nav } from './nav';
import { footer } from './footer';
import { notFound } from './notFound';
import { hero } from './hero';
import { home } from './home';
import { caseUi } from './case';
import { media } from './media';
import { about } from './about';
import { play } from './play';
import { og } from './og';

export const ui = { site, nav, footer, notFound, hero, home, case: caseUi, media, about, play, og };

/** Fill {placeholders}: fill('Image {i} of {n}', { i: 1, n: 4 }). Unknown names are left as they are. */
export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
