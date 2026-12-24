import { AIR, type Space } from './gas-law.js';

/** Petrol: the air it needs, and the heat a unit of outside air gives burning with it, over the outside's pressure. */
export const STOICHIOMETRIC = 14.6;
export const HEAT = (AIR.density * 44e6) / STOICHIOMETRIC / AIR.pressure;
/**
 * What each measure of fuel past that costs. It burns too, with oxygen taken from the rest, whose carbon and hydrogen then
 * leave as CO and H2: some 540 kJ to the mole of oxygen they lack (566 and 484), 3.9 MJ to a kg of air for the 3.0 it brings.
 */
const EXCESS = (540e3 * 0.2095) / 0.02896 / (44e6 / STOICHIOMETRIC) - 1;
/** The heat of `air` burning with `fuel`, over the outside's pressure. The CO and the hydrogen left stay counted as petrol. */
export const heatOf = (air: number, fuel: number): number => {
  const wants = fuel * STOICHIOMETRIC;
  return HEAT * Math.max(0, Math.min(air, wants) - EXCESS * Math.max(0, wants - air));
};

/**
 * Petrol's laminar flame speed, m/s: Rhodes and Keck 1985 (SAE 850047), their dilution by burned gas as a mole fraction
 * `burned`. Nothing burns where it is not above zero, which is all a misfire is.
 */
export function flameSpeed(phi: number, T: number, P: number, burned: number): number {
  const cold = 0.305 - 0.549 * (phi - 1.21) ** 2;
  const dilution = 1 - 2.06 * Math.max(0, burned) ** 0.77;
  if (cold <= 0 || dilution <= 0) return 0;
  const alpha = 2.4 - 0.271 * phi ** 3.51;
  const beta = -0.357 + 0.14 * phi ** 2.77;
  return cold * dilution * ((T * AIR.kelvin) / 298) ** alpha * P ** beta;
}

/** How rich a space's unburned gas is, and how much of the space is burned gas. */
export const richness = ({ air, fuel }: Space): number => (air > 0 ? (fuel * STOICHIOMETRIC) / air : 0);
export const burnedShare = ({ M, air, fuel }: Space): number => 1 - (air + fuel) / M;

/**
 * Turbulent velocities are normal in each direction, so the speed of the eddy a flame meets has Maxwell's spread: this
 * share of its mean.
 */
const SPREAD = Math.sqrt((3 * Math.PI) / 8 - 1);
/** A spark's first flame, m. */
const KERNEL = 0.001;

/**
 * A turbulent flame crossing a cylinder (Blizard and Keck 1974, with the small scale of Tabaczynski, Ferguson and
 * Radhakrishnan 1977). The front takes in fresh gas at the turbulence's speed and the flame's own; what it took in
 * burns through at the flame's own speed, from the thin sheets, a Taylor microscale apart, where it burns first.
 *
 * No two cycles burn alike, for a small flame lies within one eddy, faster or slower than most, and only as it grows does
 * it meet many and burn as their mean. `chance` gives numbers evenly between -1 and 1.
 */
export class Flame {
  burning = false;
  private taken = 0;
  private burnt = 0;
  private charge = 0;
  private air = 0;
  private fuel = 0;
  /** The charge's fuel over what its air would burn. */
  rich = 0;
  private dilute = 0;
  private T0 = 1;
  private P0 = 1;
  private V0 = 1;
  private swirl = 0;
  private sheet = 0;
  private eddy = 1;
  /** How far the eddies at the front are from the mean, in spreads of a single one. */
  private luck = 0;

  constructor(private readonly chance: () => number) {}

  /** `swirl` is the turbulence's speed, m/s, and `eddy` its integral length, m. */
  spark(gas: Space, swirl: number, eddy: number): void {
    const { M, T, P, V } = gas;
    this.rich = richness(gas);
    this.dilute = burnedShare(gas);
    this.burning = flameSpeed(this.rich, T, P, this.dilute) > 0;
    this.charge = M;
    this.air = gas.air;
    this.fuel = gas.fuel;
    [this.T0, this.P0, this.V0] = [T, P, V];
    this.taken = ((2 / 3) * Math.PI * KERNEL ** 3 * P) / T;
    this.burnt = 0;
    this.swirl = swirl;
    this.eddy = eddy;
    const { chance } = this;
    // Three such numbers together have a variance of one, and near enough the normal shape.
    this.luck = chance() + chance() + chance();
    // Air's viscosity over its density; in isotropic turbulence of Reynolds number Re, sheets lie L sqrt(15 / Re) apart.
    const thickness = (1.81e-5 * T ** 0.7 * T) / (AIR.density * P);
    this.sheet = eddy * Math.sqrt((15 * thickness) / (swirl * eddy));
  }

  /** What Woschni's gas speed owes to burning, m/s: the pressure over what the piston alone would have made. */
  stir(gas: Space, swept: number): number {
    if (this.burnt === 0) return 0;
    const alone = this.P0 * (this.V0 / gas.V) ** AIR.gamma;
    return Math.max(0, (0.00324 * swept * this.T0 * AIR.kelvin * (gas.P - alone)) / (this.P0 * this.V0));
  }

  /** `seconds` of burning in a cylinder of `bore`, the flame started in the middle of its roof. */
  step(gas: Space, bore: number, seconds: number): void {
    const { P, V } = gas;
    const T = this.T0 * (P / this.P0) ** ((AIR.gamma - 1) / AIR.gamma);
    const density = P / T;
    const own = flameSpeed(this.rich, T, P, this.dilute);
    if (own <= 0) {
      this.burning = false;
      return;
    }
    const eddies = this.sheet / own;
    // The front: a half sphere until it meets the piston, then a drum's side until it meets the walls.
    const within = Math.max(this.taken / density, V - (this.charge - this.taken) / density);
    const height = V / ((Math.PI / 4) * bore * bore);
    const ball = 2 * Math.PI * ((3 * within) / (2 * Math.PI)) ** (2 / 3);
    const drum = 2 * Math.sqrt(Math.PI * within * height);
    const front = Math.min(ball, drum);
    // An eddy lasts as long as it takes to turn over; a front of many spreads by the root of their number.
    const kept = Math.exp((-seconds * this.swirl) / this.eddy);
    this.luck = kept * this.luck + Math.sqrt(3 * (1 - kept * kept)) * this.chance();
    const swirl = this.swirl * Math.max(0, 1 + (SPREAD * this.luck) / Math.sqrt(1 + front / this.eddy ** 2));
    const speed = own + swirl;
    this.taken = Math.min(this.charge, this.taken + density * front * speed * seconds);
    const step = Math.min(
      this.charge - this.burnt,
      density * front * own * seconds + (this.taken - this.burnt) * (1 - Math.exp(-seconds / eddies)),
    );
    this.burnt += step;
    const share = step / this.charge;
    const air = share * Math.min(this.air, this.fuel * STOICHIOMETRIC);
    gas.burn(heatOf(share * this.air, share * this.fuel), air, share * Math.min(this.fuel, this.air / STOICHIOMETRIC));
    if (this.burnt >= 0.999 * this.charge) this.burning = false;
  }
}
