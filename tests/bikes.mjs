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
          const compile = async (id) => {
            const { cycleRevolutions, firingPhases, exhaust } = JSON.parse(
              await readFile(new URL(`sounds/${id}.json`, ENGINES), 'utf8'),
            );
            const compiled = { ...compileEngineSound({ cycleRevolutions, firingPhases, exhaust }), id };
            return compileVehicleEngineSound(compiled, bike.engine);
          };
          // `train`: the same pipe for the two-strokes' later calculation, its chamber's cones written out.
          const train = pipe.train && { ...pipe.train, sound: await compile(pipe.train.sound) };
          const sound = await compile(pipe.sound);
          // `walls`: the pipe as the calculation with the tubes' walls takes it, a two-stroke's with its cones.
          const walls = pipe.walls && { ...pipe.walls, sound: train ? train.sound : sound };
          // `temperatures`: the same, each tube with its own.
          const temperatures = pipe.temperatures && { ...pipe.temperatures, sound: train ? train.sound : sound };
          // `heats`: the same, the cylinders' gas taking more heat the hotter it is.
          const heats = pipe.heats && { ...pipe.heats, sound: train ? train.sound : sound };
          return { ...pipe, sound, train, walls, temperatures, heats };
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

/** The calculation's later steps, each on top of those before; `pipe[step]` has the pipe's idle and loudness in it. */
export const STEPS = ['walls', 'temperatures', 'heats'];

/** A bike's facts as `GasEngine` takes them: its file's, how it breathes, and its idle screw with `pipe` on. */
export const gasFacts = async ({ id, engine, inertia, clutchTorque, limiter, lowCam }, pipe, train = false, step = null) => {
  // `later`: what was found of an engine since K judged the sound, for the last step alone.
  const { note, later, ...breathing } = JSON.parse(await readFile(new URL('breathing.json', ENGINES), 'utf8'))[id];
  return {
    ...breathing,
    inertia: inertia.value,
    idleRpm: engine.idleRpm,
    idle: pipe.idle,
    train,
    walls: STEPS.indexOf(step) >= 0,
    temperatures: STEPS.indexOf(step) >= 1,
    eddies: STEPS.indexOf(step) >= 1,
    heats: STEPS.indexOf(step) >= 2,
    ported: STEPS.indexOf(step) >= 2 && engine.cycle === 1,
    springsRpm: engine.redlineRpm,
    clutchTorque,
    limiter,
    lowCam,
    ...(step === 'heats' ? later : {}),
  };
};
