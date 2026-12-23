import type { Space } from './gas-law.js';
import { Stream } from './stream.js';

const CELLS = 64;

/**
 * The gas of the first tube behind a port or a valve, in the order it came out: a tube's stream carries its gas along and
 * hardly mixes it, so what the port draws back is what it let out last. Cells of mass, heat, air and fuel, the latest on
 * top; what the tube has no room for goes on from the bottom into the rest of the exhaust, and what it lacks comes back
 * from there.
 *
 * The walls draw every cell towards their own temperature by the same share, so a cell keeps its enthalpy above what its
 * mass would have at the walls', over one factor `kept` for them all.
 */
export class TubeGas extends Stream {
  private readonly m = new Float64Array(CELLS);
  private readonly above = new Float64Array(CELLS);
  private readonly air = new Float64Array(CELLS);
  private readonly fuel = new Float64Array(CELLS);
  private bottom = 0;
  private count = 0;
  private kept = 1;
  /** The cells together. */
  private allM = 0;
  private allAbove = 0;

  /** A cell's enthalpy: at the outside's pressure, the room it takes. */
  private q(i: number): number {
    return this.m[i]! * this.wall + this.kept * this.above[i]!;
  }

  private get taken(): number {
    return this.allM * this.wall + this.kept * this.allAbove;
  }

  /** The temperature of what the port would draw first. */
  topT(otherwise: number): number {
    if (this.count === 0) return otherwise;
    const i = (this.bottom + this.count - 1) % CELLS;
    return this.q(i) / this.m[i]!;
  }

  /** The port lets out `q` of enthalpy at `T`; what the tube cannot hold passes into `rest`. */
  push(q: number, T: number, air: number, fuel: number, rest: Space): void {
    let i = (this.bottom + this.count - 1 + CELLS) % CELLS;
    if (this.count === 0 || this.q(i) > (1.5 * this.volume) / CELLS) {
      if (this.count === CELLS) this.pass(rest);
      i = (this.bottom + this.count++) % CELLS;
    }
    this.add(i, q, T, air, fuel);
    while (this.count > 1 && this.taken - this.q(this.bottom) >= this.volume) this.pass(rest);
  }

  /** The port draws back `q` of enthalpy into `gas`, and from the `rest`, at `T`, what the tube no longer has. */
  draw(q: number, gas: Space, rest: Space, T: number): void {
    let left = q;
    while (left > 0 && this.count > 0) {
      const i = (this.bottom + this.count - 1) % CELLS;
      const q = this.q(i);
      const share = Math.min(1, left / q);
      gas.gain(share * q, q / this.m[i]!, this.air[i]! / this.m[i]!, this.fuel[i]! / this.m[i]!);
      left -= share * q;
      this.lose(i, share);
      if (share === 1) this.count--;
    }
    if (left <= 0) return;
    gas.gain(left, T, ...this.from(rest, left / T));
  }

  /** What the tube lacks comes in at its far end, from the `rest` at `T`. */
  fill(rest: Space, T: number): void {
    const lacks = this.volume - this.taken;
    if (lacks < (0.5 * this.volume) / CELLS) return;
    if (this.count === 0 || (this.count < CELLS && this.q(this.bottom) > (0.5 * this.volume) / CELLS)) {
      this.bottom = (this.bottom + CELLS - 1) % CELLS;
      this.count++;
    }
    this.add(this.bottom, lacks, T, ...this.from(rest, lacks / T));
  }

  /** `m` out of the `rest`: its shares of air and fuel. What the rest does not have is air from the outside. */
  private from(rest: Space, m: number): [air: number, fuel: number] {
    const there = Math.min(m, rest.M);
    const share = there > 0 ? there / m / rest.M : 0;
    const mixed: [number, number] = [share * rest.air + 1 - there / m, share * rest.fuel];
    if (there > 0) rest.shed(there);
    return mixed;
  }

  /** The cells cool by the walls as a rough pipe's flow does, and the tube is as hot as its cells together. */
  override warm(): void {
    const share = Math.min(1, (this.moved * this.wet) / this.volume);
    this.given += share * this.kept * this.allAbove;
    this.kept *= 1 - share;
    if (this.kept < 1e-9) {
      for (let i = 0; i < CELLS; i++) this.above[i]! *= this.kept;
      this.allAbove *= this.kept;
      this.kept = 1;
    }
    this.is(this.allM > 0 ? this.taken / this.allM : this.T);
  }

  override lined(T: number): void {
    const warmer = (T - this.wall) / this.kept;
    for (let i = 0; i < CELLS; i++) this.above[i]! -= warmer * this.m[i]!;
    this.allAbove -= warmer * this.allM;
    this.wall = T;
  }

  private add(i: number, q: number, T: number, air: number, fuel: number): void {
    const mass = q / T;
    this.m[i]! += mass;
    this.above[i]! += (q - mass * this.wall) / this.kept;
    this.air[i]! += mass * air;
    this.fuel[i]! += mass * fuel;
    this.allM += mass;
    this.allAbove += (q - mass * this.wall) / this.kept;
  }

  private lose(i: number, share: number): void {
    this.allM -= share * this.m[i]!;
    this.allAbove -= share * this.above[i]!;
    this.m[i]! *= 1 - share;
    this.above[i]! *= 1 - share;
    this.air[i]! *= 1 - share;
    this.fuel[i]! *= 1 - share;
  }

  /** The oldest cell goes on. */
  private pass(rest: Space): void {
    const i = this.bottom;
    rest.M += this.m[i]!;
    rest.air += this.air[i]!;
    rest.fuel += this.fuel[i]!;
    this.lose(i, 1);
    this.bottom = (i + 1) % CELLS;
    this.count--;
  }
}
