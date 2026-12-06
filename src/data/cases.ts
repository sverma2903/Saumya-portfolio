/**
 * cases.ts · v2 WP0 (SPEC-V2 §8.1). The six case studies as the site lists them, replacing v1's data/sheets.ts (which
 * lives on, untouched, until WP0 M2 retires it):
 *
 *   STAGES / COVERS / plateLayers   her case-cover stages and plates (16:9 here; phones switch to 4:3 in CSS)
 *   caseEntries                     one entry per case, in her order (content/site.ts `cases`):
 *                                     · selected (her four home cards): her card title and text, [eyebrow, date], and
 *                                       her card's cover, logo, tone and fit
 *                                     · further (Orbit, Educademy, from her Play items): her Play title, her line,
 *                                       [Context, Timeline], and her Play media as the mini thumbnail
 *   caseEntry(slug) · deckOf(slug) · nextCase(slug) · caseRefs()
 *
 * EVERY string selected from her text is a VerbatimRef, test-enforced to be an exact substring of its declared source
 * (tests/data/substrings.test.ts, through caseRefs()). Nothing here is written as hers.
 */
import { cases, play, selected } from '../content/site';
import { m, type Media } from '../lib/blocks';
import { ref, type CaseSlug, type VerbatimRef } from '../lib/verbatim';

export interface PlateLayer {
  file: string;
  /** 'contain' (default) or 'fill' (only when the layer's native aspect equals the box aspect) */
  fit?: 'contain' | 'fill';
  /** % inset for a contained layer (stage margin) */
  pad?: number;
}
export interface CoverPlate {
  layers: PlateLayer[];   // bottom → top
  stage: string;          // CSS background (her stage, exact)
  aspect: number;         // box w/h: the case cover is 16:9 (4:3 below 640 px, in CSS)
}

const A16x9 = 16 / 9;

/** Her case-cover stages, exact. */
export const STAGES = {
  cloudflare: 'linear-gradient(180deg, #fdc07c 0%, #ffa07d 100%)',
  pff: 'linear-gradient(160deg, #c0d4ce 0%, #cad7cc 55%, #d7dac9 100%)', // CSS equivalent of her flat-gradient bitmap GhlckHHG…png
  csbs: '#4878aa',                                                       // flat: the GIF edge is flat, a gradient shows a seam
  'u-up': 'linear-gradient(180deg, #61324e 0%, #3c2841 100%)',
  orbit: '#a26666',                                                      // + her backdrop bitmap T8tenC… as the plate's bottom layer
  educademy: '#bbb3fa',
} as const satisfies Record<CaseSlug, string>;

export const COVERS: Record<CaseSlug, CoverPlate> = {
  cloudflare: { layers: [{ file: 'ynF3JX3AYbXmF5u4ZKwl04aGc.png', pad: 8 }], stage: STAGES.cloudflare, aspect: A16x9 },
  pff: { layers: [{ file: 'NfispiNGsXrWqGyPllkA6wjliKo.png', pad: 6 }], stage: STAGES.pff, aspect: A16x9 },
  csbs: { layers: [{ file: 'hc5LSNViBiB98sAACx272BNZYw.gif', pad: 0 }], stage: STAGES.csbs, aspect: A16x9 },
  'u-up': { layers: [{ file: 'y8vKVnSvce5bLvmSJjZXBbMPNWU.png', pad: 7 }], stage: STAGES['u-up'], aspect: A16x9 },
  orbit: {
    layers: [
      { file: 'T8tenCXKluVSCNxnIJ2yBvycmw.jpg', pad: 0 },   // backdrop, contained at full width (letterbox is seamless on #a26666)
      { file: 'IJYwPa4qI0oYO2wGbVxyxwzlZOM.png', pad: 9 },  // laptop
    ],
    stage: STAGES.orbit,
    aspect: A16x9,
  },
  educademy: { layers: [{ file: 'J07qObGcr5c64oNlhZc7sblQE.png', pad: 6 }], stage: STAGES.educademy, aspect: A16x9 },
};

/** A cover plate's layers as Media objects (with their per-layer pad/fit) for <Plate layers=…>. */
export function plateLayers(p: CoverPlate): (Media & { pad?: number; fit?: 'contain' | 'fill' })[] {
  return p.layers.map((l) => ({ ...m(l.file), pad: l.pad, fit: l.fit }));
}

export type CardFit = 'shot' | 'cover' | 'contain';
export type MiniLayer = Media & { pad?: number; fit?: 'cover' | 'contain' };

export interface CaseEntry {
  slug: CaseSlug;
  href: `/${CaseSlug}`;
  group: 'selected' | 'further';
  /** her title for the case where it is listed: her home-card title (selected) or her Play title (further) */
  title: VerbatimRef;
  /** her one line: her home-card text (selected), or a sentence of hers from the case (further) */
  line: VerbatimRef;
  /** selected: [her eyebrow, the date part of her Role]; further: [her Context, her Timeline] */
  tags: VerbatimRef[];
  /** selected: her home card (site.ts `selected`) */
  card?: { cover: Media; logo: Media; tone: string; fit: CardFit };
  /** further: her Play item's media as a thumbnail (site.ts `play.items`) */
  mini?: { layers: MiniLayer[]; tone: string };
}

const caseOf = (slug: CaseSlug) => cases.find((c) => c.slug === slug)!;

/** Her eyebrow (the case header sets it in capitals) and the time part of her "Role" ("Sole designer, Mar 2026" → "Mar 2026"). */
function selectedTags(slug: CaseSlug): VerbatimRef[] {
  const cs = caseOf(slug);
  const role = cs.meta.find(([k]) => k === 'Role')?.[1] ?? '';
  const when = role.includes(', ') ? role.slice(role.indexOf(', ') + 2) : '';
  return [ref(slug, cs.eyebrow, 'eyebrow'), ...(when ? [ref(slug, when, 'meta › Role')] : [])];
}
/** Her meta values for Context, then Timeline. */
function furtherTags(slug: CaseSlug): VerbatimRef[] {
  const cs = caseOf(slug);
  return (['Context', 'Timeline'] as const).flatMap((k) => {
    const v = cs.meta.find(([key]) => key === k)?.[1];
    return v ? [ref(slug, v, `meta ${k}`)] : [];
  });
}

/** Her one line for the two further cases (their `description` is a context tag, not a sentence). */
const FURTHER_LINE: Partial<Record<CaseSlug, VerbatimRef>> = {
  orbit: ref('orbit', 'We designed a web-based tool that helps faculty track their workload, understand when to say yes to new commitments, and better balance teaching, service, and research.', 'overview › Design Solution › p'),
  educademy: ref('educademy', 'The COVID-19 pandemic disrupted traditional schooling in India, revealing a lack of structured tools to support digital learning.', 'overview › Problem › lede'),
};

function entry(slug: CaseSlug): CaseEntry {
  const href = `/${slug}` as const;
  const si = selected.findIndex((s) => s.slug === slug);
  if (si >= 0) {
    const s = selected[si];
    return {
      slug, href, group: 'selected',
      title: ref('site', s.title, `selected[${si}].title`),
      line: ref('site', s.text, `selected[${si}].text`),
      tags: selectedTags(slug),
      card: { cover: s.cover, logo: s.logo, tone: s.tone, fit: s.fit as CardFit },
    };
  }
  const pi = play.items.findIndex((p) => p.href === href);
  if (pi < 0 || !FURTHER_LINE[slug]) throw new Error(`cases.ts: ${slug} is neither a home card nor a Play item`);
  const p = play.items[pi];
  // Orbit: her backdrop fills the thumbnail (her `fit: cover`) under the laptop, contained with a 7 % inset;
  // Educademy: her phone image contained
  const layers: MiniLayer[] = p.media.length > 1
    ? [{ ...p.media[0], fit: p.fit === 'cover' ? 'cover' : 'contain' }, ...p.media.slice(1).map((x) => ({ ...x, fit: 'contain' as const, pad: 7 }))]
    : [{ ...p.media[0], fit: 'contain' }];
  return {
    slug, href, group: 'further',
    title: ref('site', p.title, `play.items[${pi}].title`),
    line: FURTHER_LINE[slug]!,
    tags: furtherTags(slug),
    mini: { layers, tone: p.tone },
  };
}

/** Every case, in her order (content/site.ts `cases`). */
export const caseEntries: CaseEntry[] = cases.map((c) => entry(c.slug as CaseSlug));

export function caseEntry(slug: string): CaseEntry {
  const e = caseEntries.find((x) => x.slug === slug);
  if (!e) throw new Error(`cases.ts: no case ${slug}`);
  return e;
}

/** Orbit and Educademy take their line as the deck and meta description (their `description` is a context tag). */
export const DECK_FROM_INDEX: CaseSlug[] = ['orbit', 'educademy'];
export function deckOf(slug: CaseSlug): { text: string; fromIndex: boolean } {
  if (DECK_FROM_INDEX.includes(slug)) return { text: caseEntry(slug).line.text, fromIndex: true };
  return { text: caseOf(slug).description, fromIndex: false };
}

/** The case after this one (her order, cycling). */
export function nextCase(slug: CaseSlug): CaseSlug {
  const order = cases.map((c) => c.slug as CaseSlug);
  return order[(order.indexOf(slug) + 1) % order.length];
}

/** Every VerbatimRef in this file (tests/data/substrings.test.ts). */
export function caseRefs(): { where: string; ref: VerbatimRef }[] {
  return caseEntries.flatMap((e) => [
    { where: `${e.slug} · title`, ref: e.title },
    { where: `${e.slug} · line`, ref: e.line },
    ...e.tags.map((t, i) => ({ where: `${e.slug} · tags[${i}]`, ref: t })),
  ]);
}
