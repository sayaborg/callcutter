// Turns each engine's idle screw, with each of its pipes on, until it idles by the gas alone at its published speed:
// writes the pipes' `idle` (how far the screw holds the throttle open, of its whole area) into engines/bikes/.
//  node --import tsx tools/idle.mjs [--next] [--pipe=ID] [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { GasEngine } from '../src/gas-engine.js';
import { loadBikes } from '../tests/bikes.mjs';

const RATE = 24000;
// `--next` turns them for the version K has yet to judge.
const next = process.argv.includes('--next');
// `--pipe=ID` keeps to one pipe.
const only = process.argv.find((word) => word.startsWith('--pipe='))?.slice(7);
const asked = process.argv.slice(2).filter((word) => !word.startsWith('--'));
/** The speed it idles at with the screw at `idle`, rpm; 0 if it stalls. */
const idles = (sound, facts, idle, rate = RATE) => {
  const engine = new GasEngine(sound, { ...facts, idle }, rate);
  engine.start();
  for (let n = 0; n < 2.5 * rate; n++) engine.step();
  let sum = 0;
  for (let n = 0; n < 3 * rate; n++) {
    engine.step();
    sum += engine.rpm;
  }
  return engine.state === 'running' ? sum / (3 * rate) : 0;
};
for (const bike of await loadBikes()) {
  if (asked.length && !asked.includes(bike.id)) continue;
  const file = new URL(`../engines/bikes/${bike.id}.json`, import.meta.url);
  const written = JSON.parse(await readFile(file, 'utf8'));
  for (const [i, pipe] of bike.pipes.entries()) {
    if (only && pipe.id !== only) continue;
    const facts = { ...bike.facts, next };
    let low = 0.001;
    let high = 0.02;
    for (let round = 0; round < 8; round++) {
      const middle = Math.sqrt(low * high);
      if (idles(pipe.sound, facts, middle) > facts.idleRpm) high = middle;
      else low = middle;
    }
    high = +high.toPrecision(3);
    (next ? (written.pipes[i].next ??= {}) : written.pipes[i]).idle = high;
    const speeds = [48000, 24000, 12000].map((rate) => Math.round(idles(pipe.sound, facts, high, rate)));
    console.log(bike.id, pipe.id, high, speeds.join(' '), 'of', facts.idleRpm);
  }
  await writeFile(file, `${JSON.stringify(written, null, 2)}\n`);
}
