import { AIR } from './gas-law.js';

/** The oil of a warmed engine, K: where the friction's rule was measured. */
export const WARM = 363;
/** What an engine's head, cylinders and oil hold, J/K for each m^3 it sweeps: some 20 kg of metal and 3 l of oil to 400 cc, an estimate. */
const HOLDS = 5.8e7;
/** In how many minutes a standing engine cools to 1 / e of its warmth: what `HOLDS` gives 400 cc over some 0.8 m^2 at 16 W/(m^2 K), an estimate. */
const COOLS = 30;
/** 10W-40's viscosity at 313 and 373 K, cSt (Kamil et al.); between and beyond, the straight line of ASTM D341. */
const twice = (cSt: number): number => Math.log10(Math.log10(cSt + 0.7));
const SLOPE = (twice(14.4) - twice(98.9)) / Math.log10(373 / 313);
const viscosity = (kelvin: number): number => 10 ** (10 ** (twice(98.9) + SLOPE * Math.log10(kelvin / 313))) - 0.7;

/**
 * How long an inlet's film takes to dry, s, by its walls' temperature, K: AVL's values for Aquino's film at 54 to 72 degrees
 * and over, and at 30 the one that leaves four times the film there is at 80, as measured. Colder is beyond them.
 */
const DRYING = [
  [303, 1.4],
  [327, 0.51],
  [335, 0.44],
  [345, 0.39],
] as const;
export const dries = (kelvin: number): number => {
  const above = DRYING.findIndex(([K]) => kelvin < K);
  if (above < 0) return 0.39;
  const at = Math.max(1, above);
  const [[K0, s0], [K1, s1]] = [DRYING[at - 1]!, DRYING[at]!];
  return s0 * (s1 / s0) ** ((kelvin - K0) / (K1 - K0));
};

/** How far an engine has warmed, by the heat its gas gives its walls and its friction its oil. What the air takes is left out. */
export class Warmth {
  /** 0 as the air, 1 warm: there it is held, as a thermostat or the wind holds it. */
  share: number;
  /** Of an engine that ran warm and has stood for `minutes` since: without end, as cold as the air. */
  constructor(
    private readonly swept: number,
    minutes = Infinity,
  ) {
    this.share = Math.exp(-minutes / COOLS);
  }
  /** The metal's temperature, and the oil's, K. */
  get kelvin(): number {
    return AIR.kelvin + this.share * (WARM - AIR.kelvin);
  }
  /** What the oil's film rubs over what it does warm: the root of the viscosities (measured from 40 degrees up). */
  get rubs(): number {
    return Math.sqrt(viscosity(this.kelvin) / viscosity(WARM));
  }
  /** Takes in `heat`, J. */
  take(heat: number): void {
    this.share = Math.max(0, Math.min(1, this.share + heat / (HOLDS * this.swept * (WARM - AIR.kelvin))));
  }
}
