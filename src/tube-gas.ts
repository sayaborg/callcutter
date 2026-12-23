import { AIR, type Space } from './gas-law.js';
import { Stream, viscosity } from './stream.js';

const CELLS = 64;

/**
 * The gas of the first tube behind a port or a valve, in the order it came out: a tube's stream carries its gas along and
 * hardly mixes it, so what the port draws back is what it let out last. Cells of mass, enthalpy, air and fuel, the latest
 * on top; what the tube has no room for goes on from the bottom into the rest of the exhaust, and what it lacks comes
 * back from there.
 */
export class TubeGas extends Stream {
  private readonly m = new Float64Array(CELLS);
  private readonly q = new Float64Array(CELLS);
  private readonly air = new Float64Array(CELLS);
  private readonly fuel = new Float64Array(CELLS);
  private bottom = 0;
  private count = 0;
  /** At the outside's pressure a gas's enthalpy is the room it takes. */
  private taken = 0;

  /** The temperature of what the port would draw first. */
  topT(otherwise: number): number {
    if (this.count === 0) return otherwise;
    const i = (this.bottom + this.count - 1) % CELLS;
    return this.q[i]! / this.m[i]!;
  }

  /** The port lets out `q` of enthalpy at `T`; what the tube cannot hold passes into `rest`. */
  push(q: number, T: number, air: number, fuel: number, rest: Space): void {
    let i = (this.bottom + this.count - 1 + CELLS) % CELLS;
    if (this.count === 0 || this.q[i]! > (1.5 * this.volume) / CELLS) {
      if (this.count === CELLS) this.pass(rest);
      i = (this.bottom + this.count++) % CELLS;
      this.m[i] = this.q[i] = this.air[i] = this.fuel[i] = 0;
    }
    this.add(i, q, T, air, fuel);
    while (this.count > 1 && this.taken - this.q[this.bottom]! >= this.volume) this.pass(rest);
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
      this.taken -= taken;
      for (const what of [this.m, this.q, this.air, this.fuel]) what[i]! *= 1 - share;
      if (share === 1) this.count--;
    }
    if (left <= 0) return;
    gas.gain(left, T, rest.air / rest.M, rest.fuel / rest.M);
    rest.shed(left / T);
  }

  /** What the tube lacks comes in at its far end, from the `rest` at `T`. */
  fill(rest: Space, T: number): void {
    const lacks = this.volume - this.taken;
    if (lacks < (0.5 * this.volume) / CELLS) return;
    if (this.count === 0 || (this.count < CELLS && this.q[this.bottom]! > (0.5 * this.volume) / CELLS)) {
      this.bottom = (this.bottom + CELLS - 1) % CELLS;
      this.count++;
      this.m[this.bottom] = this.q[this.bottom] = this.air[this.bottom] = this.fuel[this.bottom] = 0;
    }
    this.add(this.bottom, lacks, T, rest.air / rest.M, rest.fuel / rest.M);
    rest.shed(lacks / T);
  }

  /** Each cell cools by the walls as a rough pipe's flow does, and the tube is as hot as its cells together. */
  override warm(): void {
    const share = Math.min(1, (this.moved * this.wet) / this.volume);
    let mass = 0;
    this.taken = 0;
    for (let n = 0; n < this.count; n++) {
      const i = (this.bottom + n) % CELLS;
      this.q[i]! += share * (this.m[i]! * this.wall - this.q[i]!);
      mass += this.m[i]!;
      this.taken += this.q[i]!;
    }
    if (mass > 0) this.T = Math.max(1, Math.min(6, this.taken / mass));
    this.c = AIR.sound * Math.sqrt(this.T);
    this.thick = viscosity(this.T);
    this.enthalpy = this.mass = this.moved = 0;
  }

  private add(i: number, q: number, T: number, air: number, fuel: number): void {
    const mass = q / T;
    this.m[i]! += mass;
    this.q[i]! += q;
    this.air[i]! += mass * air;
    this.fuel[i]! += mass * fuel;
    this.taken += q;
  }

  /** The oldest cell goes on. */
  private pass(rest: Space): void {
    const i = this.bottom;
    rest.M += this.m[i]!;
    rest.air += this.air[i]!;
    rest.fuel += this.fuel[i]!;
    this.taken -= this.q[i]!;
    this.bottom = (i + 1) % CELLS;
    this.count--;
  }
}
