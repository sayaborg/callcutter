// Holds each engine at one speed after another with the throttle open, as a dynamometer does, and prints its torque and
// power beside the published peaks (engines/bikes/). It writes nothing.
//  node --import tsx tools/dyno.mjs [--gas | --train | --temperatures] [--pipe=ID] [bike ...]
import { GasEngine } from '../src/gas-engine.js';
import { gasFacts, loadBikes } from '../tests/bikes.mjs';

const RATE = 24000;
/** The metric horsepower the makers publish, W. */
const PS = 735.5;
const gas = process.argv.includes('--gas');
const train = process.argv.includes('--train');
const temperatures = process.argv.includes('--temperatures');
const wanted = process.argv.find((word) => word.startsWith('--pipe='))?.slice(7) ?? 'STOCK';
const asked = process.argv.slice(2).filter((word) => !word.startsWith('--'));

/** The torque at the crank held at `rpm`, N m. */
const torque = (sound, facts, rpm) => {
  const engine = new GasEngine(sound, facts, RATE);
  Object.assign(engine, { state: 'running', held: rpm, throttle: 1 });
  for (let n = 0; n < 0.4 * RATE; n++) engine.step();
  engine.work = 0;
  // Whole cycles of a four-stroke, about 0.4 s of them.
  const cycles = Math.round((0.4 * rpm) / 120);
  const samples = Math.round(((cycles * 120) / rpm) * RATE);
  for (let n = 0; n < samples; n++) engine.step();
  return engine.work / (cycles * 4 * Math.PI);
};
/** As `gasFacts` and the pipe's sound for the calculation asked for: the tubes' walls unless told otherwise. */
const mounted = async (bike, pipe) => {
  if (temperatures) return [pipe.temperatures.sound, await gasFacts(bike, pipe.temperatures, pipe.train !== undefined, true, true)];
  if (!gas && !train && pipe.walls) return [pipe.walls.sound, await gasFacts(bike, pipe.walls, pipe.train !== undefined, true)];
  if (!gas && pipe.train) return [pipe.train.sound, await gasFacts(bike, pipe.train, true)];
  return [pipe.sound, await gasFacts(bike, pipe)];
};

for (const bike of await loadBikes()) {
  if (asked.length && !asked.includes(bike.id)) continue;
  const pipe = bike.pipes.find(({ id }) => id === wanted);
  if (!pipe) continue;
  const [sound, facts] = await mounted(bike, pipe);
  const { torqueCurve, redlineRpm } = bike.engine;
  const power = ({ rpm, torqueNewtonMeters }) => (torqueNewtonMeters * rpm * Math.PI) / 30 / PS;
  const published = {
    torque: torqueCurve.reduce((a, b) => (b.torqueNewtonMeters > a.torqueNewtonMeters ? b : a)),
    power: torqueCurve.reduce((a, b) => (power(b) > power(a) ? b : a)),
  };
  const points = [];
  for (let step = 4; step <= 22; step++) {
    const rpm = Math.round((redlineRpm * step) / 20);
    points.push({ rpm, torqueNewtonMeters: torque(sound, facts, rpm) });
  }
  const best = {
    torque: points.reduce((a, b) => (b.torqueNewtonMeters > a.torqueNewtonMeters ? b : a)),
    power: points.reduce((a, b) => (power(b) > power(a) ? b : a)),
  };
  const N = (point) => `${point.torqueNewtonMeters.toFixed(1)} N m at ${point.rpm}`;
  const P = (point) => `${power(point).toFixed(1)} PS at ${point.rpm}`;
  console.log(`${bike.id} ${pipe.id}: ${N(best.torque)} (published ${N(published.torque)}), ${P(best.power)} (published ${P(published.power)})`);
  console.log(`  ${points.map((point) => `${point.rpm}:${point.torqueNewtonMeters.toFixed(1)}`).join(' ')}`);
}
