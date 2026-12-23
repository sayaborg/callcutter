/**
 * The gas and the one law of every throat it passes: throttle, valve, port. Pressures are over the outside's, amounts
 * are the volumes they would fill outside, and temperatures are over the outside's, so that P V = M T.
 */
export const AIR = Object.freeze({
  /** One gas throughout. 1.3 is the value with which the constant-gamma cycle comes nearest the fuel-air cycle. */
  gamma: 1.3,
  pressure: 101325,
  kelvin: 293.15,
  /** Outside: kg/m^3, m/s. */
  density: 101325 / (287 * 293.15),
  sound: Math.sqrt(1.3 * 287 * 293.15),
});
const { gamma } = AIR;

/** A choked throat's flow over (area x upstream sound speed): (2 / (gamma + 1))^((gamma + 1) / (2 (gamma - 1))). */
export const CHOKED = (2 / (gamma + 1)) ** ((gamma + 1) / (2 * (gamma - 1)));

/**
 * A throat of `share` of the tube it opens into, as ISO 6358 describes any restriction: by the pressure ratio at which
 * it chokes. Near rest the law must meet Bernoulli's with the head `K` (over the throat's own dynamic pressure) that
 * the stream loses for good, and that sets the ratio: 1 - b = gamma CHOKED^2 K.
 */
export const criticalRatio = (K: number): number => Math.max(0, 1 - gamma * CHOKED * CHOKED * K);

/** The heads of a throat of `share` of a tube: the stream spreading into the tube, and dying in the space beyond it. */
export const headIntoTube = (share: number): number => share * share + (1 - share) ** 2;
export const headOutOfTube = (share: number): number => 1 - share * share;

/**
 * What passes a throat within one sample from a space at `P1` to one at `P2` (less), as volume at the outside's
 * pressure and the upstream's temperature; that is its enthalpy. `C` is what a choked throat passes for each unit of
 * P1, `b` its critical ratio; for each unit that passes, P1 falls by `give1` and P2 rises by `give2`. The answer holds
 * at the pressures the flow itself leaves behind, so no flow can overshoot its balance.
 *
 *   q = C P1                                          where P2 <= b P1
 *   (1 - b)^2 q^2 = C^2 (P1 - P2) (P2 + (1 - 2 b) P1) above it (ISO 6358's quarter ellipse, factored)
 */
export function through(C: number, b: number, P1: number, P2: number, give1: number, give2: number): number {
  if (C <= 0 || P1 <= P2) return 0;
  const choked = (C * P1) / (1 + C * give1);
  if (P2 + give2 * choked <= b * (P1 - give1 * choked)) return choked;
  const CC = C * C;
  const D = P1 - P2;
  const s = give1 + give2;
  const E = P2 + (1 - 2 * b) * P1;
  const e = give2 - (1 - 2 * b) * give1;
  const A = (1 - b) ** 2 + CC * s * e;
  const B = CC * (s * E - D * e);
  const N = CC * D * E;
  return (2 * N) / (B + Math.sqrt(Math.max(0, B * B + 4 * A * N)));
}

/**
 * The flow m (a Mach number) of a tube's end that loses `K` m^2 / 2 against what drives it, `d`, while each unit of flow
 * costs `g`: g m + K m^2 / 2 = d.
 */
export function endFlow(d: number, g: number, K: number): number {
  const size = Math.abs(d);
  const m = (2 * size) / (g + Math.sqrt(Math.max(0, g * g + 2 * K * size)));
  return d < 0 ? -m : m;
}

/** A space full of gas: how much, how much of that is unburned air and how much fuel; the rest is burned gas. */
export class Space {
  P = 1;
  M: number;
  air: number;
  fuel = 0;
  /** Of outside air, with `fuel` over its mass. */
  constructor(
    public V: number,
    fuel = 0,
  ) {
    this.M = V;
    this.air = V / (1 + fuel);
    this.fuel = V - this.air;
  }
  /** The ratio of its specific heats. */
  get gamma(): number {
    return gamma;
  }
  get T(): number {
    return (this.P * this.V) / this.M;
  }
  /** Its walls move: no heat passes. */
  squeeze(V: number): void {
    this.P *= (this.V / V) ** this.gamma;
    this.V = V;
  }
  /** `q` (enthalpy, as `through` gives it) leaves at the space's own temperature `T`. */
  lose(q: number, T: number): void {
    this.P -= (this.gamma * q) / this.V;
    this.shed(q / T);
  }
  /** `m` of its gas goes, as mixed as it is. */
  shed(m: number): void {
    const kept = Math.max(0, 1 - m / this.M);
    this.M *= kept;
    this.air *= kept;
    this.fuel *= kept;
  }
  /** `q` arrives from gas at `T`, `air` and `fuel` the shares of its mass. */
  gain(q: number, T: number, air: number, fuel: number): void {
    this.P += (this.gamma * q) / this.V;
    this.take(q / T, air, fuel);
  }
  protected take(m: number, air: number, fuel: number): void {
    this.M += m;
    this.air += m * air;
    this.fuel += m * fuel;
  }
  /** Heat comes in, in the units of P V. */
  warm(heat: number): void {
    this.P += ((this.gamma - 1) * heat) / this.V;
  }
  /** So much of its `air` and `fuel` turns to burned gas, and gives `heat`. */
  burn(heat: number, air: number, fuel: number): void {
    this.warm(heat);
    this.air = Math.max(0, this.air - air);
    this.fuel = Math.max(0, this.fuel - fuel);
  }
}
