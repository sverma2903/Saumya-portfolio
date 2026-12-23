/**
 * logo-optics · OWNER: WP2 (SPEC-V2 §5.1). Her four home-card logos sit in one 28 px logo band. Each logo's height is
 * a share of that band, so the four read at one visual weight whatever their proportions and ink: a dense block (the
 * CSBS tiles) is set smaller than a light, long wordmark (Carnegie Mellon). The band itself is fixed, so the card
 * titles under it start level across a row. The values are unitless ratios, applied as
 * `block-size: calc(28px * var(--k))` with object-fit: contain (a wide wordmark that meets the card's width shrinks
 * rather than distorts). Her files are shown as they are; only their display height changes.
 */
export const LOGO_OPTICS: Record<string, number> = {
  'CQBzyCCtXm6Sxa1H7rjdmW35A4.webp': 0.84, // Cloudflare: cloud above a small wordmark (3.03 : 1)
  'LLwKJhf5XlV3SWhOs3xldIRQFA.png': 0.92, // PFF LLC: a heavy yellow and black monogram with its tagline (2.18 : 1)
  'o8ini5inZ7izIUkXDxD6Ryd890E.png': 0.58, // CSBS: four solid blue tiles (3.98 : 1)
  'z9qKmfXnKpQ01CHNuHDM1KgY6aE.png': 0.62, // Carnegie Mellon: a light serif wordmark (9.58 : 1)
};
export const logoK = (file: string): number => LOGO_OPTICS[file] ?? 0.75;
