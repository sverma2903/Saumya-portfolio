/**
 * gifuct.worker.ts · WP4 (SPEC-V2 §6.3 "Stills"). The gifuct-js compositor off the main thread (no ImageDecoder:
 * Safari). gif.ts posts { id, buf, index } (the bytes up to the frame, transferred) and gets back { id, w, h, data }
 * (the RGBA pixels, transferred) or { id, fail }. Jobs run one at a time, in order; between frames the worker yields
 * (every ~30 ms), so a { cancel: id } for a still nobody needs any more (another figure in the lightbox, a plate gone
 * far away) stops that job before its next frame.
 */
import { compositeSteps } from './gifuct';

interface Job { id: number; buf: ArrayBuffer; index: number }
const queue: Job[] = [];
const cancelled = new Set<number>();
let running = false;
let current = -1;

const post = (msg: unknown, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(msg, transfer);
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function run(): Promise<void> {
  if (running) return;
  running = true;
  while (queue.length) {
    const job = queue.shift()!;
    if (cancelled.delete(job.id)) continue;
    current = job.id;
    let result = null;
    try {
      const it = compositeSteps(job.buf, job.index);
      let t = performance.now();
      for (;;) {
        const r = it.next();
        if (r.done) { result = r.value; break; }
        if (performance.now() - t > 30) {
          await tick();
          t = performance.now();
          if (cancelled.has(job.id)) break;
        }
      }
    } catch { result = null; }
    current = -1;
    if (cancelled.delete(job.id)) continue;
    if (result) post({ id: job.id, w: result.w, h: result.h, data: result.data }, [result.data.buffer]);
    else post({ id: job.id, fail: true });
  }
  running = false;
}

self.addEventListener('message', (e: MessageEvent) => {
  const m = e.data as Partial<Job> & { cancel?: number };
  if (typeof m.cancel === 'number') {
    if (m.cancel === current || queue.some((j) => j.id === m.cancel)) cancelled.add(m.cancel);
    return;
  }
  if (typeof m.id !== 'number' || !m.buf) return;
  queue.push(m as Job);
  void run();
});
