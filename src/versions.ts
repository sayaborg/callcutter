/** What may be calculated beyond the oldest sound kept. */
export type Trial = 'waves' | 'heat' | 'carb' | 'crevice';

/**
 * The sounds a pipe can be played with. `''` is the standard, chosen by K on 2026-12-24. The others were it before: `heat`
 * until then, `before` until `heat`.
 */
export const VERSIONS: Readonly<Record<string, readonly Trial[]>> = Object.freeze({
  '': ['waves', 'heat', 'carb', 'crevice'],
  heat: ['waves', 'heat'],
  before: [],
});
