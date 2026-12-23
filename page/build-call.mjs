// Builds the call page, one file: bundles call.ts and lays it and the bikes into call.html.  -> page/call-index.html
import { buildSync } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { VERSIONS } from '../src/versions.js';
import { loadBikes } from '../tests/bikes.mjs';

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
// The bikes in the order the page lists them: the calls' own first, by how they fire.
const ORDER = [
  'CBX400F_1981',
  'XJR400_1993',
  'JADE_1991',
  'BALIUS_1991',
  'ZX25R_2020', // four cylinders
  'CB400T_1977',
  'GS400_1976',
  'VT250F_1982', // two
  'GT380_1972',
  'KH250_1976',
  'RZ250_1980', // two-strokes
  'CIVIC_TYPE_R_1997', // the car
];
/** What `of` gives for the standard and each version. */
const each = (of) => Object.fromEntries(['', ...Object.keys(VERSIONS)].map((version) => [version, of(version)]));
const played = (pipe, version) => (version ? pipe.versions[version] : pipe);
const loudest = (pipes) => pipes[0].lufs.map((_, i) => Math.max(...pipes.map(({ lufs }) => lufs[i])));
const loaded = await loadBikes();
const unlisted = loaded.filter(({ id }) => !ORDER.includes(id));
if (unlisted.length) throw new Error(`Not in the page's order: ${unlisted.map(({ id }) => id).join(', ')}`);
const data = ORDER.map((id) => {
  const bike = loaded.find((one) => one.id === id);
  return {
    id,
    name: bike.name,
    kind: bike.kind,
    facts: bike.facts,
    // The dial's end: where the published torque does.
    topRpm: bike.engine.torqueCurve.at(-1).rpm,
    // One gain for the bike, its loudest pipe's: the pipes keep their differences.
    lufs: each((version) => loudest(bike.pipes.map((pipe) => played(pipe, version)))),
    pipes: bike.pipes.map((pipe) => {
      const { id, name, sound, walls } = pipe;
      return { id, name, sound, walls, idle: each((version) => played(pipe, version).idle) };
    }),
  };
});
writeFileSync(
  here('call-index.html'),
  readFileSync(here('call.html'), 'utf8')
    .replace('__BUNDLE__', () => outputFiles[0].text)
    .replace('__BIKES__', () => JSON.stringify(data)),
);
for (const { name, pipes } of data) console.log(`${name}: ${pipes.map((pipe) => pipe.name).join(', ')}`);
