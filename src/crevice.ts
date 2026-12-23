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
  private readonly room: number;
  /** Of a volume `V`, at the walls' temperature `T`. */
  constructor(V: number, private readonly T: number) {
    this.room = V / T;
    this.M = this.room;
  }
  step(gas: Space): void {
    const comes = gas.P * this.room - this.M;
    if (comes === 0) return;
    const { M, air: ofAir, fuel: ofFuel } = comes > 0 ? gas : { M: this.M, air: this.air, fuel: this.fuel };
    const air = (ofAir / M) * comes;
    const fuel = (ofFuel / M) * comes;
    if (comes > 0) {
      const { T } = gas;
      gas.lose(comes * T, T);
    } else {
      gas.gain(-comes * this.T, this.T, air / comes, fuel / comes);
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
