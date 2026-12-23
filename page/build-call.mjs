// Builds the call page, one file: bundles call.ts and lays it and the bikes into call.html.  -> page/call-index.html
import { buildSync } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { callFacts, gasFacts, loadBikes } from '../tests/bikes.mjs';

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
  'CBX400F_1981', 'XJR400_1993', 'JADE_1991', 'BALIUS_1991', 'ZX25R_2020', // four cylinders
  'CB400T_1977', 'GS400_1976', 'VT250F_1982', // two
  'GT380_1972', 'KH250_1976', 'RZ250_1980', // two-strokes
  'CIVIC_TYPE_R_1997', // the car
];
const loaded = await loadBikes();
const unlisted = loaded.filter(({ id }) => !ORDER.includes(id));
if (unlisted.length) throw new Error(`Not in the page's order: ${unlisted.map(({ id }) => id).join(', ')}`);
const data = await Promise.all(ORDER.map(async (id) => {
  const bike = loaded.find((one) => one.id === id);
  return {
    id,
    name: bike.name,
    kind: bike.kind,
    facts: callFacts(bike),
    gas: await gasFacts(bike, bike.pipes[0]),
    laterGas: await gasFacts(bike, bike.pipes[0], false, 'heats'),
    redlineRpm: bike.engine.redlineRpm,
    // One gain for the bike, its loudest pipe's: the pipes keep their differences.
    lufs: bike.pipes[0].lufs.map((_, i) => Math.max(...bike.pipes.map((pipe) => pipe.lufs[i]))),
    newLufs: bike.pipes[0].newLufs.map((_, i) => Math.max(...bike.pipes.map((pipe) => pipe.newLufs[i]))),
    gasLufs: bike.pipes[0].gasLufs.map((_, i) => Math.max(...bike.pipes.map((pipe) => pipe.gasLufs[i]))),
    trainLufs: bike.pipes[0].train?.gasLufs.map((_, i) => Math.max(...bike.pipes.map((pipe) => pipe.train.gasLufs[i]))),
    wallsLufs: bike.pipes[0].walls.gasLufs.map((_, i) => Math.max(...bike.pipes.map((pipe) => pipe.walls.gasLufs[i]))),
    temperaturesLufs: bike.pipes[0].temperatures.gasLufs.map((_, i) => Math.max(...bike.pipes.map((pipe) => pipe.temperatures.gasLufs[i]))),
    heatsLufs: bike.pipes[0].heats.gasLufs.map((_, i) => Math.max(...bike.pipes.map((pipe) => pipe.heats.gasLufs[i]))),
    lowCam: bike.lowCam,
    pipes: bike.pipes.map(({ id, name, sound, idle, headersBefore, train, walls, temperatures, heats }) => ({ id, name, sound, idle, headersBefore, train, walls: { idle: walls.idle }, temperatures: { idle: temperatures.idle }, heats: { idle: heats.idle } })),
  };
}));
writeFileSync(
  here('call-index.html'),
  readFileSync(here('call.html'), 'utf8')
    .replace('__BUNDLE__', () => outputFiles[0].text)
    .replace('__BIKES__', () => JSON.stringify(data)),
);
for (const { name, pipes } of data) console.log(`${name}: ${pipes.map((pipe) => pipe.name).join(', ')}`);
