/**
 * scripts/case/index.ts · v2 (WP0 M2 stripped it; WP3 owns it). The one module a case page loads (rendered after the
 * article, never between blocks): sizes.ts, the chapters' real heights learned in idle time (content-visibility
 * placeholders). WP3 adds the contents list (contents.ts).
 */
import { initSizes } from './sizes';

initSizes();
