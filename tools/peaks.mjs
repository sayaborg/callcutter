// Plays each bike's pipes with the standard sound, idling and at every throttle, and writes the greatest pressure each
// gives into engines/bikes/, `peak`: what the page's level is set by where it leaves the sound as strong and as weak as it
// is calculated.  node --import tsx tools/peaks.mjs [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { RateRaiser } from '../src/exhaust-rate.js';
import { GasEngine } from '../src/gas-engine.js';
import { gasFacts, loadBikes } from '../tests/bikes.mjs';

const RATE = 24000;
/** Seconds at a throttle: started, revved out, shut, blipped as in a call. */
const PLAY = [[1.5, 0], [1.5, 1], [2, 0], ...Array(6).fill([[0.13, 0.8], [0.22, 0]]).flat(), [1, 0.3], [1, 0.6]];
const asked = process.argv.slice(2);
for (const bike of await loadBikes()) {
  if (asked.length && !asked.includes(bike.id)) continue;
  const peaks = [];
  for (const pipe of bike.pipes) {
    const engine = new GasEngine(pipe.sound, gasFacts(bike, pipe), RATE);
    const raiser = new RateRaiser(2);
    let most = 0;
    engine.start();
    for (const [seconds, throttle] of PLAY) {
      engine.throttle = throttle;
      for (let n = 0; n < seconds * RATE; n++) {
        raiser.push(engine.step());
        for (const x of raiser.ready) most = Math.max(most, Math.abs(x));
      }
    }
    console.log(bike.id, pipe.id, (20 * Math.log10(most)).toFixed(1));
    peaks.push(+most.toPrecision(3));
  }
  const file = new URL(`../engines/bikes/${bike.id}.json`, import.meta.url);
  const written = JSON.parse(await readFile(file, 'utf8'));
  written.pipes.forEach((pipe, i) => (pipe.peak = peaks[i]));
  await writeFile(file, `${JSON.stringify(written, null, 2)}\n`);
}
