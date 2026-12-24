import { AIR } from './gas-law.js';

const SUTHERLAND = (1.716e-5 * (273 + 111)) / (273 ** 1.5 * AIR.density);

/** Sutherland's viscosity over the density at the outside's pressure, m^2/s; `T` over the outside's. */
export const viscosity = (T: number): number => {
  const kelvin = T * AIR.kelvin;
  return (SUTHERLAND * kelvin * Math.sqrt(kelvin) * T) / (kelvin + 111);
};

/**
 * A tube's gas, stirred to one temperature. Its pressure stays about the outside's, so what comes in hot pushes out as
 * much volume.
 */
export class Stream {
  /** Over the outside's temperature. */
  T = 573 / AIR.kelvin;
  /** The speed of sound, and the viscosity over the density. */
  c = Math.sqrt(AIR.gamma * 287 * 573);
  thick = viscosity(this.T);
  /** Come in since the last `warm`: enthalpy and mass; and the volume that has moved along the walls. */
  enthalpy = 0;
  mass = 0;
  moved = 0;
  /** What the walls have taken since they last counted it: heat over gamma / (gamma - 1) and the outside's pressure, m^3. */
  given = 0;
  private readonly perVolume: number;

  /** `wet` is the walls' area over the cross-section, times Stanton's number; `wall` their temperature. */
  constructor(
    readonly volume: number,
    protected readonly wet: number,
    protected wall: number,
  ) {
    this.perVolume = 1 / volume;
  }

  gain(q: number, m: number): void {
    this.enthalpy += q;
    this.mass += m;
  }

  /** Takes in what has come, and cools by the walls as a rough pipe's flow does. */
  warm(): void {
    const mixed = this.T + (this.enthalpy - this.mass * this.T) * this.T * this.perVolume;
    const cooled = Math.min(1, this.moved * this.wet * this.perVolume) * (mixed - this.wall);
    this.given += (cooled / mixed) * this.volume;
    this.is(mixed - cooled);
  }

  /** It has stood in the open: its gas is as warm as its walls, at `T`. */
  rest(T: number): void {
    this.wall = T;
    this.is(T);
  }

  /** The walls are now at `T`. */
  lined(T: number): void {
    this.wall = T;
  }

  /** The gas is now at `T`, all that came in counted. */
  protected is(T: number): void {
    this.T = Math.max(1, Math.min(6, T));
    this.c = AIR.sound * Math.sqrt(this.T);
    this.thick = viscosity(this.T);
    this.enthalpy = this.mass = this.moved = 0;
  }
}
