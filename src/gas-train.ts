import type { Space } from './gas-law.js';

const CELLS = 64;

/**
 * The gas that lies in the first tube behind a port, in the order it came out: a tube's stream carries its gas along
 * and hardly mixes it, so what the port draws back is what it let out last. Cells of mass, enthalpy, air and fuel, the
 * latest on top; what the tube has no room for goes on from the bottom into the rest of the exhaust.
 */
export class GasTrain {
  private readonly m = new Float64Array(CELLS);
  private readonly q = new Float64Array(CELLS);
  private readonly air = new Float64Array(CELLS);
  private readonly fuel = new Float64Array(CELLS);
  private bottom = 0;
  private count = 0;
  private volume = 0;

  /** `room` is the tube's volume. */
  constructor(private readonly room: number) {}

  /** The temperature of what the port would draw first, or `otherwise` if nothing lies there. */
  topT(otherwise: number): number {
    if (this.count === 0) return otherwise;
    const i = (this.bottom + this.count - 1) % CELLS;
    return this.q[i]! / this.m[i]!;
  }

  /** The port lets out `q` of enthalpy at `T`; what the tube cannot hold passes into `rest`. */
  push(q: number, T: number, air: number, fuel: number, rest: Space): void {
    const { m, room } = this;
    let i = (this.bottom + this.count - 1 + CELLS) % CELLS;
    if (this.count === 0 || this.q[i]! > (1.5 * room) / CELLS) {
      if (this.count === CELLS) this.pass(rest);
      i = (this.bottom + this.count++) % CELLS;
      m[i] = this.q[i] = this.air[i] = this.fuel[i] = 0;
    }
    const mass = q / T;
    m[i]! += mass;
    this.q[i]! += q;
    this.air[i]! += mass * air;
    this.fuel[i]! += mass * fuel;
    // At the outside's pressure a gas's enthalpy is the room it takes.
    this.volume += q;
    while (this.count > 1 && this.volume - this.q[this.bottom]! >= room) this.pass(rest);
  }

  /** The port draws back `q` of enthalpy into `gas`, and from the `rest`, at `T`, what the tube no longer has. */
  draw(q: number, gas: Space, rest: Space, T: number): void {
    let left = q;
    while (left > 0 && this.count > 0) {
      const i = (this.bottom + this.count - 1) % CELLS;
      const share = Math.min(1, left / this.q[i]!);
      const taken = share * this.q[i]!;
      gas.gain(taken, this.q[i]! / this.m[i]!, this.air[i]! / this.m[i]!, this.fuel[i]! / this.m[i]!);
      left -= taken;
      this.volume -= taken;
      for (const what of [this.m, this.q, this.air, this.fuel]) what[i]! *= 1 - share;
      if (share === 1) this.count--;
    }
    if (left <= 0) return;
    gas.gain(left, T, rest.air / rest.M, rest.fuel / rest.M);
    rest.shed(left / T);
  }

  /** The oldest cell goes on. */
  private pass(rest: Space): void {
    const i = this.bottom;
    rest.M += this.m[i]!;
    rest.air += this.air[i]!;
    rest.fuel += this.fuel[i]!;
    this.volume -= this.q[i]!;
    this.bottom = (i + 1) % CELLS;
    this.count--;
  }
}
