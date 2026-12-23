// Plays each bike's pipes at the engine's rates and writes their loudness into engines/bikes/, by SUPER OUTRIDE's meter
// (origin/tools/authoring/engine-loudness.ts, version 8).  node --import tsx tools/bike-loudness.mjs [--version=ID] [--pipe=ID] [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { compressed } from '../src/engine-chain.js';
import { EXHAUST_RATE_DIVISORS, RateRaiser } from '../src/exhaust-rate.js';
import { GasEngine } from '../src/gas-engine.js';
import { gasFacts, loadBikes } from '../tests/bikes.mjs';

const RATE = 48000;
/** The gas's engine turns itself, so it is played: seconds at a throttle. */
const PLAY = [
  [1, 0],
  [1.5, 1],
  [1.7, 0],
  [1.5, 0.3],
  [0.5, 0],
];

/** BS.1770-4's K-weighting at 48 kHz, as the game's tool has it. */
const K_WEIGHTING = [
  { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
  { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] },
];

function integratedLoudness(signal) {
  let weighted = signal;
  for (const { b, a } of K_WEIGHTING) {
    const out = new Float64Array(weighted.length);
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0;
    for (let n = 0; n < weighted.length; n++) {
      const x = weighted[n];
      const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
      [x2, x1, y2, y1] = [x1, x, y1, y];
      out[n] = y;
    }
    weighted = out;
  }
  const powers = [];
  for (let start = 0; start + 0.4 * RATE <= weighted.length; start += 0.1 * RATE) {
    let sum = 0;
    for (let n = start; n < start + 0.4 * RATE; n++) sum += weighted[n] ** 2;
    powers.push(sum / (0.4 * RATE));
  }
  const loudness = (power) => -0.691 + 10 * Math.log10(power);
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const audible = powers.filter((power) => loudness(power) > -70);
  // Nothing above the meter's floor: the floor itself.
  if (!audible.length) return -70;
  const gate = loudness(mean(audible)) - 10;
  return loudness(mean(audible.filter((power) => loudness(power) > gate)));
}

// `--version=ID` measures one of `VERSIONS`, which K has yet to judge.
const version = process.argv.find((word) => word.startsWith('--version='))?.slice(10) ?? '';
// `--pipe=ID` keeps to one pipe.
const only = process.argv.find((word) => word.startsWith('--pipe='))?.slice(7);
const asked = process.argv.slice(2).filter((word) => !word.startsWith('--'));
for (const bike of await loadBikes()) {
  if (asked.length && !asked.includes(bike.id)) continue;
  const file = new URL(`../engines/bikes/${bike.id}.json`, import.meta.url);
  const written = JSON.parse(await readFile(file, 'utf8'));
  const played = (sound, gas) =>
    EXHAUST_RATE_DIVISORS.map((divisor) => {
      const engine = new GasEngine(sound, gas, RATE / divisor);
      const raiser = new RateRaiser(divisor);
      engine.start();
      for (let n = 0; n < RATE / divisor; n++) engine.step();
      const signal = [];
      for (const [seconds, throttle] of PLAY) {
        engine.throttle = throttle;
        for (let n = 0; n < (seconds * RATE) / divisor; n++) {
          raiser.push(engine.step());
          signal.push(...raiser.ready);
        }
      }
      return +integratedLoudness(compressed(Float64Array.from(signal), RATE)).toFixed(2);
    });
  for (const [i, pipe] of bike.pipes.entries()) {
    if (only && pipe.id !== only) continue;
    const kept = version ? written.pipes[i].versions[version] : written.pipes[i];
    kept.lufs = played(pipe.sound, gasFacts(bike, pipe, version));
    console.log(bike.id, pipe.id, kept.lufs);
  }
  await writeFile(file, `${JSON.stringify(written, null, 2)}\n`);
}
