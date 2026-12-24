// Every vehicle has its cluster, the dial's red zone is the engine's, and the lamps follow the key, the engine and the gear.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dialOf, lit } from '../page/clusters.ts';
import { DIALS } from '../page/dials.ts';
import { loadBikes } from './bikes.mjs';

for (const { id, engine } of await loadBikes()) {
  test(`${id}: its dial`, () => {
    const { redFrom } = DIALS[id];
    if (redFrom !== undefined) assert.equal(1000 * redFrom, engine.redlineRpm);
    const { turn, water } = dialOf(id);
    let last = turn(0);
    for (let rpm = 250; rpm <= 1000 * DIALS[id].scale.at(-1)[0]; rpm += 250) {
      assert.ok(turn(rpm) > last, `the needle climbs at ${rpm}`);
      last = turn(rpm);
    }
    if (water) assert.notEqual(water(363, true), water(300, true));
  });
}

test('the lamps, from the key to second gear', () => {
  const step = (shown) => lit({ key: true, running: false, rpm: 0, kelvin: 363, gear: 0, on: 10, ...shown });
  assert.deepEqual([...step({ key: false })], []);
  assert.ok(step({}).has('neutral') && step({}).has('pressure'));
  assert.ok(step({ running: true }).has('neutral') && !step({ running: true }).has('pressure'));
  assert.ok(!step({ running: true, gear: 2 }).has('neutral'));
});
