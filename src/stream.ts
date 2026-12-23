import { AIR } from './gas-law.js';

/** Sutherland's viscosity over the density at the outside's pressure, m^2/s; `T` over the outside's. */
export const viscosity = (T: number): number => {
  const kelvin = T * AIR.kelvin;
  return (1.716e-5 * (kelvin / 273) ** 1.5 * (273 + 111) * T) / ((kelvin + 111) * AIR.density);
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

  /** `wet` is the walls' area over the cross-section, times Stanton's number; `wall` their temperature. */
  constructor(
    readonly volume: number,
    protected readonly wet: number,
    protected readonly wall: number,
  ) {}

  gain(q: number, m: number): void {
    this.enthalpy += q;
    this.mass += m;
  }

  /** Takes in what has come, and cools by the walls as a rough pipe's flow does. */
  warm(): void {
    this.T += ((this.enthalpy - this.mass * this.T) * this.T) / this.volume;
    this.T += Math.min(1, (this.moved * this.wet) / this.volume) * (this.wall - this.T);
    this.T = Math.max(1, Math.min(6, this.T));
    this.c = AIR.sound * Math.sqrt(this.T);
    this.thick = viscosity(this.T);
    this.enthalpy = this.mass = this.moved = 0;
  }
}
