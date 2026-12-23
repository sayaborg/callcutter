// Measures each bike's pipes at the kernel's rates and writes them into engines/bikes/: SUPER OUTRIDE's drive and meter
// (origin/tools/authoring/engine-loudness.ts, version 8).  node --import tsx tools/bike-loudness.mjs [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { compressed } from '../src/engine-chain.js';
import { EXHAUST_RATE_DIVISORS, ExhaustRenderer, RateRaiser } from '../src/exhaust-rate.js';
import { CallEngine } from '../src/call-engine.js';
import { GasEngine } from '../src/gas-engine.js';
import { callFacts, gasFacts, loadBikes } from '../tests/bikes.mjs';
import { REWORKED } from '../page/call.js';

const RATE = 48000;
const drive = (idle, redline) => [
  [1, idle, idle, 0],
  [3, idle, redline, 1],
  [0.3, redline, redline, 1],
  [1.7, redline, 2500, 0],
  [1.5, 3000, 3500, 0.3],
  [0.5, 3500, idle, 0],
];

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
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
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

// `--gas` measures the gas's engine alone, whose sound the others' parts do not touch.
const gasAlone = process.argv.includes('--gas');
// `--walls` measures only its calculation with the tubes' walls, `--temperatures` the one with each tube's own.
const LATER = ['walls', 'temperatures'];
const alone = LATER.find((step) => process.argv.includes(`--${step}`));
// `--pipe=ID` keeps to one pipe.
const only = process.argv.find((word) => word.startsWith('--pipe='))?.slice(7);
const asked = process.argv.slice(2).filter((word) => !word.startsWith('--'));
for (const bike of await loadBikes()) {
  if (asked.length && !asked.includes(bike.id)) continue;
  const file = new URL(`../engines/bikes/${bike.id}.json`, import.meta.url);
  const written = JSON.parse(await readFile(file, 'utf8'));
  const { idleAir } = new CallEngine(callFacts(bike));
  // `lufs` is the game's kernel's; `newLufs` the reworked sound's, whose throttle never shuts out idle's own air.
  const measure = (sound, model) =>
    EXHAUST_RATE_DIVISORS.map((divisor) => {
      const kernel = new ExhaustRenderer(sound, RATE, divisor, 0.025, model);
      const parts = drive(bike.engine.idleRpm, bike.engine.redlineRpm);
      const signal = new Float64Array(parts.reduce((sum, [seconds]) => sum + Math.round(seconds * RATE), 0));
      let offset = 0;
      for (const [seconds, from, to, opening] of parts) {
        const samples = Math.round(seconds * RATE);
        const rpm = Float64Array.from({ length: samples }, (_, n) => from + ((to - from) * n) / samples);
        const open = rpm.map((speed) => (model ? Math.min(1, opening + (idleAir * 9000) / speed) : opening));
        kernel.render(signal, offset, samples, rpm, open, true);
        offset += samples;
      }
      return +integratedLoudness(compressed(signal, RATE)).toFixed(2);
    });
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
  const gas = await Promise.all(bike.pipes.map((pipe) => gasFacts(bike, pipe)));
  bike.pipes.forEach(({ id, sound }, i) => {
    if (only && id !== only) return;
    const { train } = bike.pipes[i];
    for (const step of alone ? [alone] : LATER) {
      const pipe = bike.pipes[i][step];
      const own = step === 'temperatures';
      const facts = { ...gas[i], idle: pipe.idle, train: train !== undefined, walls: true, temperatures: own, eddies: own };
      written.pipes[i][step].gasLufs = played(pipe.sound, facts);
    }
    if (alone) return console.log(bike.id, written.pipes[i].id, written.pipes[i][alone].gasLufs);
    if (!gasAlone) {
      written.pipes[i].lufs = measure(sound, null);
      written.pipes[i].newLufs = measure(sound, { ...REWORKED, lowCam: bike.lowCam });
    }
    written.pipes[i].gasLufs = played(sound, gas[i]);
    if (train) written.pipes[i].train.gasLufs = played(train.sound, { ...gas[i], idle: train.idle, train: true });
    console.log(bike.id, written.pipes[i].id, written.pipes[i].lufs, written.pipes[i].newLufs, written.pipes[i].gasLufs, written.pipes[i].train?.gasLufs);
  });
  await writeFile(file, `${JSON.stringify(written, null, 2)}\n`);
}
