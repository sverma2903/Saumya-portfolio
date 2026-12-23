/**
 * scripts/case/index.ts · v2 (SPEC-V2 §5.2; WP3). The one module a case page loads, rendered after the article (never
 * between blocks, where it would break the sibling rhythm):
 *   tabs.ts      her `tabs` blocks (Educademy personas): the WAI-ARIA tabs pattern
 *   contents.ts  the contents list (≥ 1280 px): shown between the cover and Next, off her wide blocks, current chapter
 *   sizes.ts     the chapters' real heights learned in idle time (content-visibility placeholders)
 */
import { initTabs } from './tabs';
import { initContents } from './contents';
import { initSizes } from './sizes';

initTabs();
initContents();
initSizes();
