import { readFile, readdir } from 'node:fs/promises';
import { compileEngineSound } from '../src/engine-sound.js';
import { compileVehicleEngineSound } from '../src/vehicle-engine-sound.js';

const ENGINES = new URL('../engines/', import.meta.url);

/** Every bike of `engines/bikes/`, each of its pipes with the sound the bike gives it. */
export async function loadBikes() {
  const files = (await readdir(new URL('bikes/', ENGINES))).filter((name) => name.endsWith('.json')).sort();
  return Promise.all(
    files.map(async (file) => {
      const bike = JSON.parse(await readFile(new URL(`bikes/${file}`, ENGINES), 'utf8'));
      const pipes = await Promise.all(
        bike.pipes.map(async (pipe) => {
          const { cycleRevolutions, firingPhases, exhaust } = JSON.parse(
            await readFile(new URL(`sounds/${pipe.sound}.json`, ENGINES), 'utf8'),
          );
          const compiled = { ...compileEngineSound({ cycleRevolutions, firingPhases, exhaust }), id: pipe.sound };
          return { ...pipe, sound: compileVehicleEngineSound(compiled, bike.engine) };
        }),
      );
      return { ...bike, id: file.replace('.json', ''), pipes };
    }),
  );
}

/** A bike's facts as `CallEngine` takes them. */
export const callFacts = ({ engine, inertia, closedLoss, clutchTorque, limiter, carburettor }) => ({
  idleRpm: engine.idleRpm,
  torqueCurve: engine.torqueCurve,
  inertia: inertia.value,
  closedLoss,
  clutchTorque,
  limiter,
  carburettor,
});
