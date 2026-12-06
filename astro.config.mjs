// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import routeCss from './tools/route-css.mjs';

// v2 WP0 (SPEC-V2 §2.1). Two self-hosted families through the Astro Fonts API (local provider): hashed files,
// @font-face rules and metric-matched fallbacks (optimizedFallbacks, the default).
//   SV Serif  a display cut of Source Serif 4 (opsz pinned at 36, wght 300–600, renamed): headlines only, 22 px and up
//   Inter     wght 100–900: every line you read and all UI
// The files are src/assets/fonts/*, built by tools/build-fonts.mjs (`npm run fonts`) as subsets of the fontsource files
// to the characters the site renders. tests/dist/fonts.test.ts fails when new copy brings a character a file lacks.
// There is no `prefetch` block: Speculation Rules in Base.astro replace it.
export default defineConfig({
  site: 'https://www.saumya-verma.com',
  trailingSlash: 'never',
  build: { format: 'file' },
  // each case page ships only the case styles it can use (one stylesheet per page of a dynamic route)
  integrations: [routeCss()],
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'SV Serif',
      cssVariable: '--font-serif',
      fallbacks: ['Georgia', 'serif'],
      options: {
        variants: [
          { src: ['./src/assets/fonts/sv-serif-roman.woff2'], weight: '300 600', style: 'normal' },
          { src: ['./src/assets/fonts/sv-serif-italic.woff2'], weight: '300 600', style: 'italic' },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Inter',
      cssVariable: '--font-sans',
      fallbacks: ['Arial', 'sans-serif'],
      options: {
        variants: [
          { src: ['./src/assets/fonts/inter-roman.woff2'], weight: '100 900', style: 'normal' },
          { src: ['./src/assets/fonts/inter-italic.woff2'], weight: '100 900', style: 'italic' },
        ],
      },
    },
  ],
});
