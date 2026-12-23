import assert from 'node:assert/strict';
import test from 'node:test';
import { GasEngine } from '../src/gas-engine.js';
import { VERSIONS } from '../src/versions.js';
import { gasFacts, loadBikes } from './bikes.mjs';

const RATE = 24000;
for (const bike of await loadBikes()) {
  test(`${bike.id}'s estimated inertia lies in its range`, () => {
    const { low, value, high } = bike.inertia;
    assert.ok(low < value && value < high);
  });
  for (const version of ['', ...Object.keys(VERSIONS)])
    for (const pipe of bike.pipes)
      test(`${bike.id} with ${pipe.id}${version && `, ${version},`} has been measured, idles, takes a call's blips and comes back`, () => {
        assert.equal((version ? pipe.versions[version] : pipe).lufs.length, 4);
        const engine = new GasEngine(pipe.sound, gasFacts(bike, pipe, version), RATE);
        let loudest = 0;
        const run = (seconds, throttle) => {
          engine.throttle = throttle;
          for (let n = 0; n < seconds * RATE; n++) loudest = Math.max(loudest, Math.abs(engine.step()));
          assert.equal(engine.state, 'running', `stalls at ${throttle}`);
        };
        engine.start();
        run(3, 0);
        for (let blip = 0; blip < 4; blip++) {
          run(0.12, 0.7);
          run(0.25, 0);
        }
        run(1.5, 1);
        assert.ok(engine.rpm > 0.5 * bike.engine.redlineRpm, `reaches ${engine.rpm}`);
        run(5, 0);
        assert.ok(loudest > 1e-5 && loudest < 1, `${loudest}`);
      });
}
