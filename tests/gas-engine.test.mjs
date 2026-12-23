import assert from 'node:assert/strict';
import test from 'node:test';
import { flameSpeed } from '../src/flame.js';
import { AIR, criticalRatio, endFlow, headIntoTube, Space, through } from '../src/gas-law.js';
import { GasTrain } from '../src/gas-train.js';
import { GasEngine } from '../src/gas-engine.js';
import { gasFacts, loadBikes } from './bikes.mjs';

const bikes = await loadBikes();
const RATE = 24000;
const mount = async (id, pipe, train = false) => {
  const bike = bikes.find((one) => one.id === id);
  const fitted = bike.pipes.find((one) => one.id === pipe) ?? bike.pipes[0];
  const { sound } = train ? fitted.train : fitted;
  return new GasEngine(sound, await gasFacts(bike, train ? fitted.train : fitted, train), RATE);
};
const run = (engine, seconds) => {
  for (let n = 0; n < seconds * RATE; n++) engine.step();
  return engine;
};
/** The torque it gives held at `rpm` with the throttle at `throttle`, N m. */
const torque = (engine, rpm, throttle) => {
  Object.assign(engine, { state: 'running', held: rpm, throttle });
  run(engine, 0.4);
  engine.work = 0;
  const cycles = Math.round((0.4 * rpm) / 120);
  run(engine, (cycles * 120) / rpm);
  return engine.work / (cycles * 4 * Math.PI);
};

test('gas passed between two spaces keeps its mass and its energy, and stops at their balance', () => {
  const a = new Space(1e-4);
  const b = new Space(3e-4);
  a.P = 8;
  a.M = 2e-4;
  const mass = a.M + b.M;
  const energy = a.P * a.V + b.P * b.V;
  for (let n = 0; n < 2000; n++) {
    const T = a.T;
    const q = through(2e-6 * Math.sqrt(T), criticalRatio(1), a.P, b.P, AIR.gamma / a.V, AIR.gamma / b.V);
    a.lose(q, T);
    b.gain(q, T, 0, 0);
    assert.ok(a.P >= b.P - 1e-12, 'overshot');
  }
  assert.ok(Math.abs(a.M + b.M - mass) < 1e-15);
  assert.ok(Math.abs(a.P * a.V + b.P * b.V - energy) < 1e-15);
  assert.ok(a.P - b.P < 1e-6);
});

test('a throat passes what the isentropic nozzle passes, within 3 %', () => {
  const g = AIR.gamma;
  for (const r of [0.3, 0.6, 0.7, 0.8, 0.9, 0.97]) {
    const least = Math.max(r, (2 / (g + 1)) ** (g / (g - 1)));
    const nozzle = Math.sqrt((2 / (g - 1)) * (least ** (2 / g) - least ** ((g + 1) / g)));
    const ours = through(0.5846, criticalRatio(1), 1, r, 0, 0);
    assert.ok(Math.abs(ours / nozzle - 1) < 0.03, `${r}: ${ours} for ${nozzle}`);
  }
  assert.ok(headIntoTube(1) === 1 && headIntoTube(0.5) === 0.5);
});

test("a tube's end gives back no more than came to it", () => {
  for (const w of [-0.3, -0.01, 0.01, 0.3])
    for (const K of [0, 1]) {
      const back = w - endFlow(2 * w, 1, w > 0 ? K : 1);
      assert.ok(Math.abs(back) <= Math.abs(w) + 1e-12);
    }
});

test('petrol burns fastest a little rich, and not at all in two fifths of burned gas', () => {
  const at = (phi, burned = 0) => flameSpeed(phi, 2, 10, burned);
  assert.ok(at(1.15) > at(0.8) && at(1.15) > at(1.6));
  assert.ok(at(1.1, 0.35) > 0 && at(1.1, 0.4) === 0);
});

test('from its dimensions alone, a four-stroke gives its published greatest power within a quarter', async () => {
  for (const id of ['CBX400F_1981', 'XJR400_1993', 'VT250F_1982', 'CB400T_1977', 'GS400_1976', 'ZX25R_2020']) {
    const { torqueCurve } = bikes.find((one) => one.id === id).engine;
    const peak = torqueCurve.reduce((a, b) => (a.rpm * a.torqueNewtonMeters > b.rpm * b.torqueNewtonMeters ? a : b));
    const ratio = torque(await mount(id, 'STOCK'), peak.rpm, 1) / peak.torqueNewtonMeters;
    assert.ok(ratio > 0.75 && ratio < 1.25, `${id}: ${ratio}`);
  }
});

test('each engine starts, idles at its published speed by the gas alone, and comes back to it from blips', async () => {
  for (const { id, engine: facts } of bikes) {
    const engine = await mount(id);
    engine.start();
    run(engine, 2.5);
    let sum = 0;
    for (let n = 0; n < 30; n++) sum += run(engine, 0.05).rpm / 30;
    // A two-stroke fires now and then at idle, and wanders.
    assert.ok(Math.abs(sum / facts.idleRpm - 1) < (facts.cycle === 1 ? 0.2 : 0.12), `${id} idles at ${sum}`);
    for (let blip = 0; blip < 4; blip++) {
      engine.throttle = 0.6;
      run(engine, 0.15);
      engine.throttle = 0;
      run(engine, 0.25);
    }
    assert.ok(run(engine, 4).state === 'running', `${id} stalls after blips`);
    engine.clutch = 1;
    assert.equal(run(engine, 1.5).state, 'stopped');
  }
});

test('fresh gas scavenges a cylinder as the measured law of whole mixing has it (Foudray 2002)', () => {
  // SE = v / (v + q (1 - v)), v = 1 - exp(-L): q the burned gas's density over the fresh, L the fresh volumes let in.
  const q = 0.4;
  const cylinder = new Space(1);
  Object.assign(cylinder, { M: q, air: 0, fuel: 0 });
  const step = 1e-4;
  for (let n = 1; n <= 10000; n++) {
    cylinder.gain(step, 1, 1, 0);
    cylinder.lose(step, cylinder.T);
    if (n % 2500) continue;
    const v = 1 - Math.exp(-n * step);
    assert.ok(Math.abs(cylinder.air / cylinder.M - v / (v + q * (1 - v))) < 1e-3);
  }
});

test("a port draws back what it let out last, and a tube's train loses nothing", () => {
  const train = new GasTrain(1);
  const rest = new Space(1);
  const cylinder = new Space(1);
  const mass = rest.M + cylinder.M;
  const fresh = rest.air + cylinder.air;
  for (let n = 0; n < 300; n++) train.push(0.01, 3, 0, 0, rest);
  for (let n = 0; n < 20; n++) train.push(0.01, 1.5, 0.9, 0.1, rest);
  const { air } = cylinder;
  train.draw(0.15, cylinder, rest, 2);
  assert.ok(Math.abs(cylinder.air - air - (0.15 / 1.5) * 0.9) < 1e-9);
  train.draw(2, cylinder, rest, 2);
  const sent = 3 / 3 + 0.2 / 1.5;
  assert.ok(Math.abs(rest.M + cylinder.M - mass - sent) < 1e-9);
  assert.ok(Math.abs(rest.air + cylinder.air - fresh - (0.2 / 1.5) * 0.9) < 1e-9);
});

test('in order, the two-strokes come nearer their published greatest torque, idle and come back from blips', async () => {
  for (const [id, least] of [['GT380_1972', 0.75], ['KH250_1976', 0.8], ['RZ250_1980', 0.65]]) {
    const { torqueCurve, idleRpm } = bikes.find((one) => one.id === id).engine;
    const most = Math.max(...torqueCurve.map(({ torqueNewtonMeters }) => torqueNewtonMeters));
    let best = 0;
    for (const rpm of [5000, 5500, 6000, 6500, 7000, 7500])
      best = Math.max(best, torque(await mount(id, 'CHAMBER', true), rpm, 1));
    assert.ok(best > least * most && best < 1.15 * most, `${id}: ${best} of ${most}`);
    const engine = await mount(id, 'KING', true);
    engine.start();
    run(engine, 2.5);
    assert.ok(engine.rpm > 0.6 * idleRpm && engine.rpm < 1.5 * idleRpm, `${id} idles at ${engine.rpm}`);
    for (let blip = 0; blip < 4; blip++) {
      engine.throttle = 0.6;
      run(engine, 0.15);
      engine.throttle = 0;
      run(engine, 0.25);
    }
    assert.equal(run(engine, 3).state, 'running');
  }
});
