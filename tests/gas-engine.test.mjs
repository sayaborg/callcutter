import assert from 'node:assert/strict';
import test from 'node:test';
import { flameSpeed, HEAT, heatOf } from '../src/flame.js';
import { AIR, criticalRatio, endFlow, headIntoTube, Space, through } from '../src/gas-law.js';
import { CamValve, camLift } from '../src/cam-valve.js';
import { Film, Fog, Jet } from '../src/carburettor.js';
import { GasEngine, portShare } from '../src/gas-engine.js';
import { RealSpace } from '../src/real-space.js';
import { Ground } from '../src/ground.js';
import { Inlet } from '../src/inlet.js';
import { Starting } from '../src/starting.js';
import { TubeGas } from '../src/tube-gas.js';
import { Compressor } from '../src/compressor.js';
import { Upsampler } from '../src/upsampler.js';
import { GasLine } from '../src/gas-line.js';
import { Stream } from '../src/stream.js';
import { Wall } from '../src/wall.js';
import { dries, Warmth } from '../src/warmth.js';
import { WoolTube } from '../src/wool-tube.js';
import { WOOL } from '../src/exhaust-acoustics.js';
import { gasFacts, loadBikes } from './bikes.mjs';

const bikes = await loadBikes();
const RATE = 24000;
const find = (id, pipe) => {
  const bike = bikes.find((one) => one.id === id);
  return { bike, pipe: bike.pipes.find((one) => one.id === pipe) ?? bike.pipes[0] };
};
const mount = (id, wanted, rate = RATE, changed = {}) => {
  const { bike, pipe } = find(id, wanted);
  return new GasEngine(pipe.sound, { ...gasFacts(bike, pipe), ...changed }, rate);
};
const run = (engine, seconds) => {
  for (let n = 0; n < seconds * RATE; n++) engine.step();
  return engine;
};
/** The torque it gives held at `rpm` with the throttle at `throttle`, N m. */
const torque = (engine, rpm, throttle) => {
  Object.assign(engine, { held: rpm, throttle });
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

test('from its dimensions alone, a four-stroke gives its published greatest power within 30 per cent', async () => {
  for (const id of ['CBX400F_1981', 'XJR400_1993', 'VT250F_1982', 'CB400T_1977', 'GS400_1976', 'ZX25R_2020']) {
    const { torqueCurve } = bikes.find((one) => one.id === id).engine;
    const peak = torqueCurve.reduce((a, b) => (a.rpm * a.torqueNewtonMeters > b.rpm * b.torqueNewtonMeters ? a : b));
    const ratio = torque(mount(id, 'STOCK'), peak.rpm, 1) / peak.torqueNewtonMeters;
    assert.ok(ratio > 0.7 && ratio < 1.3, `${id}: ${ratio}`);
  }
});

test('each engine starts, idles at its published speed by the gas alone, and comes back to it from blips', async () => {
  for (const { id, engine: facts, pipes } of bikes) {
    const engine = mount(id);
    engine.start();
    run(engine, 2.5);
    let sum = 0;
    for (let n = 0; n < 30; n++) sum += run(engine, 0.05).rpm / 30;
    // A two-stroke fires now and then at idle, and wanders.
    assert.ok(Math.abs(sum / facts.idleRpm - 1) < (pipes[0].sound.cycleRevolutions === 1 ? 0.2 : 0.12), `${id} idles at ${sum}`);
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

test('the two-strokes give the share of their published greatest torque that the README tells of, and idle and come back from blips', async () => {
  for (const [id, least] of [
    ['GT380_1972', 0.4],
    ['KH250_1976', 0.55],
    ['RZ250_1980', 0.5],
  ]) {
    const { torqueCurve, idleRpm } = bikes.find((one) => one.id === id).engine;
    const most = Math.max(...torqueCurve.map(({ torqueNewtonMeters }) => torqueNewtonMeters));
    let best = 0;
    for (const rpm of [5000, 5500, 6000, 6500, 7000, 7500]) best = Math.max(best, torque(mount(id, 'CHAMBER'), rpm, 1));
    assert.ok(best > least * most && best < 1.15 * most, `${id}: ${best} of ${most}`);
    const engine = mount(id, 'KING');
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

test('a wool-lined pipe passes a sound as the layer worked out ring by ring has it', () => {
  const c = 530;
  for (const [length, diameter, wool] of [
    [0.3, 0.0646, 0.008],
    [0.39, 0.0906, 0.018],
    [0.36, 0.075, 0.012],
  ]) {
    const rate = 48000;
    const a = diameter / 2 - wool;
    const density = (AIR.gamma * AIR.pressure) / (c * c);
    for (const hz of [100, 500, 1000, 2000]) {
      const w = 2 * Math.PI * hz;
      // A steady tone: its ticks fall between the samples, a little elsewhere each time.
      const tube = new WoolTube({ length, diameter, wool }, rate);
      tube.down.tune(c);
      let re = 0;
      let im = 0;
      for (let n = 0; n < rate; n++) {
        const x = tube.down.read();
        if (n >= rate / 2) {
          re += (4 / rate) * x * Math.cos((w * n) / rate);
          im -= (4 / rate) * x * Math.sin((w * n) / rate);
        }
        tube.up.read();
        tube.down.write(Math.cos((w * n) / rate));
        tube.up.write(0);
      }
      // The layer from outside in: each ring a spring at the threads' temperature, then a resistance and a mass.
      const rings = 200;
      const thick = wool / rings;
      let y = { re: 0, im: 0 };
      const over = ({ re, im }) => ({ re: re / (re * re + im * im), im: -im / (re * re + im * im) });
      for (let i = 0; i < rings; i++) {
        const r = a + wool - (i + 0.5) * thick;
        const z = over({ re: y.re, im: y.im + (w * 2 * Math.PI * r * thick) / AIR.pressure });
        y = over({
          re: z.re + (WOOL.resistivity * thick) / (2 * Math.PI * r),
          im: z.im + (w * density * thick) / (2 * Math.PI * r),
        });
      }
      // kz^2 = k^2 - 2 j k rho c Y / a, and the pipe between two silent ends as wide as its core.
      const k = w / c;
      const g = (2 * k * density * c) / (a * 2 * Math.PI * a);
      const square = { re: k * k + g * y.im, im: -g * y.re };
      const size = Math.hypot(square.re, square.im);
      const kz = { re: Math.sqrt((size + square.re) / 2), im: -Math.sqrt((size - square.re) / 2) };
      const x = { re: kz.re * length, im: kz.im * length };
      const cos = { re: Math.cos(x.re) * Math.cosh(x.im), im: -Math.sin(x.re) * Math.sinh(x.im) };
      const sin = { re: Math.sin(x.re) * Math.cosh(x.im), im: Math.cos(x.re) * Math.sinh(x.im) };
      const one = { re: kz.re / k, im: kz.im / k };
      const other = over(one);
      const half = { re: (one.re + other.re) / 2, im: (one.im + other.im) / 2 };
      // cos + j half sin.
      const whole = {
        re: cos.re - (half.re * sin.im + half.im * sin.re),
        im: cos.im + (half.re * sin.re - half.im * sin.im),
      };
      const loss = 20 * Math.log10(Math.hypot(whole.re, whole.im));
      const off = 20 * Math.log10(Math.hypot(re, im) * Math.hypot(whole.re, whole.im));
      assert.ok(Math.abs(off) < Math.max(0.5, 0.1 * loss), `${length} m, ${hz} Hz: ${off.toFixed(2)} dB off`);
    }
  }
});

test('a tube passes a tone without a jump, and as late as it is long, while its gas warms', () => {
  const rate = 24000;
  const size = { length: 0.36, diameter: 0.05 };
  for (const line of [new GasLine(size, rate), new WoolTube({ ...size, wool: 0.004 }, rate).down]) {
    const w = (2 * Math.PI * 200) / rate;
    const small = 1e-3;
    let [one, two, three] = [0, 0, 0];
    let most = 0;
    for (let n = 0; n < rate; n++) {
      line.tune(400 + (250 * n) / rate);
      const x = line.read();
      // What a smooth tone cannot do: its third difference stays near w^3.
      if (n > 500) most = Math.max(most, Math.abs(x - 3 * one + 3 * two - three) / small);
      [one, two, three] = [x, one, two];
      line.write(small * Math.cos(w * n));
    }
    assert.ok(most < 0.01, `a jump of ${most} of the tone`);
  }
});

test("with the tubes' walls the waves stay bounded where shocks meet at a junction, at every rate", async () => {
  for (const rate of [48000, 24000, 12000]) {
    const engine = mount('VT250F_1982', 'STRAIGHT', rate);
    engine.start();
    let most = 0;
    for (let n = 0; n < 3.5 * rate; n++) {
      if (n === 1.5 * rate) engine.throttle = 1;
      most = Math.max(most, Math.abs(engine.step()));
    }
    assert.ok(most > 0.001 && most < 0.05, `${rate}: ${most}`);
  }
});

test('held open on its limiter, an engine keeps turning while its pipe lights again and again', async () => {
  const bike = bikes.find(({ id }) => id === 'CIVIC_TYPE_R_1997');
  for (const pipe of bike.pipes) {
    const engine = mount(bike.id, pipe.id);
    engine.start();
    run(engine, 1);
    engine.throttle = 1;
    for (let n = 0; n < 3 * RATE && !engine.cut; n++) engine.step();
    let least = Infinity;
    for (let n = 0; n < 1.5 * RATE; n++) {
      engine.step();
      least = Math.min(least, engine.rpm);
    }
    assert.ok(least > 0.95 * bike.limiter.rpm && engine.lit > 5, `${pipe.id}: ${least}, lit ${engine.lit}`);
  }
});

test('a valve keeps to its cam up to the red line, and leaves it beyond', () => {
  const open = 5;
  const off = (over) => {
    const valve = new CamValve(1200, open);
    const dt = 1 / 48000;
    let most = 0;
    for (let n = 0; n < 2000; n++) {
      const cam = camLift((1200 * over * n * dt) / open);
      valve.follow(cam, dt);
      most = Math.max(most, valve.lift - cam);
    }
    return most;
  };
  assert.ok(off(1) < 1e-3, `at the red line ${off(1)}`);
  assert.ok(off(1.3) > 0.1, `beyond it ${off(1.3)}`);
});

test('on its springs a four-stroke keeps its torque to the red line and ends a little past it', async () => {
  for (const id of ['CBX400F_1981', 'GS400_1976']) {
    const bike = bikes.find((one) => one.id === id);
    const red = bike.engine.redlineRpm;
    const [rigid, sprung] = await Promise.all(
      [10 * red, red].map(async (redlineRpm) => {
        const engine = mount(id, undefined, RATE, { redlineRpm });
        engine.start();
        run(engine, 1);
        engine.throttle = 1;
        run(engine, 2.5);
        const ends = engine.rpm;
        engine.held = red;
        run(engine, 0.5);
        engine.work = 0;
        run(engine, 0.5);
        return { ends, work: engine.work };
      }),
    );
    assert.ok(Math.abs(sprung.work / rigid.work - 1) < 0.05, `${id}: ${sprung.work} for ${rigid.work}`);
    assert.ok(sprung.ends > 1.1 * red && sprung.ends < 1.4 * red, `${id} ends at ${sprung.ends}`);
  }
});

test('where gas of two temperatures meets, a wave returns as their impedances have it, and energy is kept', async () => {
  const engine = mount('GS400_1976');
  const junction = engine.junctions.find(({ ends }) => ends.length === 2);
  const [from, to] = junction.ends;
  // The same tube on both sides, the first with gas four times as hot: sound goes twice as fast there.
  Object.assign(from, { area: 1, wide: 1, head: 0, arriving: 1e-6, push: 2e-6 });
  Object.assign(to, { area: 1, wide: 0.5, head: 0, arriving: 0, push: 0 });
  engine.settle(junction, 0);
  // Into cold gas: impedance rho c, twice as great; the wave comes back by (2 - 1) / (2 + 1), and 1 - (1 / 3)^2 goes on.
  const back = from.arriving - from.flow;
  assert.ok(Math.abs(back / 1e-6 - 1 / 3) < 1e-5, `${back}`);
  assert.ok(Math.abs(from.flow * from.wide + to.flow * to.wide) < 1e-18);
});

test('the gas cools from the ports to the mouth, and what heat the walls do not take leaves with it', async () => {
  const engine = mount('CIVIC_TYPE_R_1997');
  Object.assign(engine, { held: 5000, throttle: 1 });
  run(engine, 2);
  const mouth = engine.pipes.find(({ to }) => to === null).stream;
  const { stream } = engine.first;
  assert.ok(stream.T > 1.15 * mouth.T && mouth.T > 573 / AIR.kelvin, `${stream.T} ${mouth.T}`);
});

test("a cylinder's real gas keeps its energy when gas comes and goes, and burns to an equilibrium's temperature", () => {
  // Gas of its own temperature and kind, pushed in and let out again, changes nothing.
  const space = new RealSpace(1e-4, 0.07);
  space.squeeze(1e-5);
  const { P, T, M } = space;
  for (let n = 0; n < 1000; n++) space.gain(1e-9 * space.T, space.T, space.air / space.M, space.fuel / space.M);
  for (let n = 0; n < 1000; n++) space.lose(1e-9 * space.T, space.T);
  assert.ok(Math.abs(space.P / P - 1) < 1e-4 && Math.abs(space.M / M - 1) < 1e-9);
  // Squeezed to a tenth, fresh mixture warms as its falling gamma has it, less than cold air would.
  assert.ok(T > 10 ** 0.25 && T < 10 ** 0.35);
  // A whole charge burned at a constant volume from there: about 2,800 K, where a constant 1.3 gives over 3,400.
  const steps = 1000;
  const { air, fuel } = space;
  for (let n = 0; n < steps; n++) space.burn((HEAT * air) / steps, air / steps, fuel / steps);
  const kelvin = space.T * AIR.kelvin;
  assert.ok(kelvin > 2500 && kelvin < 3000, `${kelvin} K`);
});

test('one throttle feeds four runners through a plenum, and the low cams give way to the high', async () => {
  const { facts } = find('CIVIC_TYPE_R_1997').bike;
  const engine = mount('CIVIC_TYPE_R_1997', 'STOCK');
  engine.start();
  run(engine, 6);
  // Shut, the throttle keeps the plenum well under the outside; open, near it.
  assert.ok(engine.plenum.P < 0.6, `${engine.plenum.P}`);
  assert.ok(Math.abs(engine.rpm / facts.idleRpm - 1) < 0.12, `${engine.rpm}`);
  assert.equal(engine.low, true);
  Object.assign(engine, { held: 7500, throttle: 1 });
  run(engine, 0.5);
  assert.ok(engine.plenum.P > 0.85 && engine.plenum.P < 1.1, `${engine.plenum.P}`);
  assert.equal(engine.low, false);
});

test('a port passes what a square hole in a thin plate was measured to pass', () => {
  // NACA TN 1947: 0.64 of its area at a ratio of 1.15, 0.78 as the jet chokes, 0.85 at 3.2.
  for (const [ratio, share] of [
    [1.15, 0.64],
    [2.09, 0.78],
    [3.2, 0.85],
    [9, 0.85],
  ])
    assert.ok(Math.abs(portShare(ratio) - share) < 0.005, `${ratio}: ${portShare(ratio)}`);
});

const pipe = { bore: 0.03, before: 0.08, behind: 0.12, friction: 0 };

test("an inlet pipe rings at a quarter wave, its mouth's end counted, and loses only what the mouth lets go", () => {
  const rate = 48000;
  // Shut at the engine's end, open at the mouth, no throttle: struck once.
  const inlet = new Inlet(null, { ...pipe, before: 0, behind: 0.2 }, null, rate);
  inlet.end.squeeze(inlet.end.V * 0.999);
  inlet.end.squeeze(inlet.end.V / 0.999);
  inlet.end.P *= 1.001;
  const heard = [];
  for (let n = 0; n < rate / 4; n++) {
    inlet.step(1);
    heard.push(inlet.end.P - 1);
  }
  const level = (hz) => {
    let re = 0;
    let im = 0;
    heard.forEach((x, n) => {
      re += x * Math.cos((2 * Math.PI * hz * n) / rate);
      im += x * Math.sin((2 * Math.PI * hz * n) / rate);
    });
    return Math.hypot(re, im);
  };
  let best = 0;
  for (let hz = 300; hz < 500; hz++) if (level(hz) > level(best)) best = hz;
  // The mouth's end adds between 0.3 and 0.5 of the bore.
  const quarter = (added) => AIR.sound / (4 * (0.2 + added * pipe.bore));
  assert.ok(best > 0.98 * quarter(0.5) && best < 1.02 * quarter(0.3), `${best} Hz`);
});

test('between two shut ends an inlet pipe keeps its mass and its energy, hot gas in it or not', () => {
  const plenum = new Space(1e-4);
  const inlet = new Inlet(plenum, { ...pipe, before: 0 }, null, 24000);
  const all = [plenum, ...inlet.cells];
  inlet.end.P = 3;
  inlet.end.M *= 0.5;
  const sum = (of) => all.reduce((total, space) => total + of(space), 0);
  const mass = sum(({ M }) => M);
  const energy = sum(({ P, V }) => P * V);
  for (let n = 0; n < 24000; n++) inlet.step(1);
  assert.ok(Math.abs(sum(({ M }) => M) / mass - 1) < 1e-9);
  assert.ok(Math.abs(sum(({ P, V }) => P * V) / energy - 1) < 1e-9);
  assert.ok(all.every(({ P }) => Math.abs(P - plenum.P) < 0.01));
});

test('a first tube gives back what it was given last, cools by its walls, and is always full', () => {
  const tube = new TubeGas(1, 1, 2);
  const rest = new Space(3);
  const cylinder = new Space(1);
  for (let n = 0; n < 300; n++) tube.push(0.01, 3, 0, 0, rest);
  for (let n = 0; n < 20; n++) tube.push(0.01, 1.5, 0.9, 0.1, rest);
  const { air } = cylinder;
  tube.draw(0.15, cylinder, rest, 2);
  assert.ok(Math.abs(cylinder.air - air - (0.15 / 1.5) * 0.9) < 1e-9);
  tube.fill(rest, 2);
  tube.warm();
  const before = tube.T;
  for (let n = 0; n < 50; n++) {
    tube.moved = 0.1;
    tube.warm();
    tube.fill(rest, 2);
  }
  assert.ok(Math.abs(tube.T - 2) < 0.05 && Math.abs(before - 2) > 0.2, `${before} to ${tube.T}`);
});

test("a tube's steel takes the heat its gas loses, and settles where it gives as much away", () => {
  const size = { length: 0.5, diameter: 0.04 };
  const volume = (Math.PI / 4) * size.diameter ** 2 * size.length;
  for (const Gas of [Stream, TubeGas]) {
    const stream = new Gas(volume, 0.15, 2);
    if (stream instanceof TubeGas) stream.fill(new Space(1), 4);
    stream.T = 4;
    stream.moved = volume;
    const before = stream instanceof TubeGas ? 4 : stream.T;
    stream.warm();
    // At one pressure a gas's heat is its mass times what it cools by.
    assert.ok(Math.abs(stream.given / ((volume / before) * (before - stream.T)) - 1) < 0.2, `${stream.given}`);
    const { T } = stream;
    stream.lined(3);
    stream.warm();
    assert.ok(Math.abs(stream.T - T) < 1e-9, 'walls that warm do not themselves warm the gas');
  }
  const wall = new Wall(new Stream(volume, 0.15, 2), size, 500);
  const watts = 400;
  for (let n = 0; n < 60000; n++) {
    wall.stream.given = (watts * 0.01) / ((AIR.gamma / (AIR.gamma - 1)) * AIR.pressure);
    wall.step(0.01);
  }
  const { kelvin } = wall;
  const lost = Math.PI * size.diameter * size.length * (10 * (kelvin - AIR.kelvin) + 0.9 * 5.67e-8 * (kelvin ** 4 - AIR.kelvin ** 4));
  assert.ok(Math.abs(lost / watts - 1) < 0.01, `${kelvin} K gives ${lost} W`);
});

test('a jet draws by the root of its suction less the lift, and more from a pulsing draught than from its mean', () => {
  const settled = (suction) => {
    const jet = new Jet(1 / RATE);
    let sum = 0;
    for (let n = 0; n < 2 * RATE; n++) {
      const flow = jet.step(suction(n / RATE));
      if (n >= RATE) sum += flow / RATE;
    }
    return sum;
  };
  const steady = settled(() => 0.05);
  const lift = 0.05 - steady ** 2;
  assert.ok(lift > 0 && lift < 0.002, `${lift}`);
  assert.equal(settled(() => lift / 2), 0);
  // Air of the same mean flow, in gulps a quarter of the time.
  const gulps = settled((t) => ((t * 50) % 1 < 0.25 ? 0.05 * 16 : 0));
  assert.ok(gulps > 1.2 * steady, `${gulps} for ${steady}`);
});

test("the inlet's film and the fog at its mouth lose no fuel, and the film is late with it", () => {
  const runner = new Space(1e-4);
  const cylinder = new Space(1e-4);
  const film = new Film();
  const share = 1 / (0.39 * RATE);
  film.step(1e-6, cylinder, runner, share);
  assert.ok(Math.abs(cylinder.fuel - 0.7e-6) < 1e-12);
  for (let n = 0; n < 0.39 * RATE; n++) film.step(0, cylinder, runner, share);
  assert.ok(Math.abs(runner.fuel / 0.3e-6 - (1 - Math.exp(-1))) < 0.01);
  for (let n = 0; n < 8 * RATE; n++) film.step(0, cylinder, runner, share);
  assert.ok(Math.abs((runner.fuel + cylinder.fuel) / 1e-6 - 1) < 1e-6);

  const fog = new Fog();
  fog.out(3, 0.8, 0.1);
  let fuel = 0;
  let air = 0;
  for (let n = 0; n < 5; n++) {
    const back = fog.back(1);
    fuel += back.fuel;
    air += back.air;
  }
  assert.ok(Math.abs(fuel - 0.3) < 1e-12 && Math.abs(air - 4.4) < 1e-12);
});

test('on its jets an engine burns thin as the throttle is thrown open, and rich once it is shut', async () => {
  const engine = mount('XJR400_1993', 'STOCK', RATE, gasFacts(find('XJR400_1993').bike, find('XJR400_1993', 'STOCK').pipe));
  engine.start();
  run(engine, 3);
  // The mixture the first cylinder's charges are lit with, one after another.
  const lit = (seconds) => {
    const found = [];
    const { flame } = engine.first;
    for (let n = 0; n < seconds * RATE; n++) {
      const was = flame.burning;
      engine.step();
      if (flame.burning && !was) found.push(flame.rich);
    }
    return found;
  };
  const mean = (all) => all.reduce((sum, one) => sum + one, 0) / all.length;
  const idling = mean(lit(1));
  engine.throttle = 1;
  const opened = Math.min(...lit(0.15));
  engine.throttle = 0;
  const shut = Math.max(...lit(0.3));
  assert.ok(opened < 0.85 * idling, `${opened} after ${idling}`);
  assert.ok(shut > 1.2 * idling, `${shut} after ${idling}`);
});

test('started cold on its fast idle a four-stroke turns faster as it warms, and engines come home to their idle', async () => {
  for (const [id, pipe] of [
    ['CBX400F_1981', 'RPM'],
    // Warm, the starting device's mixture is too rich for it: it gains nothing.
    ['KH250_1976', 'CHAMBER'],
  ]) {
    const { bike } = find(id);
    const engine = mount(id, pipe, RATE, { stood: Infinity });
    const mean = (seconds) => {
      let sum = 0;
      for (let n = 0; n < seconds * RATE; n++) {
        engine.step();
        sum += engine.rpm;
      }
      return sum / (seconds * RATE);
    };
    engine.rush = 100;
    engine.choke = 0.5;
    engine.start();
    run(engine, 1.5);
    const cold = mean(1);
    run(engine, 9);
    const warm = mean(2);
    assert.ok(engine.warmth.share > 0.5 && (id === 'KH250_1976' || warm > 1.05 * cold), `${id}: ${cold}, ${warm}`);
    engine.choke = 0;
    // Not yet quite warm, a two-stroke idles low.
    run(engine, 13);
    const idle = mean(3);
    assert.equal(engine.state, 'running');
    assert.ok(Math.abs(idle / bike.engine.idleRpm - 1) < (id === 'KH250_1976' ? 0.2 : 0.15), `${id}: ${idle}`);
  }
});

test('fuel past what the air burns whole costs heat', () => {
  // Petrol's own heat, less what CO (283 kJ/mol) and H2 (242) would still give: of C8H15 with a quarter more than its share.
  const air = 14.6;
  assert.ok(Math.abs(heatOf(air, 1) / HEAT / air - 1) < 1e-12);
  assert.ok(Math.abs(heatOf(air, 0.8) / HEAT / air - 0.8) < 1e-12);
  assert.ok(Math.abs(heatOf(air, 1.25) / HEAT / air - 0.926) < 0.002, `${heatOf(air, 1.25) / HEAT / air}`);
});

test('a starter turns the engine with the key on alone, and the key off lets it die', () => {
  for (const id of ['CBX400F_1981', 'CIVIC_TYPE_R_1997']) {
    const engine = mount(id);
    engine.key = false;
    engine.starter = true;
    assert.equal(run(engine, 0.5).state, 'stopped');
    engine.key = true;
    assert.equal(run(engine, 1.5).state, 'running', id);
    assert.equal(engine.starter, false);
    engine.key = false;
    assert.equal(run(engine, 2).state, 'stopped');
  }
});

test('a hard kick starts an engine and a weak one, met by its squeeze, may not', () => {
  // A standing engine has no fuel in it: the first kick may only draw some in.
  const kicks = (strength) => {
    const engine = mount('GS400_1976');
    for (let n = 1; n <= 4; n++) {
      engine.kick(strength);
      if (run(engine, 1.3).state === 'running') return n;
    }
    return Infinity;
  };
  assert.ok(kicks(1) <= 3);
  assert.ok(kicks(0.4) > 4);
});

test('the gears of a kick carry the foot quietly after its first blow, so that the puffs of the engine are heard', () => {
  const dt = 1 / 48000;
  const starting = new Starting(4e-4, dt);
  // The level of the gears in a stretch of a stroke that a foot carries evenly, against the blow that began it.
  const loud = (seconds) => {
    let sum = 0;
    for (let n = 0; n < seconds / dt; n++) {
      starting.step(30, true);
      sum += starting.sound() ** 2;
    }
    return sum / (seconds / dt);
  };
  starting.kick(1);
  const blow = loud(0.02);
  loud(0.06);
  // Teeth that hand their load over bit by bit do not hammer: 15 dB under the blow at the least.
  assert.ok(loud(0.1) < 0.03 * blow);
});

test('a starter is heard over a wide band, in a tone that follows the crank, and is silent once it has stopped', () => {
  const dt = 1 / 48000;
  const starting = new Starting(4e-4, dt);
  /** How loud half a second of it is, and what of that lies within a tenth of `tone`, Hz. */
  const hears = (rpm, tone, wide = 0.2) => {
    const width = wide * tone;
    const [stiff, damp] = [(2 * Math.PI * tone) ** 2, 2 * Math.PI * width];
    let [all, near, x, v] = [0, 0, 0, 0];
    for (let n = 0; n < 24000; n++) {
      starting.button = true;
      starting.step((rpm * Math.PI) / 30, true);
      const heard = starting.sound();
      v += (heard - damp * v - stiff * x) * dt;
      x += v * dt;
      all += heard ** 2;
      near += (damp * v) ** 2;
    }
    return { all, share: near / all };
  };
  // The motor's teeth meet 285.6 times a turn of the crank, and that is heard. Both speeds at both tones: so the plates' own tones cancel out.
  const at = (rpm, turning) => hears(turning, (285.6 * rpm) / 60, 0.03).share;
  const follows = (at(230, 230) * at(290, 290)) / (at(230, 290) * at(290, 230));
  assert.ok(follows > 4, `${follows}`);
  // The teeth meet 1428 times a second here, but no one tone holds it all.
  for (const tone of [900, 1428, 2800]) {
    const { share } = hears(300, tone);
    assert.ok(share > 0.002 && share < 0.8, `${tone}: ${share}`);
  }
  starting.button = false;
  for (let n = 0; n < 48000 * 2; n++) {
    starting.step(0, true);
    starting.sound();
  }
  assert.equal(starting.sound(), 0);
  // The pedal strikes, comes back, and only then can be kicked again.
  starting.kick(1);
  let turns = 0;
  for (let n = 0; n < 48000 * 1.5; n++) turns += starting.step(30, true) > 0 ? 1 : 0;
  assert.ok(turns > 0);
  starting.kick(1);
  // Its arm bends first, and then it pushes.
  starting.step(30, true);
  assert.ok(starting.step(30, true) > 0);
});

test('in neutral the clutch is not felt', () => {
  const engine = mount('CBX400F_1981');
  engine.gear = 0;
  engine.start();
  engine.clutch = 1;
  assert.equal(run(engine, 2.5).state, 'running');
  engine.gear = 1;
  assert.equal(run(engine, 1).state, 'stopped');
});

test("cold oil rubs as its viscosity's root has it, and a cold inlet dries slowly", () => {
  const warmth = new Warmth(4e-4);
  assert.ok(Math.abs(warmth.rubs - 3.9) < 0.2, `${warmth.rubs}`);
  warmth.take(1e9);
  assert.equal(warmth.share, 1);
  assert.ok(Math.abs(warmth.rubs - 1) < 1e-12);
  assert.ok(dries(303) === 1.4 && dries(293) > 1.4 && dries(363) === 0.39);
});

test('raised to the output\'s rate a tone stays what it was, with nothing beside it', () => {
  for (const divisor of [2, 4]) {
    const upsampler = new Upsampler(divisor);
    const w = 0.8 * Math.PI;
    const heard = [];
    for (let n = 0; n < 400; n++) {
      upsampler.push(Math.cos(w * n));
      heard.push(...upsampler.ready);
    }
    // Of a tone of its pitch, and of no other, x[n - 1] + x[n + 1] = 2 cos(w) x[n].
    for (let n = 200; n < heard.length - 1; n++)
      assert.ok(Math.abs(heard[n - 1] + heard[n + 1] - 2 * Math.cos(w / divisor) * heard[n]) < 1e-3);
    assert.ok(Math.max(...heard.slice(-200)) > 0.99);
  }
});

test('the compressor halves a sound\'s spread in dB, and lets nothing past the top', () => {
  const RATE = 48000;
  const heard = (compressor, loud) => {
    let sum = 0;
    let most = 0;
    for (let n = 0; n < RATE; n++) {
      const y = compressor.process(loud * Math.sin((2 * Math.PI * 200 * n) / RATE));
      if (n >= RATE / 2) sum += y * y;
      most = Math.max(most, Math.abs(y));
    }
    assert.ok(most <= 1, `${most}`);
    return 10 * Math.log10(sum / (RATE / 2));
  };
  const compressor = new Compressor(RATE, 2);
  // From quiet straight to the loudest, as a throttle thrown open.
  const [quiet, loud] = [heard(compressor, 0.01), heard(compressor, 1)];
  assert.ok(Math.abs(loud - quiet - 20) < 0.1, `${loud - quiet}`);
  compressor.ratio = 1;
  assert.equal(compressor.process(0.3), 0.3);
});

test("the road gives a click back once, a millisecond later and weaker", () => {
  const ground = new Ground(48000);
  const heard = Array.from({ length: 200 }, (_, n) => ground.process(n === 0 ? 1 : 0));
  const found = heard.flatMap((y, n) => (y === 0 ? [] : [n]));
  assert.equal(found.length, 2);
  assert.ok(found[1] > 38 && found[1] < 50, `${found}`);
  assert.ok(heard[found[1]] / heard[0] > 0.8 && heard[found[1]] / heard[0] < 0.95);
  assert.ok(Math.abs(heard.reduce((sum, y) => sum + y * y, 0) - 1) < 1e-12);
});

test('an engine that has stood half an hour starts unsteadily and settles, its bare pipes as cold as the air', () => {
  assert.ok(Math.abs(new Warmth(4e-4, 30).share - Math.exp(-1)) < 1e-12);
  const wander = (stood) => {
    const engine = mount('CBX400F_1981', 'RPM', RATE, { stood });
    if (stood) assert.ok(engine.walls.every(({ kelvin, lined }) => lined || kelvin < 300));
    engine.start();
    // The start and its own flare are over after two seconds.
    run(engine, 2);
    let least = Infinity;
    for (let n = 0; n < 2 * RATE; n++) {
      engine.step();
      least = Math.min(least, engine.rpm);
    }
    assert.equal(run(engine, 3).state, 'running');
    assert.ok(Math.abs(engine.rpm / 1200 - 1) < 0.15, `${engine.rpm}`);
    return least;
  };
  const [warm, stood] = [wander(0), wander(30)];
  assert.ok(stood < 0.94 * warm && warm > 1100, `${warm}, ${stood}`);
});
