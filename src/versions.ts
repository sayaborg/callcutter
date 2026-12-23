/** What may be calculated beyond the standard sound: K has yet to judge each. */
export type Trial = 'waves' | 'heat' | 'carb' | 'crevice';

/** The versions a pipe can be played in beside the standard, each trial alone and all at once. */
export const VERSIONS: Readonly<Record<string, readonly Trial[]>> = Object.freeze({
  waves: ['waves'],
  heat: ['heat'],
  carb: ['carb'],
  crevice: ['crevice'],
  all: ['waves', 'heat', 'carb', 'crevice'],
});
