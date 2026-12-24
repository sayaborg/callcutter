import { AIR, type Space } from './gas-law.js';
import { HEAT, STOICHIOMETRIC } from './flame.js';

/**
 * The narrow room about a piston's rings and top land. Its gas is as cold as its walls, so at a high pressure it holds far
 * more than its share of the charge, out of the flame's reach, and gives it back as the pressure falls: what comes back
 * to gas above `OXIDIZES` kelvin burns there, the rest leaves unburned.
 */
const OXIDIZES = 1500;
export class Crevice {
  private M: number;
  private air = 0;
  private fuel = 0;
  /** Of a volume `V`, full of the outside's air. */
  constructor(private readonly V: number) {
    this.M = V;
  }
  /** A sample beside `gas`, its walls at `T`. */
  step(gas: Space, T: number): void {
    const comes = (gas.P * this.V) / T - this.M;
    if (comes === 0) return;
    const { M, air: ofAir, fuel: ofFuel } = comes > 0 ? gas : { M: this.M, air: this.air, fuel: this.fuel };
    const air = (ofAir / M) * comes;
    const fuel = (ofFuel / M) * comes;
    if (comes > 0) {
      const { T: hot } = gas;
      gas.lose(comes * hot, hot);
    } else {
      gas.gain(-comes * T, T, air / comes, fuel / comes);
      if (gas.T * AIR.kelvin > OXIDIZES) {
        const burns = Math.min(-air, -fuel * STOICHIOMETRIC);
        gas.burn(HEAT * burns, burns, burns / STOICHIOMETRIC);
      }
    }
    this.M += comes;
    this.air += air;
    this.fuel += fuel;
  }
}
