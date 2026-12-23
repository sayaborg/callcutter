// Every vehicle has its dial, and the dial's red zone is the engine's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIALS, dialOf } from '../page/dials.ts';
import { loadBikes } from './bikes.mjs';

// The dial and the published figure differ: page/dials.md.
const DIFFER = ['VT250F_1982'];

for (const { id, engine } of await loadBikes()) {
  test(`${id}: its dial`, () => {
    if (!DIFFER.includes(id)) assert.equal(1000 * DIALS[id].redFrom, engine.redlineRpm);
    const { turn } = dialOf(id);
    let last = turn(0);
    for (let rpm = 250; rpm <= 1000 * DIALS[id].scale.at(-1)[0]; rpm += 250) {
      assert.ok(turn(rpm) > last, `the needle climbs at ${rpm}`);
      last = turn(rpm);
    }
  });
}
