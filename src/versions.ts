/** What may be calculated beyond the first sound K chose. */
export type Trial = 'waves' | 'heat' | 'carb' | 'crevice';

/**
 * The sounds a pipe can be played with. `''` is the standard, chosen by K on 2026-12-24; `before` is the standard until
 * then. The others are the standard and what K has yet to judge, each alone and all at once.
 */
export const VERSIONS: Readonly<Record<string, readonly Trial[]>> = Object.freeze({
  '': ['waves', 'heat'],
  before: [],
  carb: ['waves', 'heat', 'carb'],
  crevice: ['waves', 'heat', 'crevice'],
  all: ['waves', 'heat', 'carb', 'crevice'],
});
