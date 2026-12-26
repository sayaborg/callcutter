// Plays each bike's pipes, idling and at every throttle, and writes the greatest pressure each gives into engines/bikes/,
// `peak`: what the page sets a pipe's level by.  node --import tsx tools/peaks.mjs [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { GasEngine } from '../src/gas-engine.js';
import { Upsampler } from '../src/upsampler.js';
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
    const upsampler = new Upsampler(2);
    let most = 0;
    let stalls = 0;
    engine.start();
    for (const [seconds, throttle] of PLAY) {
      engine.throttle = throttle;
      for (let n = 0; n < seconds * RATE; n++) {
        upsampler.push(engine.step());
        for (const x of upsampler.ready) most = Math.max(most, Math.abs(x));
        // An engine that did not catch, or stalled, is started again.
        if (engine.state === 'stopped' && !engine.starter && ++stalls) engine.start();
      }
    }
    console.log(bike.id, pipe.id, (20 * Math.log10(most)).toFixed(1), stalls ? `started again ${stalls} times` : '');
    peaks.push(+most.toPrecision(3));
  }
  const file = new URL(`../engines/bikes/${bike.id}.json`, import.meta.url);
  const written = JSON.parse(await readFile(file, 'utf8'));
  written.pipes.forEach((pipe, i) => (pipe.peak = peaks[i]));
  await writeFile(file, `${JSON.stringify(written, null, 2)}\n`);
}
