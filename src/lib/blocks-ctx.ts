/**
 * blocks-ctx.ts · v2 (SPEC-V2 §6; WP0 M2 landed it, WP3 owns it). The contract between the Chapter and every block
 * component.
 *
 *   every block component:  interface Props { block: Extract<Block, { t: 'X' }>; ctx: BlockCtx }
 *   root element:           any tag, carrying {...blkAttrs('X', ctx)} → class "blk blk--X [is-wide | is-figure]
 *                           [blk--nested]", id = ctx.id, data-block = X
 *   her text:               every element whose text is hers carries `data-v`; chrome inside it carries `data-chrome`
 *   headings:               block `h` is always <h3>; every other title uses `h${ctx.hl}`
 *   tracks (§5.2):          prose, stats, callout and cta sit in the measure; media and cards that are neither wide nor
 *                           nested get `is-figure` (the figure column); whatever resolveWide() promotes gets `is-wide`
 */
import type { Block, CaseStudy, Section } from './blocks';
import { groupFeatures, type Group } from './features';
import { blockId, headingId, splitChildId } from './ids';
import { dimsOf, fileOf, stagingOf } from './staging';
import { decodeEntities, stripHtml } from './text';
import { fill, ui } from '../data/ui';

export interface BlockCtx {
  slug: string;                 // 'cloudflare'
  chapter: { index: number; id: string; label: string };   // index is 0-based
  id: string;                   // stable block id: `${section.id}-${i}` (split children: `${section.id}-${i}-l${j}` / `-r${j}`)
  headingId?: string;           // for `h`: `${section.id}-${slug(h)}` (deduplicated per page)
  hl: 3 | 4;                    // heading level for titles this block renders: 4 when an `h` precedes it in its chapter, else 3
  wide: boolean;                // resolved (block.wide || auto-promotion || staging)
  inSplit?: boolean;
  inRun?: boolean;              // member of a FeatureRun (WalkthroughPhone / WalkthroughPlayer)
  /** her nearest preceding `h` in the chapter (stripped), else the chapter label: the enlarge labels' context (§6.1) */
  context: string;
  /** a media block's pan-strip region names, keyed by stripsOf() ('row', or the item index): unique on the page */
  strips?: Record<string, string>;
}

/** Wide resolution (v1 logic, kept): explicit, staging, auto-promotion, and the always-wide block types. */
export function resolveWide(b: Block): boolean {
  switch (b.t) {
    case 'media': {
      if (b.wide) return true;
      if (b.items.some((m) => stagingOf(m).wide)) return true;
      if (b.items.length === 1) {
        const d = dimsOf(fileOf(b.items[0]));
        const [w, h] = d ?? [b.items[0].w, b.items[0].h];
        if (w >= 2000 && w / h >= 2.4) return true;
      }
      return false;
    }
    case 'cards':
      return (b.cols ?? 1) >= 4 || (b.variant === 'plain' && b.items.some((i) => i.img));
    case 'feature':
    case 'stories':
    case 'timeline':
    case 'insights':
    case 'split':
    case 'tabs':
    case 'concept':
      return true;
    default:
      return false;
  }
}

/**
 * Her chapter label repeats her first heading in that chapter (Cloudflare and others: "Reflection" / "Reflection"):
 * the label stays as the chapter's h2 for assistive tech and the contents list, but is visually hidden (§5.2).
 */
export function labelRepeatsHeading(section: Section): boolean {
  const first = section.blocks.find((b) => b.t === 'h');
  return !!first && first.t === 'h' && stripHtml(first.text) === stripHtml(section.label);
}

export interface ChapterCtx {
  section: Section;
  index: number;                // 0-based
  ctxs: BlockCtx[];             // index-aligned with section.blocks
  groups: Group[];              // feature runs (lib/features.ts)
}

/** Build every chapter's block contexts for a case. */
export function chapterCtxs(cs: CaseStudy): ChapterCtx[] {
  const usedHeadingIds = new Set<string>();
  const chapters = cs.sections.map((section, index): ChapterCtx => {
    let seenH = false;
    let context = stripHtml(section.label);
    const ctxs = section.blocks.map((b, i): BlockCtx => {
      const id = blockId(section.id, i);
      const hl: 3 | 4 = seenH ? 4 : 3;
      if (b.t === 'h') context = stripHtml(b.text);
      const ctx: BlockCtx = {
        slug: cs.slug,
        chapter: { index, id: section.id, label: section.label },
        id,
        hl,
        wide: resolveWide(b),
        context,
      };
      if (b.t === 'h') {
        seenH = true;
        ctx.headingId = headingId(section.id, b.text, usedHeadingIds);
      }
      return ctx;
    });
    return { section, index, ctxs, groups: groupFeatures(section.blocks) };
  });
  nameStrips(chapters);
  return chapters;
}

/** A pan strip a media block renders (Media.astro): 'row' for a gallery of phones, else the index of an item staged `strip`. */
export type StripKey = 'row' | number;

export function stripsOf(b: Block): StripKey[] {
  if (b.t !== 'media' || b.frame === 'soft') return [];
  const keys: StripKey[] = [];
  if (b.items.length > 1 && b.items.every((mm) => stagingOf(mm).frame === 'phone')) keys.push('row');
  b.items.forEach((mm, i) => { if (stagingOf(mm).strip) keys.push(i); });
  return keys;
}

/**
 * Every strip's region name on the page (each is a focusable named region while it scrolls, so the names must be
 * unique): stripLabel() of her caption or context, plus " (i of n)" when several strips on the page would share one.
 */
function nameStrips(chapters: ChapterCtx[]): void {
  const all: { ctx: BlockCtx; key: StripKey; o: Parameters<typeof stripLabel>[0]; base: string }[] = [];
  for (const { section, ctxs } of chapters) {
    section.blocks.forEach((b, i) => {
      for (const key of stripsOf(b)) {
        const o = { caption: b.t === 'media' ? b.caption : undefined, context: ctxs[i].context, row: key === 'row' };
        all.push({ ctx: ctxs[i], key, o, base: stripLabel(o) });
      }
    });
  }
  const n = new Map<string, number>();
  for (const s of all) n.set(s.base, (n.get(s.base) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const s of all) {
    const i = seen.get(s.base) ?? 0;
    seen.set(s.base, i + 1);
    (s.ctx.strips ??= {})[String(s.key)] = stripLabel({ ...s.o, i, n: n.get(s.base) });
  }
}

/** Context for a split child (left/right `j`). */
export function splitChildCtx(parent: BlockCtx, side: 'l' | 'r', j: number): BlockCtx {
  return {
    ...parent,
    id: splitChildId(parent.id, side, j),
    headingId: undefined,
    wide: false,
    inSplit: true,
  };
}

/** Root attributes every block component spreads onto its root element. */
export function blkAttrs(t: Block['t'] | 'run', ctx: BlockCtx, extra?: string | false): Record<string, string> {
  const cls = ['blk', `blk--${t}`];
  const nested = ctx.inSplit || ctx.inRun;
  if (ctx.wide && !nested) cls.push('is-wide');
  else if (!nested && (t === 'media' || t === 'cards')) cls.push('is-figure');
  if (nested) cls.push('blk--nested');
  if (extra) cls.push(extra);
  return { class: cls.join(' '), id: ctx.id, 'data-block': t };
}

/** A stat value that is a figure: optional ~ / > / ≈, digits, an optional unit ("~60%", "~ 600 K", "&gt; 80%"). */
/**
 * Presentation only: noun phrases of hers that a line should not split (lib/typeset.ts keepPhrases: exact substrings,
 * her text content unchanged; a phrase no longer in her words is simply ignored). Her stat values ("> 13 PB / of user
 * data", never "… of / user data") and the next case's card title in Next ("Simplifying E-learning / for COVID-era").
 */
export const STAT_PHRASES: readonly string[] = ['of user data', 'AI adoption'];
/** a phrase value's leading figure with its sign and unit ("> 13 PB", "> 3", "44,000"): never split from itself */
const FIGURE_LEAD = /^[>~≈]?\s?[\d.,]+\s?(?:%|K|M|PB)?(?=\s)/;
/** the phrases kept whole in one stat value (decoded): its leading figure (a value that is all figure is kept whole by
 * the numeral row's nowrap already), then STAT_PHRASES */
export const statPhrases = (v: string): readonly string[] => {
  const m = NUMERAL.test(v.trim()) ? null : FIGURE_LEAD.exec(v);
  return m ? [m[0], ...STAT_PHRASES] : STAT_PHRASES;
};
export const NEXT_PHRASES: readonly string[] = ['Simplifying E-learning', 'Faculty Workload', 'Emergency Spending', 'Resource Center'];

export const NUMERAL = /^[>~≈]?\s?[\d.,]+\s?(%|K|M|PB)?$/;
/** A stats row of numerals only gets the large figures; any phrase in the row sets the whole row as phrases (§6). */
export const isNumeralRow = (values: string[]): boolean => values.every((v) => NUMERAL.test(decodeEntities(v).trim()));

/** The enlarge label's ceiling (tests/dist/a11y.test.ts). */
export const ENLARGE_MAX = 160;

/** Fill a one-slot chrome template with her text, shortened at a word boundary so the whole name (with `suffix`)
 * stays ≤ ENLARGE_MAX characters. */
function fitName(tpl: string, slot: 'caption' | 'context', text: string, suffix: string): string {
  const base = fill(tpl, { [slot]: '\u0000' });
  const room = ENLARGE_MAX - (base.length - 1) - suffix.length;
  if (text.length > room) {
    const cut = text.slice(0, room - 1);
    const at = cut.lastIndexOf(' ');
    text = `${(at > room / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:.–—-]+$/, '')}…`;
  }
  return base.replace('\u0000', text) + suffix;
}

const ofN = (i?: number, n?: number) => (n && n > 1 ? fill(ui.media.ofN, { i: (i ?? 0) + 1, n }) : '');

/**
 * The enlarge trigger's name (SPEC-V2 §6.1; chrome, never an alt draft): "Enlarge: {her caption}" when the figure has
 * her caption, else "Enlarge image, {context}" (her nearest heading, or the chapter label); " (i of n)" inside a
 * gallery. Her caption is quoted as plain text and shortened at a word boundary to keep the label ≤ 160 characters.
 * `i` is 0-based.
 */
export function enlargeLabel(o: { caption?: string; context: string; i?: number; n?: number }): string {
  const cap = o.caption ? stripHtml(o.caption) : '';
  return cap
    ? fitName(ui.media.enlargeCaption, 'caption', cap, ofN(o.i, o.n))
    : fitName(ui.media.enlargeContext, 'context', stripHtml(o.context), ofN(o.i, o.n));
}

/**
 * A pan strip's region name (chrome): "Scrollable image: {her caption}", else "Scrollable image, {context}"
 * ("Scrollable images" for a row), plus " (i of n)" when `n` > 1 (nameStrips() numbers the ones a page would repeat).
 */
export function stripLabel(o: { caption?: string; context: string; row?: boolean; i?: number; n?: number }): string {
  const m = ui.media;
  const cap = o.caption ? stripHtml(o.caption) : '';
  return cap
    ? fitName(o.row ? m.scrollRowCaption : m.scrollCaption, 'caption', cap, ofN(o.i, o.n))
    : fitName(o.row ? m.scrollRowContext : m.scrollContext, 'context', stripHtml(o.context), ofN(o.i, o.n));
}

/** Plate's `enlarge` prop for a block figure (§8.4): the label, plus her caption / the id of her caption element. */
export function enlargeOf(ctx: BlockCtx, o: { caption?: string; capId?: string; i?: number; n?: number } = {}): { label: string; caption?: string; capId?: string } {
  return { label: enlargeLabel({ caption: o.caption, context: ctx.context, i: o.i, n: o.n }), caption: o.caption, capId: o.capId };
}
