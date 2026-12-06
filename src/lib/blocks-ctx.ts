/**
 * blocks-ctx.ts · v2 (SPEC-V2 §6; WP0 M2 lands it, WP3 owns it). The contract between the Chapter and every block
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
import { stripHtml } from './text';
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

export interface ChapterCtx {
  section: Section;
  index: number;                // 0-based
  ctxs: BlockCtx[];             // index-aligned with section.blocks
  groups: Group[];              // feature runs (lib/features.ts)
}

/** Build every chapter's block contexts for a case. */
export function chapterCtxs(cs: CaseStudy): ChapterCtx[] {
  const usedHeadingIds = new Set<string>();
  return cs.sections.map((section, index) => {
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

/** The enlarge label's ceiling (tests/dist/a11y.test.ts). */
export const ENLARGE_MAX = 160;

/**
 * The enlarge trigger's name (SPEC-V2 §6.1; chrome, never an alt draft): "Enlarge: {her caption}" when the figure has
 * her caption, else "Enlarge image, {context}" (her nearest heading, or the chapter label); " (i of n)" inside a
 * gallery. Her caption is quoted as plain text and shortened at a word boundary to keep the label ≤ 160 characters.
 * `i` is 0-based.
 */
export function enlargeLabel(o: { caption?: string; context: string; i?: number; n?: number }): string {
  const ofN = o.n && o.n > 1 ? fill(ui.media.ofN, { i: (o.i ?? 0) + 1, n: o.n }) : '';
  const cap = o.caption ? stripHtml(o.caption) : '';
  const base = cap ? fill(ui.media.enlargeCaption, { caption: '\u0000' }) : fill(ui.media.enlargeContext, { context: '\u0000' });
  let text = cap || stripHtml(o.context);
  const room = ENLARGE_MAX - (base.length - 1) - ofN.length;
  if (text.length > room) {
    const cut = text.slice(0, room - 1);
    const at = cut.lastIndexOf(' ');
    text = `${(at > room / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:.–—-]+$/, '')}…`;
  }
  return base.replace('\u0000', text) + ofN;
}

/** Plate's `enlarge` prop for a block figure (§8.4): the label, plus her caption / the id of her caption element. */
export function enlargeOf(ctx: BlockCtx, o: { caption?: string; capId?: string; i?: number; n?: number } = {}): { label: string; caption?: string; capId?: string } {
  return { label: enlargeLabel({ caption: o.caption, context: ctx.context, i: o.i, n: o.n }), caption: o.caption, capId: o.capId };
}
