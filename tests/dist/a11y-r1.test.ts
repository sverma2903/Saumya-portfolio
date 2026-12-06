/**
 * Polish r1 (mobile + a11y) · the static half of the fixes; tools/hit-check.mjs covers the hit-testing half.
 *  - every page's Enlarged detail carries a polite status line (steps between figures are said) and its copy
 *    (v2 WP0 M1: the v1 announce region went with the toast, and the safe-area check moved to pages.test.ts)
 *  - /fun: the narrated video has a visible text alternative under its title block
 *  - /: the live site plan's key hint ships (hidden until the plan is live) with the copy the script wires up
 */
import { describe, expect, test } from 'vitest';
import { alt } from '@/data/alt';
import { load, PAGES } from './helpers';

describe('a11y r1', () => {
  test.each(PAGES)('%s: detail live region', (pg) => {
    const { root } = load(pg);
    const dlg = root.querySelector('dialog.detail')!;
    expect(dlg.getAttribute('data-t-live')).toBe('{fig}, {i} of {n}');
    const live = dlg.querySelector('[data-dt-live]')!;
    expect(live.getAttribute('role')).toBe('status');
    expect(live.getAttribute('aria-live')).toBe('polite');
  });

  test('/fun: the narrated video has a visible description', () => {
    const { root } = load('fun');
    const d = root.querySelectorAll('details.pin__vt');
    expect(d).toHaveLength(1);
    expect(d[0].querySelector('summary')!.text.trim()).toBe('What the video shows');
    expect(d[0].querySelector('.pin__vt-p')!.text).toBe(alt('6GwunOSeX0YVHJspIvJG7W3Q.mp4'));
  });

  test('/: the site plan key hint and status line', () => {
    const { root } = load('index');
    const plan = root.querySelector('[data-plan]')!;
    expect(plan.getAttribute('role')).toBe('img');
    expect(plan.getAttribute('data-roledesc')).toBe('interactive drawing');
    expect(plan.hasAttribute('tabindex')).toBe(false); // the script makes it a stop only once live
    const hint = root.querySelector('#cover-plan-keys')!;
    expect(hint.hasAttribute('hidden')).toBe(true);
    expect(hint.text).toMatch(/^Arrow keys move the section cut/);
    expect(root.querySelector('[data-plan-status]')!.getAttribute('aria-live')).toBe('polite');
  });
});
