import assert from 'node:assert/strict';
import test from 'node:test';
import { CallEngine } from '../src/call-engine.js';
import { callFacts, loadBikes } from './bikes.mjs';

const bike = (await loadBikes()).find(({ id }) => id === 'CBX400F_1981');
const DT = 1 / 3000;

function running(rpm) {
  const engine = new CallEngine(callFacts(bike));
  engine.start();
  run(engine, 3);
  if (rpm) engine.rpm = rpm;
  return engine;
}
function run(engine, seconds) {
  for (let t = 0; t < seconds; t += DT) engine.step(DT);
  return engine;
}
/** Seconds until the engine has fallen (or risen) past `rpm`. */
function until(engine, rpm) {
  const above = engine.rpm > rpm;
  for (let t = 0; t < 5; t += DT) {
    if (engine.rpm > rpm !== above) return t;
    engine.step(DT);
  }
  return Infinity;
}

test('the starter brings the engine to its idle, and it stays there', () => {
  const engine = running();
  assert.equal(engine.state, 'running');
  for (let i = 0; i < 20; i++) assert.ok(Math.abs(run(engine, 0.1).rpm - 1200) < 40, `idles at ${engine.rpm}`);
});

test('with the throttle shut the engine falls from 8,000 to 3,000 rpm in 0.38 s at its estimated weight, and in twice that as played', () => {
  for (const [weight, seconds] of [[1, 0.38], [undefined, 0.76]]) {
    const engine = running(8000);
    if (weight) engine.weight = weight;
    const fell = until(engine, 3000);
    assert.ok(Math.abs(fell - seconds) < 0.03, `${weight}: ${fell} s`);
  }
});

test('full throttle takes the engine from idle to 8,000 rpm in about 0.4 s, and a little longer through its carburettors', () => {
  const rises = [false, true].map((slides) => {
    const engine = running();
    engine.slides = slides;
    engine.throttle = 1;
    return until(engine, 8000);
  });
  assert.ok(rises[0] > 0.35 && rises[0] < 0.45, `${rises[0]} s`);
  // Its vacuum carburettors' slides hold it back, and only while they rise.
  assert.ok(rises[1] > 1.15 * rises[0] && rises[1] < 1.5 * rises[0], `${rises[1]} s`);
});

test('more throttle holds the free engine faster', () => {
  let before = 1200;
  for (const throttle of [0.15, 0.25, 0.35, 0.5, 1]) {
    const engine = running();
    engine.throttle = throttle;
    run(engine, 3);
    assert.ok(engine.rpm > before + 500, `${throttle}: ${engine.rpm}`);
    before = engine.rpm;
  }
});

test('half clutch under an open throttle holds a lower speed, lower the deeper', () => {
  let before = Infinity;
  for (const clutch of [0, 0.3, 0.45, 0.55]) {
    const engine = running();
    engine.throttle = 0.5;
    run(engine, 1);
    engine.clutch = clutch;
    const held = run(engine, 2).rpm;
    assert.ok(Math.abs(run(engine, 0.5).rpm - held) < 60, `${clutch} does not hold: ${held}, ${engine.rpm}`);
    assert.ok(held < before - 200 && held > 3000, `${clutch}: ${held}`);
    before = held;
  }
});

test('the throttle shut on half clutch: a short slip only dips, holding on stalls, and the starter brings it back', () => {
  const slip = running(8000);
  slip.clutch = 0.5;
  run(slip, 0.1);
  slip.clutch = 0;
  assert.ok(slip.rpm < 7500);
  run(slip, 2);
  assert.equal(slip.state, 'running');
  const held = running(8000);
  held.clutch = 0.5;
  run(held, 1);
  assert.equal(held.state, 'stopped');
  assert.equal(held.rpm, 0);
  held.clutch = 0;
  held.start();
  run(held, 2);
  assert.equal(held.state, 'running');
});
