/**
 * ui/media.ts · seeded by WP0, owned by WP4 (SPEC-V2 §6.1–6.3, §8.2). The words of the media controls, the lightbox
 * and the enlarge labels ({t}, {caption}, {context}, {i}, {n} are filled with fill() from ui/index.ts). Every string
 * here is chrome: none of it is hers.
 */
export const media = {
  /** the one round button on a moving plate (its name follows its state) */
  pause: 'Pause',
  play: 'Play',
  /** Teachable's centred ▶ (the one video with sound; {t} = clock()) */
  playWithSound: 'Play video with sound, {t}',
  mute: 'Mute',
  unmute: 'Unmute',
  /** the enlarge trigger's name (SPEC-V2 §6.1), built by the caller with fill() */
  enlargeCaption: 'Enlarge: {caption}',
  enlargeContext: 'Enlarge image, {context}',
  ofN: ' ({i} of {n})',
  /** a pan strip's region name (strips scroll sideways below 768; "images" for a row of phones), unique per page */
  scrollCaption: 'Scrollable image: {caption}',
  scrollContext: 'Scrollable image, {context}',
  scrollRowCaption: 'Scrollable images: {caption}',
  scrollRowContext: 'Scrollable images, {context}',
  /** the lightbox */
  close: 'Close',
  prev: 'Previous image',
  next: 'Next image',
  live: 'Image {i} of {n}',
};
