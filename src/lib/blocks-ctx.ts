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
  /**
   * every enlarge trigger's name on the page, by block id (split children by their own ids), each block's names in
   * the order it renders its triggers (triggersOf()): unique on the page (nameEnlarge()). One map, shared by every
   * ctx of the page, so a split child's ctx (splitChildCtx) still finds its own; enlargeOf() reads it.
   */
  enlarge?: Readonly<Record<string, readonly (string | undefined)[]>>;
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
  nameEnlarge(chapters);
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

/** The inputs of an enlarge name (enlargeLabel()): her caption, else her context. */
export interface EnlargeIn { caption?: string; context: string }

/**
 * The enlarge triggers a block renders, by item, in its component's order (a hole where an item has no enlargeable
 * figure), each with what names it: Media (every item, under her one caption; none for her logo rows), Feature (every
 * capture, named by her title, else the context; also each member of a walkthrough run), Concept (every image: her
 * caption, else her concept title), Insights (every evidence image, named by her insight title) and Tabs (every
 * panel, named by her tab label). A split's children are listed by Split's own ctx ids (nameEnlarge()).
 */
export function triggersOf(b: Block, context: string): (EnlargeIn | undefined)[] {
  switch (b.t) {
    case 'media':
      return b.frame === 'soft' ? [] : b.items.map(() => ({ caption: b.caption, context }));
    case 'feature': {
      const own = b.title ? stripHtml(b.title) : context;
      return b.media.map(() => ({ context: own }));
    }
    case 'concept': {
      const own = stripHtml(b.title);
      return b.media.map((_, i) => ({ caption: b.captions[i], context: own }));
    }
    case 'insights':
      return b.items.map((it) => (it.img ? { context: it.title } : undefined));
    case 'tabs':
      return b.items.map((it) => ({ context: it.label }));
    default:
      return [];
  }
}

/**
 * Every enlarge trigger's name on the page (each is a button in the page's tab order and its buttons list, so the
 * names must be unique): enlargeLabel() of her caption or context, plus " (i of n)" wherever several triggers on the
 * page would share one, numbered in page order. A gallery under one caption is the common case (§6.1); the same rule
 * also numbers images under one heading (Cloudflare's three under "Mapping the Pain Points"), two features of one
 * title (Orbit), and her repeated captions (Orbit's concepts 4 and 5).
 */
function nameEnlarge(chapters: ChapterCtx[]): void {
  const all: { id: string; k: number; o: EnlargeIn; base: string }[] = [];
  const visit = (b: Block, id: string, context: string): void => {
    if (b.t === 'split') {
      b.left.forEach((c, j) => visit(c, splitChildId(id, 'l', j), context));
      b.right.forEach((c, j) => visit(c, splitChildId(id, 'r', j), context));
      return;
    }
    triggersOf(b, context).forEach((o, k) => { if (o) all.push({ id, k, o, base: enlargeLabel(o) }); });
  };
  for (const { section, ctxs } of chapters) section.blocks.forEach((b, i) => visit(b, ctxs[i].id, ctxs[i].context));
  const n = new Map<string, number>();
  for (const t of all) n.set(t.base, (n.get(t.base) ?? 0) + 1);
  const seen = new Map<string, number>();
  const names: Record<string, (string | undefined)[]> = {};
  for (const t of all) {
    const i = seen.get(t.base) ?? 0;
    seen.set(t.base, i + 1);
    (names[t.id] ??= [])[t.k] = enlargeLabel({ ...t.o, i, n: n.get(t.base) });
  }
  for (const { ctxs } of chapters) for (const c of ctxs) c.enlarge = names;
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
export const NUMERAL = /^[>~≈]?\s?[\d.,]+\s?(%|K|M|PB)?$/;
/** A stats row of numerals only gets the large figures; any phrase in the row sets the whole row as phrases (§6). */
export const isNumeralRow = (values: string[]): boolean => values.every((v) => NUMERAL.test(decodeEntities(v).trim()));

/**
 * Presentation only: noun phrases of hers that a line should not split (lib/typeset.ts keepPhrases: exact substrings,
 * her text content unchanged; a phrase no longer in her words is simply ignored). Her stat values ("> 13 PB / of user
 * data", never "… of / user data"; "> 3 community-built / alternatives", never "> 3" alone, which also gives a phrase
 * row's equal tracks the width that value needs) and the next case's card title in Next, bound where they balance its lines
 * ("Simplifying E-learning / for COVID-era", "NMLS Resource / Center Redesign", "Simplifying Faculty / Workload
 * Management"), never leaving one word on a line of its own.
 */
export const STAT_PHRASES: readonly string[] = ['of user data', 'AI adoption', '> 3 community-built'];
/** a phrase value's leading figure with its sign and unit ("> 13 PB", "> 3", "44,000"): never split from itself */
const FIGURE_LEAD = /^[>~≈]?\s?[\d.,]+\s?(?:%|K|M|PB)?(?=\s)/;
/** the phrases kept whole in one stat value (decoded): STAT_PHRASES, then its leading figure (a value that is all figure
 * is kept whole by the numeral row's nowrap already). Listed in that order so a phrase of hers that starts with the
 * figure ("> 3 community-built") is bound whole rather than the figure alone */
export const statPhrases = (v: string): readonly string[] => {
  const m = NUMERAL.test(v.trim()) ? null : FIGURE_LEAD.exec(v);
  return m ? [...STAT_PHRASES, m[0]] : STAT_PHRASES;
};
export const NEXT_PHRASES: readonly string[] = ['Simplifying E-learning', 'Workload Management', 'Emergency Spending', 'Center Redesign'];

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

/**
 * Plate's `enlarge` prop for a block figure (§8.4): the label, plus her caption / the id of her caption element. The
 * label is the page-unique name chapterCtxs() gave the block's `i`-th trigger (nameEnlarge(), from the same block
 * data); a block with one trigger (each member of a walkthrough run) takes its one name, whatever position the caller
 * numbers it by. Without one (a ctx built by hand) it is enlargeLabel() of her caption, else the ctx's context.
 */
export function enlargeOf(ctx: BlockCtx, o: { caption?: string; capId?: string; i?: number; n?: number } = {}): { label: string; caption?: string; capId?: string } {
  const named = ctx.enlarge?.[ctx.id];
  const label = (named && named[named.length === 1 ? 0 : o.i ?? 0]) ?? enlargeLabel({ caption: o.caption, context: ctx.context, i: o.i, n: o.n });
  return { label, caption: o.caption, capId: o.capId };
}
