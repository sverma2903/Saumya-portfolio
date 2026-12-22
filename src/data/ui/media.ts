/**
 * ui/media.ts · seeded by WP0, owned by WP4 (SPEC-V2 §6.1–6.3, §8.2). Media controls, the lightbox and the enlarge
 * labels ({t}, {caption}, {context}, {i}, {n} are filled with fill() from ui/index.ts).
 */
export const media = {
  pause: 'Pause',
  play: 'Play',
  playWithSound: 'Play video with sound, {t}',
  mute: 'Mute',
  unmute: 'Unmute',
  enlargeCaption: 'Enlarge: {caption}',
  enlargeContext: 'Enlarge image, {context}',
  ofN: ' ({i} of {n})',
  /** a pan strip's region name (strips scroll sideways below 768; "images" for a row of phones), unique per page */
  scrollCaption: 'Scrollable image: {caption}',
  scrollContext: 'Scrollable image, {context}',
  scrollRowCaption: 'Scrollable images: {caption}',
  scrollRowContext: 'Scrollable images, {context}',
  close: 'Close',
  prev: 'Previous image',
  next: 'Next image',
  live: 'Image {i} of {n}',
  /**
   * INTERIM (WP0 M2 → WP4): the words of v1 media controls and lightbox parts that v2 removes (Restart, the strip's
   * Enlarge button, the walkthrough group name, the "Paused" label, the lightbox's file facts, zoom and
   * speed tools). They moved here from the retired data/chrome.ts so the v1 media system keeps working, unchanged,
   * until WP4 rewrites it. WP4 deletes this block together with those parts.
   */
  v1: {
    restart: 'Restart',
    paused: 'Paused',
    walkthrough: 'Walkthrough',
    enlarge: 'Enlarge',
    fileInfo: 'File info',
    file: 'File',
    native: 'Native',
    size: 'Size',
    zoom: 'Zoom',
    fit: 'Fit',
    oneToOne: '1:1',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    speed: 'Speed',
    slow: '0.5×',
    normal: '1×',
    seek: 'Position',
    esc: 'Esc',
    details: 'Details',
    count: '{i} / {n}',
    px: '{w} × {h} px',
    back: 'Back to {where}',
  },
};
