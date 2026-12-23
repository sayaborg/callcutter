// Plays each bike's pipes through calls until their steel takes as much heat as it gives, and writes how hot each tube
// is then, K, into engines/bikes/ (`walls`): what minutes of calls leave. Before tools/idle.mjs --version=heat and =all.
//  node --import tsx tools/walls.mjs [--pipe=ID] [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { GasEngine } from '../src/gas-engine.js';
import { gasFacts, loadBikes } from '../tests/bikes.mjs';

const RATE = 12000;
/** A call: seconds at a throttle. */
const CALL = [
  [0.12, 0.7],
  [0.25, 0],
  [0.12, 0.7],
  [0.25, 0],
  [0.25, 1],
  [0.45, 0],
];
const only = process.argv.find((word) => word.startsWith('--pipe='))?.slice(7);
const asked = process.argv.slice(2).filter((word) => !word.startsWith('--'));
for (const bike of await loadBikes()) {
  if (asked.length && !asked.includes(bike.id)) continue;
  const file = new URL(`../engines/bikes/${bike.id}.json`, import.meta.url);
  const written = JSON.parse(await readFile(file, 'utf8'));
  for (const [i, pipe] of bike.pipes.entries()) {
    if (only && pipe.id !== only) continue;
    const engine = new GasEngine(pipe.sound, { ...gasFacts(bike, pipe, 'all'), idle: pipe.idle }, RATE);
    engine.start();
    for (let n = 0; n < 2 * RATE; n++) engine.step();
    // Each call counts for more than itself, or a minute of calls would take a minute: twelvefold, a wool's core more.
    let moved = Infinity;
    for (let call = 0; call < 80 && moved > 1; call++) {
      const before = engine.walls.map(({ kelvin }) => kelvin);
      for (const [seconds, throttle] of CALL) {
        engine.throttle = throttle;
        for (let n = 0; n < seconds * RATE; n++) engine.step();
      }
      moved = 0;
      engine.walls.forEach((wall, w) => {
        const change = (wall.lined ? 60 : 12) * (wall.kelvin - before[w]);
        wall.kelvin += change;
        moved = Math.max(moved, Math.abs(change));
      });
    }
    written.pipes[i].walls = engine.walls.map(({ kelvin }) => Math.round(kelvin));
    console.log(bike.id, pipe.id, Math.round(engine.rpm), written.pipes[i].walls.join(' '));
  }
  await writeFile(file, `${JSON.stringify(written, null, 2)}\n`);
}
