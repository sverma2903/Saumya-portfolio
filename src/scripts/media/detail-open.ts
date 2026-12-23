/**
 * detail-open.ts · WP4 (SPEC-V2 §6.2). The lightbox's lazy opener and the page-wide `sv:fig-open` listener.
 *
 * DetailViewer.astro (rendered on every page by Base) loads this module, so a figure-open request is answered on every
 * page, including pages that render no <Plate> and so never load plates.ts: another package's element emits
 * `sv:fig-open {el}` and its first img or video opens. plates.ts imports `openDetail` from here too; an ES module is
 * evaluated once per page, so there is exactly one listener. The viewer and panzoom (detail.ts) still load only on
 * first use.
 */
import { listen } from '../core/bus';

type DetailApi = { open: (el: Element, trigger?: HTMLElement | null) => void };
let detail: Promise<DetailApi> | null = null;

export function openDetail(el: Element, trigger?: HTMLElement | null): void {
  const from = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  detail ??= import('./detail') as Promise<DetailApi>;
  detail.then((d) => d.open(el, from)).catch(() => { detail = null; });
}

listen('sv:fig-open', ({ el }) => openDetail(el));
