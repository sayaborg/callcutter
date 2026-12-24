/** What may be calculated beyond the oldest sound kept. */
export type Trial = 'waves' | 'heat' | 'carb' | 'crevice' | 'fine';

/**
 * The sounds a pipe can be played with. `''` is the standard, chosen by K on 2026-12-24. `fine` is that and not judged
 * yet. The others were it before: `heat`
 * until then, `before` until `heat`.
 */
export const VERSIONS: Readonly<Record<string, readonly Trial[]>> = Object.freeze({
  '': ['waves', 'heat', 'carb', 'crevice'],
  fine: ['waves', 'heat', 'carb', 'crevice', 'fine'],
  heat: ['waves', 'heat'],
  before: [],
});
