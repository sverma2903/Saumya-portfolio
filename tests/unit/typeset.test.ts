/**
 * Typesetting her words (lib/typeset.ts): presentation only (SPEC-V2 §2.2; WP3 owns this test). The case titles, the
 * index titles (data/cases.ts), her meta values and her stat values.
 */
import { describe, expect, test } from 'vitest';
import { cases } from '@/content/site';
import { caseEntries } from '@/data/cases';
import { keepCompounds, keepItems, keepPhrases } from '@/lib/typeset';
import { decodeEntities } from '@/lib/text';

describe('typesetting her words (lib/typeset.ts): presentation only', () => {
  // what a reader, find-in-page and the verbatim guard see: the text content, tags removed, entities decoded
  const textOf = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, ''));
  const titles = [...cases.map((c) => c.title), ...caseEntries.map((e) => e.title.text)];
  const metas = cases.flatMap((c) => c.meta.map(([, v]) => v));
  test('keepCompounds never changes a character, and binds every hyphenated compound', () => {
    for (const t of titles) expect(textOf(keepCompounds(t))).toBe(t);
    expect(keepCompounds('Simplifying e-learning for COVID-era')).toBe(
      'Simplifying <span class="nobr">e-learning</span> for <span class="nobr">COVID-era</span>',
    );
  });
  test('keepItems never changes a character, keeps each comma with its item and breaks only between items', () => {
    for (const v of [...metas, 'A & B, <C>']) expect(textOf(keepItems(v))).toBe(v);
    expect(keepItems('1 PM, 3 Designers, 1 UX Researcher')).toBe(
      '<span class="keep">1 PM,</span> <span class="keep">3 Designers,</span> <span class="keep">1 UX Researcher</span>',
    );
    expect(keepItems('MAR 2025 - JUN 2025')).toBe('<span class="keep">MAR 2025 - JUN 2025</span>');
  });
  test('stat values (Stats.astro): her compounds unbroken, every character kept', () => {
    const values = cases.flatMap((c) => c.sections.flatMap((s) => s.blocks.flatMap((b) => (b.t === 'stats' ? b.items.map((i) => decodeEntities(i.v)) : []))));
    expect(values.length).toBeGreaterThan(20);
    for (const v of values) expect(textOf(keepCompounds(v))).toBe(v);
    expect(keepCompounds('> 3 community-built alternatives')).toBe('&gt; 3 <span class="nobr">community-built</span> alternatives');
  });
  test('keepPhrases never changes a character, binds each listed phrase, and ignores a phrase that is not there', () => {
    for (const t of titles) expect(textOf(keepPhrases(t, ['Object Storage', 'approval chain', 'nowhere']))).toBe(t);
    expect(keepPhrases('Cloudflare R2 Object Storage Redesign', ['Cloudflare R2', 'Object Storage'])).toBe(
      '<span class="keep">Cloudflare R2</span> <span class="keep">Object Storage</span> Redesign',
    );
    expect(keepPhrases('Simplifying e-learning for COVID-era', ['not in it'])).toBe(keepCompounds('Simplifying e-learning for COVID-era'));
    expect(keepPhrases('A (b) c', ['(b)'])).toBe('A <span class="keep">(b)</span> c');
  });
});
