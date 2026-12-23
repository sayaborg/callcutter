import { AIR, type Space } from './gas-law.js';

const { pressure } = AIR;
const PETROL = 740;

/** How far the fuel stands below where it comes out, as a pressure over the outside's: of the order of ten millimetres in carburettors (Heywood). */
const LIFTED = (PETROL * 9.81 * 0.01) / pressure;
/** The fuel's way from the bowl to the needle, m, and how much wider it is than the jet: typical. */
const WELL = { length: 0.05, wider: 9 };
/** How much of a jet's hole its fuel fills: typical. */
const FILLS = 0.75;
/** The fuel that a jet of `diameter` passes at a `Jet.step` of 1, in m^3/s of outside air's weight. */
export const jetPasses = (diameter: number): number =>
  (FILLS * (Math.PI / 4) * diameter ** 2 * Math.sqrt(2 * pressure * PETROL)) / AIR.density;

/**
 * The fuel a jet lets through. It has weight: the suction on it, less the height it is lifted, speeds it up in its well, and
 * the jet takes its head. Under a pulsing draught that is more fuel than the mean draught would draw, as jets are cut for.
 */
export class Jet {
  /** The root of the head it flows with, over the outside's pressure. */
  private flows = 0;
  private readonly quick: number;
  constructor(seconds: number) {
    this.quick = (Math.sqrt(pressure / (2 * PETROL)) * WELL.wider * seconds) / WELL.length;
  }
  /**
   * A sample of the throat's `suction`, whichever way its air goes: how fast the fuel comes, over sqrt(2 pressure /
   * density).
   */
  step(suction: number): number {
    const { flows, quick } = this;
    this.flows = Math.max(0, (flows + quick * (suction - LIFTED)) / (1 + quick * flows));
    return this.flows;
  }
}

/**
 * The fuel lying on an inlet's walls. Of what is sprayed, `STAYS` settles on them, and it dries in `DRIES` seconds: Aquino's
 * two numbers (SAE 810494), measured on a warm car engine at walls of 72 to 85 degrees as 0.30 and 0.39 s. So a throttle
 * thrown open first gets a thin mixture, and one shut a rich one.
 */
const STAYS = 0.3;
const DRIES = 0.39;
export class Film {
  private fuel = 0;
  /** `sprayed` of fuel falls into the gas of `at`, and in `seconds` some of the film dries into that of `runner`. */
  step(sprayed: number, at: Space, runner: Space, seconds: number): void {
    const dries = (this.fuel * seconds) / DRIES;
    this.fuel += STAYS * sprayed - dries;
    const flies = (1 - STAYS) * sprayed;
    at.fuel += flies;
    at.M += flies;
    runner.fuel += dries;
    runner.M += dries;
  }
}

/**
 * The mixture an engine blows back out of a carburettor's mouth: it hangs before it, in the open or in the cleaner's box,
 * and is the first to be drawn in again. Its warmth is not kept.
 */
export class Fog {
  private M = 0;
  private air = 0;
  private fuel = 0;
  /** `m` comes out, `air` and `fuel` the shares of its mass. */
  out(m: number, air: number, fuel: number): void {
    this.M += m;
    this.air += m * air;
    this.fuel += m * fuel;
  }
  /** `m` goes in, clean air once the fog is gone: the shares of `air` and `fuel` in it. */
  back(m: number): { air: number; fuel: number } {
    const { M } = this;
    if (M === 0 || m === 0) return { air: 1, fuel: 0 };
    const share = Math.min(m, M) / M;
    const [air, fuel] = [share * this.air, share * this.fuel];
    this.M -= share * M;
    this.air -= air;
    this.fuel -= fuel;
    return { air: (air + m - share * M) / m, fuel: fuel / m };
  }
}
