// Finds how far each engine's starting device, pulled, opens its throttle or its own passage beyond the idle screw, so
// that the warm engine with its stock pipe turns at its fast idle: writes `fastIdle.opening` into engines/bikes/.
//  node --import tsx tools/fast-idle.mjs [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { GasEngine } from '../src/gas-engine.js';
import { gasFacts, loadBikes } from '../tests/bikes.mjs';

const RATE = 24000;
const asked = process.argv.slice(2);
const turns = (bike, pipe, fast) => {
  const engine = new GasEngine(pipe.sound, { ...gasFacts(bike, pipe), fast }, RATE);
  engine.start();
  // Pulled once it runs: a warm engine may drown in the device's fuel before it catches.
  for (let n = 0; n < 1.5 * RATE; n++) engine.step();
  engine.choke = 1;
  for (let n = 0; n < 3 * RATE; n++) engine.step();
  let sum = 0;
  for (let n = 0; n < 2 * RATE; n++) {
    engine.step();
    sum += engine.rpm;
  }
  return sum / (2 * RATE);
};
for (const bike of await loadBikes()) {
  if (asked.length && !asked.includes(bike.id)) continue;
  const file = new URL(`../engines/bikes/${bike.id}.json`, import.meta.url);
  const written = JSON.parse(await readFile(file, 'utf8'));
  const pipe = bike.pipes.find(({ id }) => id === 'STOCK');
  let low = 0.0001;
  let high = 0.05;
  for (let round = 0; round < 10; round++) {
    const middle = Math.sqrt(low * high);
    if (turns(bike, pipe, middle) > bike.fastIdle.rpm) high = middle;
    else low = middle;
  }
  written.fastIdle.opening = +high.toPrecision(3);
  await writeFile(file, `${JSON.stringify(written, null, 2)}\n`);
  console.log(bike.id, high.toPrecision(3), Math.round(turns(bike, pipe, high)), 'of', bike.fastIdle.rpm);
}
