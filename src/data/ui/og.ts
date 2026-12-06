/**
 * ui/og.ts · seeded by WP0, owned by WP6 (SPEC-V2 §4.4, §8.2). og:image:alt / twitter:image:alt: OUR description of each
 * page's 1200 × 630 share image (public/og/<page>.png). Neutral wording; WP6 rewrites them when it re-renders the images.
 */
import type { OgPage } from '../../lib/seo';

export const og: { alt: Record<OgPage, string> } = {
  alt: {
    index: 'The home page of Saumya Verma’s portfolio: her name and her headline, a product designer working on complex tools and AI-assisted workflows.',
    cloudflare: 'The Cloudflare R2 Object Storage Redesign case study: its title and summary beside its cover, a laptop showing the redesigned R2 Analytics page.',
    pff: 'The PFF case study: its title and summary beside its cover, a phone and a desktop screen from the mission assignment tool.',
    csbs: 'The NMLS Resource Center Redesign case study: its title and summary beside its cover, the redesigned CSBS Knowledge Center page on a blue ground.',
    'u-up': 'The U-Up case study: its title and summary beside its cover, three phones with the app’s dark screens.',
    orbit: 'The Orbit case study: its title and summary beside its cover, a laptop showing the Orbit workload dashboard.',
    educademy: 'The Educademy case study: its title and summary beside its cover, four phones from the app.',
    about: 'The About page of Saumya Verma’s portfolio: her About headline beside her portrait.',
    fun: 'The Play page of Saumya Verma’s portfolio: her Play headline beside one of her side projects.',
  },
};
