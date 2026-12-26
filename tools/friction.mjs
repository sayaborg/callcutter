// Turns each four-stroke by hand, throttle open and key off, and takes what its gas costs from Honda's law for the whole, whose
// numbers are below: writes the rest, `rubbing`, into engines/bikes/.  node --import tsx tools/friction.mjs [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { FRICTION, GasEngine } from '../src/gas-engine.js';
import { gasFacts, loadBikes } from '../tests/bikes.mjs';

const RATE = 24000;
/**
 * Yagi and others (SAE 900223): C2 of 150 to 200 kPa and C1 of 2 to 4e-6 kPa/rpm^2, both times 0.6 to 0.8. Here in bar and
 * 1,000 rpm, at the middle, but C1 at its least: it goes by the valves, and the engine measured at 4e-6 has an inlet of a fifth of
 * its bore's area, ours of 0.27 to 0.34.
 */
const LAW = [1.75 * 0.7, 0.02 * 0.7];
/** For a small single, the numbers of the one engine they are given for: a 97 cc single of Honda's, 150 kPa times 0.65. */
const SINGLE = [1.5 * 0.65, 0.02 * 0.65];
const asked = process.argv.slice(2);
for (const bike of await loadBikes()) {
  if ((asked.length && !asked.includes(bike.id)) || bike.facts.crankcase) continue;
  const { facts, pipes } = bike;
  const law = pipes[0].sound.exhaust.primaries.length === 1 ? SINGLE : LAW;
  // The least squares of the rest on a constant and the square of the speed.
  const found = [0.15, 0.35, 0.55, 0.75, 0.95].map((share) => {
    const engine = new GasEngine(pipes[0].sound, gasFacts(bike, pipes[0]), RATE);
    engine.key = false;
    engine.throttle = 1;
    engine.held = share * facts.redlineRpm;
    for (let n = 0; n < 0.8 * RATE; n++) engine.step();
    const before = engine.gasWork;
    let peak = 0;
    const samples = 0.4 * RATE;
    for (let n = 0; n < samples; n++) {
      engine.step();
      peak += engine.cylinders[0].lastPeak / samples;
    }
    const cycles = (engine.held / 120) * 0.4;
    const gas = (before - engine.gasWork) / (cycles * engine.swept * engine.cylinders.length * 1e5);
    const x = (engine.held / 1000) ** 2;
    return { x, y: law[0] + law[1] * x - gas - FRICTION[1] * peak };
  });
  const mean = (of) => found.reduce((sum, one) => sum + of(one), 0) / found.length;
  const [x, y] = [mean((one) => one.x), mean((one) => one.y)];
  // Where the gas takes all that grows, the rubbing does not shrink.
  const grows = Math.max(0, mean((one) => (one.x - x) * (one.y - y)) / mean((one) => (one.x - x) ** 2));
  const rubbing = [y - grows * x, grows].map((value) => +value.toPrecision(3));
  console.log(bike.id, rubbing.join(' '));
  const file = new URL(`../engines/bikes/${bike.id}.json`, import.meta.url);
  const written = JSON.parse(await readFile(file, 'utf8'));
  await writeFile(file, `${JSON.stringify({ ...written, rubbing }, null, 2)}\n`);
}
