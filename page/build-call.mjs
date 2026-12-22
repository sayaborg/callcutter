// Builds the call page, one file: bundles call.ts and lays it and the bike into call.html.  -> page/call-index.html
import { buildSync } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { callFacts, loadBikes } from '../tests/bikes.mjs';

const here = (name) => new URL(name, import.meta.url);
// Class fields are kept native (target es2022): lowered, the kernel is several times slower.
const { outputFiles } = buildSync({
  entryPoints: [here('call.ts').pathname],
  bundle: true,
  format: 'iife',
  globalName: 'CC',
  target: 'es2022',
  minify: true,
  write: false,
});
const [bike] = await loadBikes();
// One gain for the bike, its loudest pipe's: the pipes keep their differences.
const lufs = bike.pipes[0].lufs.map((_, i) => Math.max(...bike.pipes.map((pipe) => pipe.lufs[i])));
const data = {
  name: bike.name,
  facts: callFacts(bike),
  redlineRpm: bike.engine.redlineRpm,
  inertia: bike.inertia,
  lufs,
  pipes: bike.pipes.map(({ id, name, sound }) => ({ id, name, sound })),
};
writeFileSync(
  here('call-index.html'),
  readFileSync(here('call.html'), 'utf8')
    .replace('__BUNDLE__', () => outputFiles[0].text)
    .replace('__BIKE__', () => JSON.stringify(data)),
);
console.log(`page/call-index.html: ${bike.name}, ${data.pipes.map(({ name }) => name).join(', ')}`);
