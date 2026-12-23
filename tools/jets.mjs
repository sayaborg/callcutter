// Jets each carburettor: with the engine's own published jet where one is known, else with the one found here, with which
// the engine, held at three quarters of its red line with the throttle open and its stock pipe on, burns the mixture
// carburettors are jetted for. Writes it, m, into engines/breathing.json and prints both, in hundredths of a millimetre.
//  node --import tsx tools/jets.mjs [bike ...]
import { readFile, writeFile } from 'node:fs/promises';
import { GasEngine, TYPICAL } from '../src/gas-engine.js';
import { VERSIONS } from '../src/versions.js';
import { gasFacts, loadBikes } from '../tests/bikes.mjs';

const RATE = 24000;
/** From the makers' or dealers' lists; the RZ250's, 190, is of the kind numbered by flow. */
const PUBLISHED = { CBX400F_1981: 88, XJR400_1993: 90, JADE_1991: 95, BALIUS_1991: 98, GT380_1972: 80, KH250_1976: 75 };
const file = new URL('../engines/breathing.json', import.meta.url);
const asked = process.argv.slice(2);
const written = JSON.parse(await readFile(file, 'utf8'));
/** The fuel over the air's need that burns in the first cylinder with this `jet`. */
const richness = (bike, pipe, jet) => {
  const facts = gasFacts(bike, pipe);
  const engine = new GasEngine(pipe.sound, { ...facts, trials: VERSIONS.carb, throttle: { ...facts.throttle, jet } }, RATE);
  Object.assign(engine, { state: 'running', held: 0.75 * bike.engine.redlineRpm, throttle: 1 });
  // The film takes a second or two to settle.
  for (let n = 0; n < 2 * RATE; n++) engine.step();
  // The mixture is taken as each spark finds it.
  const found = [];
  const { flame } = engine.first;
  for (let n = 0; n < RATE; n++) {
    const before = flame.burning;
    engine.step();
    if (flame.burning && !before) found.push(flame.rich);
  }
  return found.length ? found.reduce((sum, one) => sum + one, 0) / found.length : 0;
};
for (const bike of await loadBikes()) {
  if ((asked.length && !asked.includes(bike.id)) || bike.facts.throttle.kind === 'injected') continue;
  const pipe = bike.pipes.find(({ id }) => id === 'STOCK');
  let low = 0.0004;
  let high = 0.003;
  for (let round = 0; round < 10; round++) {
    const middle = Math.sqrt(low * high);
    const rich = richness(bike, pipe, middle);
    if (rich > TYPICAL.mixture || (rich === 0 && middle > 0.0014)) high = middle;
    else low = middle;
  }
  written[bike.id].throttle.jet = PUBLISHED[bike.id] ? PUBLISHED[bike.id] / 1e5 : +high.toPrecision(3);
  console.log(bike.id, 'found', (high * 1e5).toFixed(0), 'published', PUBLISHED[bike.id] ?? 'unknown');
}
await writeFile(file, `${JSON.stringify(written, null, 2)}\n`);
