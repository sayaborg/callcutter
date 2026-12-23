import { readFile, readdir } from 'node:fs/promises';
import { compileEngineSound } from '../src/engine-sound.js';
import { VERSIONS } from '../src/versions.js';
import { compileVehicleEngineSound } from '../src/vehicle-engine-sound.js';

const ENGINES = new URL('../engines/', import.meta.url);
const read = async (name) => JSON.parse(await readFile(new URL(name, ENGINES), 'utf8'));

/** Every bike of `engines/bikes/`: its file, its `facts` as `GasEngine` takes them, and each pipe's compiled sound. */
export async function loadBikes() {
  const breathing = await read('breathing.json');
  const files = (await readdir(new URL('bikes/', ENGINES))).filter((name) => name.endsWith('.json')).sort();
  return Promise.all(
    files.map(async (file) => {
      const id = file.replace('.json', '');
      const bike = await read(`bikes/${file}`);
      const { engine, inertia, clutchTorque, limiter, fastIdle } = bike;
      const { note, ...breathes } = breathing[id];
      const pipes = await Promise.all(
        bike.pipes.map(async (pipe) => {
          const { cycleRevolutions, firingPhases, exhaust } = await read(`sounds/${pipe.sound}.json`);
          const compiled = { ...compileEngineSound({ cycleRevolutions, firingPhases, exhaust }), id: pipe.sound };
          return { ...pipe, sound: compileVehicleEngineSound(compiled, engine) };
        }),
      );
      const { idleRpm, redlineRpm } = engine;
      return {
        ...bike,
        id,
        pipes,
        facts: { ...breathes, inertia: inertia.value, idleRpm, redlineRpm, clutchTorque, limiter, fast: fastIdle.opening },
      };
    }),
  );
}

/** The facts with the idle screw where `pipe` needs it; `version` is one of `VERSIONS`. */
export const gasFacts = ({ facts }, pipe, version = '') => ({
  ...facts,
  trials: VERSIONS[version],
  idle: (version ? pipe.versions?.[version] : pipe)?.idle,
  walls: pipe.walls,
});
