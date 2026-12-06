/**
 * boot.ts · v2 WP0 (SPEC-V2 §4.3). The one module Base.astro loads on every page (deferred, deduped by Astro).
 * It only starts prefs, so html[data-motion] follows the OS after load. Packages load their own modules from their
 * own components' <script> tags.
 */
import { initPrefs } from './prefs';

initPrefs();
