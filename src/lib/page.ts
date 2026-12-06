/**
 * page.ts · v2 WP0 (SPEC-V2 §4.3). The page-level contract every page passes to layouts/Base.astro (`page` prop).
 * `kind` sets html[data-page] (page-scoped CSS) and the footer's line (cases close with "Let's build the next one
 * together!", every other page with "I'd love to connect with you!"); the nav marks the current page from it.
 */
export type PageKind = 'home' | 'case' | 'about' | 'play' | '404';

export interface PageMeta {
  kind: PageKind;
  /** case pages only */
  slug?: string;
}
