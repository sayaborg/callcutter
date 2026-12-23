import { AIR, Space } from './gas-law.js';

/**
 * A mixture whose gamma falls in a line with its temperature, fitted by Klein and Eriksson (SAE 2004-01-1464) to
 * stoichiometric petrol's equilibrium at 7.5 bar, what comes apart in the heat included. Past `to`, where their fit
 * ends, it keeps the gamma it has there.
 */
class Mixture {
  private readonly at300: number;
  private readonly slope: number;
  private readonly to: number;
  constructor(at300: number, slope: number, to: number) {
    // Temperatures over the outside's.
    this.at300 = at300 + slope * (AIR.kelvin - 300);
    this.slope = slope * AIR.kelvin;
    this.to = to / AIR.kelvin;
  }
  gamma(T: number): number {
    return this.at300 + this.slope * (Math.min(T, this.to) - 1);
  }
  /** Its energy over that of outside's temperature, in the units of P V: the integral of 1 / (gamma - 1). */
  energy(T: number): number {
    const line = Math.min(T, this.to);
    const last = this.gamma(line) - 1;
    return Math.log(last / (this.at300 - 1)) / this.slope + (T - line) / last;
  }
}
const FRESH = new Mixture(1.3488, -13e-5, 1000);
const BURNED = new Mixture(1.3726, -9.9e-5, 3000);

/** A cylinder, whose gas takes the more heat the hotter it is, the burned not as the fresh. */
export class RealSpace extends Space {
  override get gamma(): number {
    const { T } = this;
    const fresh = Math.min(1, (this.air + this.fuel) / this.M);
    return 1 + 1 / (fresh / (FRESH.gamma(T) - 1) + (1 - fresh) / (BURNED.gamma(T) - 1));
  }
  /** What comes in brings its energy and its push, and is brought to the temperature here. */
  override gain(q: number, T: number, air: number, fuel: number): void {
    const here = this.T;
    const fresh = air + fuel;
    const brings = T + fresh * (FRESH.energy(T) - FRESH.energy(here)) + (1 - fresh) * (BURNED.energy(T) - BURNED.energy(here));
    this.P += ((q / T) * (here + (this.gamma - 1) * brings)) / this.V;
    this.take(q / T, air, fuel);
  }
  /** Burning's heat is counted at the outside's temperature: here the burned gas holds another share of it. */
  override burn(heat: number, air: number, fuel: number): void {
    const { T } = this;
    super.burn(heat - (air + fuel) * (BURNED.energy(T) - FRESH.energy(T)), air, fuel);
  }
}
