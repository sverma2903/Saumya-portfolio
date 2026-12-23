/**
 * print.ts · WP4 (SPEC-V2 §6.3). Before a print, every lazy image on the page is made eager, so images the reader never
 * scrolled near are fetched for the printout instead of printing as empty grounds. Loaded on every page (with the
 * lightbox opener, chrome/DetailViewer.astro); plates.ts mounts the managed GIFs and videos the same way.
 */
const eager = (): void => {
  for (const img of document.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')) img.loading = 'eager';
};
addEventListener('beforeprint', eager);
// a print started from the browser's menu in some engines only flips the print media query
try { matchMedia('print').addEventListener('change', (e) => { if (e.matches) eager(); }); } catch { /* older engines */ }
