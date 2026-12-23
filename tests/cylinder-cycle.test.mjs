import assert from 'node:assert/strict';
import test from 'node:test';
import { CallSim, REWORKED } from '../page/call.js';
import { ExhaustRenderer } from '../src/exhaust-rate.js';
import { CylinderCycle } from '../src/cylinder-cycle.js';
import { callFacts, loadBikes } from './bikes.mjs';

const bikes = await loadBikes();
const bike = (id) => bikes.find((one) => one.id === id);
const SETTLED = 40;

/** The share of `count` firings that light, and the least pressure a cylinder opens at, once settled. */
function firings(id, air, count = 400) {
  const { sound } = bike(id).pipes[0];
  const cycle = new CylinderCycle(REWORKED, sound, 48000);
  const volume = sound.sweptVolume * 0.9;
  let lit = 0, least = Infinity;
  for (let n = 0; n < count + SETTLED; n++) {
    cycle.fill(0, air, 3000, volume, true);
    if (n < SETTLED) continue;
    if (cycle.kelvin > (sound.cycleRevolutions === 1 ? 600 : 500)) lit++;
    least = Math.min(least, cycle.opened);
  }
  return { lit: lit / count, least };
}

test('a four-stroke fires at idle and open, and with the throttle shut at speed goes out and draws the exhaust in', () => {
  assert.equal(firings('GS400_1976', 1).lit, 1);
  assert.equal(firings('GS400_1976', 0.24).lit, 1);
  const shut = firings('GS400_1976', 0.03);
  assert.equal(shut.lit, 0);
  assert.ok(shut.least < 0.6, `opens at ${shut.least} of the outside's pressure`);
});

test('a two-stroke fires every time open, and misses more the less it is given', () => {
  assert.equal(firings('RZ250_1980', 1).lit, 1);
  const idle = firings('RZ250_1980', 0.2).lit;
  const shut = firings('RZ250_1980', 0.05).lit;
  assert.ok(idle > 0.4 && idle < 1, `${idle}`);
  assert.ok(shut > 0 && shut < 0.5 * idle, `${shut}`);
});

test('the cylinders\' charges differ about the same mean, and the Civic changes its cam once each way', () => {
  const { sound } = bike('CBX400F_1981').pipes[0];
  const cycle = new CylinderCycle(REWORKED, sound, 48000);
  const shares = [0, 1, 2, 3].map((i) => cycle.share(i, 0.3));
  assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 4) < 1e-9);

  const civic = bike('CIVIC_TYPE_R_1997');
  const cams = new CylinderCycle({ ...REWORKED, lowCam: civic.lowCam }, civic.pipes[0].sound, 48000);
  const change = civic.lowCam.rpm;
  const rides = [change - 300, change, change + 300, change, change - 300].map((rpm) => {
    cams.choose(0, rpm);
    return cams.valve(0) === civic.lowCam;
  });
  assert.deepEqual(rides, [true, true, false, false, true]);
});

test('the limiter bangs in the pipe; every bike sounds, before and after, on every pipe', () => {
  const played = (one) => ({ ...one, facts: callFacts(one), lufs: one.pipes[0].lufs, newLufs: one.pipes[0].newLufs });
  const sound = (one, pipe, rework, seconds) => {
    const sim = new CallSim([played(one)], 48000);
    sim.receive({ start: true, pipe, throttle: 1, rework });
    const out = new Float32Array(48000 * seconds);
    for (let at = 0; at < out.length; at += 128) sim.process(out.subarray(at, at + 128));
    assert.ok(out.every((x) => Number.isFinite(x) && Math.abs(x) < 1), `${one.id} ${pipe} breaks`);
    return out;
  };
  const off = Object.fromEntries(Object.keys(REWORKED).map((part) => [part, false]));
  const rms = (out) => Math.sqrt(out.reduce((sum, x) => sum + x * x, 0) / out.length);
  for (const one of bikes)
    for (const { id } of one.pipes)
      for (const rework of [off, REWORKED]) assert.ok(rms(sound(one, id, rework, 0.8)) > 0.005, `${one.id} ${id}`);
  const zx = bike('ZX25R_2020');
  const [without, withIt] = [false, true].map((limiter) => sound(zx, 'STRAIGHT', { ...REWORKED, limiter }, 3).subarray(96000));
  const peak = (out) => out.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  assert.ok(peak(withIt) > 1.05 * peak(without), `peaks ${peak(without)} and ${peak(withIt)}`);
});

test('a two-stroke\'s port opens faster than a valve lifts, and a four-stroke\'s valve is left alone', () => {
  const two = bike('GT380_1972').pipes[0].sound, four = bike('GS400_1976').pipes[0].sound;
  const [port, lift, valve] = [[two, true], [two, false], [four, true]].map(([sound, port]) => {
    const cycle = new CylinderCycle({ ...REWORKED, port }, sound, 48000);
    return (position) => cycle.aperture(position, sound.exhaust.valve.open);
  });
  assert.ok(port(0.05) > 3 * lift(0.05));
  assert.ok(Math.abs(port(0.5) - 1) < 1e-9 && port(0) < 1e-9 && port(1) < 1e-9);
  assert.equal(valve(0.05), lift(0.05));
});

test('the triples\' collectors sound their firing\'s own note, three to a turn, over the turn\'s', () => {
  for (const id of ['GT380_1972', 'KH250_1976']) {
    const { sound } = bike(id).pipes.find((pipe) => pipe.id === 'KING');
    const kernel = new ExhaustRenderer(sound, 48000, 2, 0.004, { ...REWORKED, uneven: false });
    const out = new Float64Array(72000);
    // 6,000 rpm: a hundred turns a second, 480 samples each.
    kernel.render(out, 0, out.length, new Float64Array(out.length).fill(6000), new Float64Array(out.length).fill(1), true);
    let own = 0, all = 0;
    for (let order = 1; order <= 60; order++) {
      let re = 0, im = 0;
      for (let n = 24000; n < 72000; n++) {
        const angle = (2 * Math.PI * order * n) / 480;
        re += out[n] * Math.cos(angle);
        im += out[n] * Math.sin(angle);
      }
      const power = re * re + im * im;
      all += power;
      if (order % 3 === 0) own += power;
    }
    assert.ok(own / all > 0.8, `${id}: ${own / all}`);
  }
});
