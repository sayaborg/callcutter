import { ACOUSTICS, wallLossPoles, wallLossWeights, woolShelf } from './exhaust-acoustics.js';
import { AIR } from './gas-law.js';

const STEEPENING = (AIR.gamma + 1) / 2;

/**
 * One direction of one tube: its walls' loss, then a delay in which a value w (its pressure over rho c^2) travels at
 * c (1 + steepening w), later values overtaking earlier ones into shocks that keep the wave's area: Burgers' equation.
 * The value arriving now is the one sent at the t that makes -k S(t) + (t - (now - N))^2 / 2 least (S the running sum
 * of w, k = steepening N: Lax and Oleinik). Each t is a straight line in (now - N), so the least is the lines' lower
 * envelope: sent in order and asked in order, each enters it and leaves it once.
 */
export class GasLine {
  private N: number;
  private k: number;
  private readonly mask: number;
  private readonly w: Float64Array;
  private readonly sum: Float64Array;
  /** The envelope, oldest first: a line's t, and the (now - N) from which it lies below the line before it. */
  private readonly at: Float64Array;
  private readonly from: Float64Array;
  private head = 0;
  private tail = 0;
  private last = -1;
  private n = 0;
  private readonly poles: Float64Array;
  private readonly weights: Float64Array;
  private readonly states = new Float64Array(4);
  private readonly shelf: readonly [number, number, number] | null;
  private shelfIn = 0;
  private shelfOut = 0;
  private readonly reference: number;

  constructor({ length, diameter, wool }: { length: number; diameter: number; wool?: number | undefined }, rate: number) {
    this.reference = length * rate;
    this.N = Math.max(1, Math.round(this.reference / ACOUSTICS.waveSpeed));
    this.k = STEEPENING * this.N;
    // Room for as long as a value can take to arrive in cold gas, a shock's included.
    let size = 8;
    while (size < (4 * this.reference) / AIR.sound + 8) size *= 2;
    this.mask = size - 1;
    this.w = new Float64Array(size);
    this.sum = new Float64Array(size);
    this.at = new Float64Array(size);
    this.from = new Float64Array(size);
    this.poles = wallLossPoles(rate);
    this.weights = wallLossWeights(length, diameter, rate);
    this.shelf = wool ? woolShelf(length, diameter, wool, rate) : null;
  }

  /** The gas's sound speed is now `c`: whole samples, and a little reluctance so that a line does not flutter. */
  tune(c: number): void {
    const exact = this.reference / c;
    if (Math.abs(exact - this.N) > 0.7) {
      this.N = Math.max(1, Math.round(exact));
      this.k = STEEPENING * this.N;
    }
  }

  /** The value arriving now at the far end. */
  read(): number {
    const { w, at, from, mask, k, n, tail } = this;
    const linear = n - this.N;
    let { head } = this;
    if (linear < 0 || head === tail) return 0;
    while (tail - head > 1 && (from[(head + 1) & mask]! <= linear || at[head & mask]! < n - mask)) head++;
    this.head = head;
    const best = at[head & mask]!;
    const earliest = this.last;
    this.last = best;
    // t - linear - k w(t) crosses nothing between two samples: the value arriving lies between theirs.
    const value = w[best & mask]!;
    const here = best - linear - k * value;
    if (here > 0 && best > earliest && best > 0) {
      const earlier = w[(best - 1) & mask]!;
      const before = best - 1 - linear - k * earlier;
      if (before < 0) return earlier + (before / (before - here)) * (value - earlier);
    } else if (here < 0 && best < n - 1) {
      const later = w[(best + 1) & mask]!;
      const after = best + 1 - linear - k * later;
      if (after > 0) return value + (here / (here - after)) * (later - value);
    }
    return value;
  }

  /** Sends a value in, and time on by a sample. */
  write(x: number): void {
    const { w, sum, at, from, mask, k, poles, weights, states, shelf } = this;
    let y = weights[0]! * x;
    for (let s = 0; s < 4; s++) {
      states[s] = x - poles[s]! * states[s]!;
      y += weights[s + 1]! * states[s]!;
    }
    if (shelf) {
      const out = shelf[0] * y + shelf[1] * this.shelfIn - shelf[2] * this.shelfOut;
      this.shelfIn = y;
      y = this.shelfOut = out;
    }
    const n = this.n++;
    const total = n === 0 ? 0 : sum[(n - 1) & mask]! + 0.5 * (w[(n - 1) & mask]! + y);
    w[n & mask] = y;
    sum[n & mask] = total;
    let enters = -Infinity;
    while (this.tail > this.head) {
      const b = at[(this.tail - 1) & mask]!;
      enters = (-k * (total - sum[b & mask]!)) / (n - b) + 0.5 * (n + b);
      if (this.tail - this.head > 1 && enters <= from[(this.tail - 1) & mask]!) this.tail--;
      else break;
    }
    if (this.tail - this.head > mask) this.head++;
    at[this.tail & mask] = n;
    from[this.tail & mask] = enters;
    this.tail++;
  }
}
