/**
 * hero/boot.ts · v2 WP1 (SPEC-V2 §3.2). The hero's only eager script (≤ 2 KB gz, tested): it decides the mode at once
 * and, after the first paint, lazy-loads the monolith (three.js and the scene, one split chunk) only where it will run.
 *
 *   flat   Save-Data or 2g (html[data-save]), no WebGL2, deviceMemory ≤ 2, ?hero=flat, or any failure on the way:
 *          data-state="flat" and CSS shows her flat tiles. Nothing else is requested.
 *   still  the OS asks for reduced motion (html[data-motion="reduce"]) or ?hero=still: one live frame, no motion.
 *   live   everything else: the intro, then rest, pointer and press.
 *
 * The WebGL2 context is created here, on the stage's own canvas and with three's attributes, before the import: a
 * browser that cannot give one never downloads three. A cross-document view transition is let to finish first
 * (creating a context during the cross-fade makes Chromium drop the transition).
 * With ?hero= present (rest, still, flat, t:<ms>, press:<ms>, intro; monolith.ts), window.__hero exposes
 * { state, whenSettled(), jump(yawDeg), press() } for tests (§3.7).
 */
type Handle = { whenSettled(): Promise<void>; jump(yawDeg: number): void; press(): void };
type VT = { finished: Promise<unknown> };

const stage = document.querySelector<HTMLElement>('[data-hero-stage]');
if (stage) boot(stage);

function boot(stage: HTMLElement): void {
  const html = document.documentElement;
  const debug = new URLSearchParams(location.search).get('hero');
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  let settle: (h: Handle | null) => void = () => {};
  const ready = new Promise<Handle | null>((res) => { settle = res; });
  const flat = () => {
    stage.dataset.state = 'flat';
    settle(null);
  };
  if (debug !== null) {
    (window as unknown as { __hero: unknown }).__hero = {
      get state() { return stage.dataset.state; },
      whenSettled: () => ready.then((h) => h?.whenSettled()),
      jump: (deg: number) => ready.then((h) => h?.jump(deg)),
      press: () => ready.then((h) => h?.press()),
    };
  }
  if (html.hasAttribute('data-save') || !('WebGL2RenderingContext' in window) || (memory !== undefined && memory <= 2) || debug === 'flat') {
    flat();
    return;
  }
  const mode = html.dataset.motion === 'reduce' || debug === 'still' ? 'still' : 'live';
  let vt: VT | null = null;
  addEventListener('pagereveal', (e) => { vt = (e as Event & { viewTransition?: VT | null }).viewTransition ?? null; }, { once: true });

  const go = async () => {
    let gl: WebGL2RenderingContext | null | undefined;
    try {
      const active = (document as Document & { activeViewTransition?: VT | null }).activeViewTransition ?? vt;
      if (active) await active.finished.catch(() => {});
      const canvas = stage.querySelector('canvas');
      gl = canvas?.getContext('webgl2', {
        alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false,
      });
      if (!canvas || !gl) return flat();
      const { mountMonolith } = await import('./monolith');
      settle(await mountMonolith(stage, { mode, t0: performance.now(), debug, canvas, gl, onFail: flat }));
    } catch {
      // a failed import or scene: give the GPU its memory back, and show her flat tiles
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      flat();
    }
  };
  const afterPaint = () => requestAnimationFrame(() => requestAnimationFrame(() => void go()));
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', afterPaint, { once: true });
  else afterPaint();
}
