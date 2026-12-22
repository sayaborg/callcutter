import assert from 'node:assert/strict';
import test from 'node:test';
import { CallEngine } from '../src/call-engine.js';
import { ExhaustRenderer } from '../src/exhaust-rate.js';
import { callFacts, loadBikes } from './bikes.mjs';

const bikes = await loadBikes();
const DT = 1 / 3000;

function run(engine, seconds, each) {
  for (let t = 0; t < seconds; t += DT) {
    engine.step(DT);
    each?.(engine);
  }
  return engine;
}
function idling(bike) {
  const engine = new CallEngine(callFacts(bike));
  engine.start();
  return run(engine, 3);
}

for (const bike of bikes) {
  const { idleRpm, torqueCurve } = bike.engine;
  test(`${bike.id} idles, revs on full throttle and comes back to its idle`, () => {
    const engine = idling(bike);
    assert.equal(engine.state, 'running');
    assert.ok(Math.abs(engine.rpm - idleRpm) < 60, `idles at ${engine.rpm}`);
    engine.throttle = 1;
    run(engine, 4);
    assert.ok(engine.rpm > 0.95 * bike.engine.redlineRpm, `reaches ${engine.rpm}`);
    assert.ok(engine.rpm <= torqueCurve[torqueCurve.length - 1].rpm);
    engine.throttle = 0;
    run(engine, 10); // the car's flywheel takes nine seconds
    assert.equal(engine.state, 'running');
    assert.ok(Math.abs(engine.rpm - idleRpm) < 60, `comes back to ${engine.rpm}`);
  });

  test(`${bike.id}'s estimated inertia lies in its range, and every pipe sounds and has been measured`, () => {
    const { low, value, high } = bike.inertia;
    assert.ok(low < value && value < high);
    for (const { id, sound, lufs } of bike.pipes) {
      assert.equal(lufs.length, 4, `${id} is not measured`);
      const kernel = new ExhaustRenderer(sound, 48000, 4, 0.004);
      const samples = 24000;
      const out = new Float64Array(samples);
      kernel.render(out, 0, samples, new Float64Array(samples).fill(6000), new Float64Array(samples).fill(1), true);
      assert.ok(out.every(Number.isFinite), `${id} breaks`);
      assert.ok(out.some((x) => Math.abs(x) > 1e-6), `${id} is silent`);
    }
  });
}

test('the ZX-25R bounces off its limiter at full throttle; a bike without one is never cut', () => {
  const bike = bikes.find(({ id }) => id === 'ZX25R_2020');
  const { rpm } = bike.limiter;
  const engine = idling(bike);
  engine.throttle = 1;
  run(engine, 2);
  let cuts = 0, was = engine.cut, least = Infinity, most = 0;
  run(engine, 2, () => {
    if (engine.cut && !was) cuts++;
    was = engine.cut;
    least = Math.min(least, engine.rpm);
    most = Math.max(most, engine.rpm);
  });
  assert.ok(cuts / 2 > 5 && cuts / 2 < 17, `${cuts / 2} cuts a second`);
  assert.ok(least > 0.9 * rpm && most < 1.01 * rpm, `${least} to ${most}`);
  engine.throttle = 0;
  run(engine, 1);
  assert.equal(engine.cut, false);

  const other = idling(bikes.find(({ id }) => id === 'CBX400F_1981'));
  other.throttle = 1;
  run(other, 2, () => assert.equal(other.cut, false));
});
