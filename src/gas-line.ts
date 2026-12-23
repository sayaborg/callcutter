import { ACOUSTICS, wallLossPoles, wallLossWeights } from './exhaust-acoustics.js';
import { AIR } from './gas-law.js';

const STEEPENING = (AIR.gamma + 1) / 2;

/**
 * One direction of one tube: its walls' loss, then a delay in which a value w (its pressure over rho c^2) travels at
 * c (1 + steepening w), later values overtaking earlier ones into shocks that keep the wave's area: Burgers' equation.
 *
 * Its clock is the way sound has gone, so that a gas that warms or cools hurries or holds what is already under way, and
 * nothing jumps: `now` grows by each sample's sound speed over the reference one, and the tube is always N long. The value
 * arriving now is the one sent at the t that makes -k S(t) + (t - (now - N))^2 / 2 least (S the integral of w, k =
 * steepening N: Lax and Oleinik). Each t is a straight line in (now - N), so the least is the lines' lower envelope: sent
 * in order and asked in order, each enters it and leaves it once.
 */
export class GasLine {
  private readonly N: number;
  private readonly k: number;
  private readonly mask: number;
  private readonly w: Float64Array;
  private readonly sum: Float64Array;
  /** The clock as each value was sent. */
  private readonly sent: Float64Array;
  /** The envelope, oldest first: a line's sample, and the (now - N) from which it lies below the line before it. */
  private readonly at: Float64Array;
  private readonly from: Float64Array;
  private head = 0;
  private tail = 0;
  private last = -1;
  private n = 0;
  private now = 0;
  private pace = 1;
  private readonly poles: Float64Array;
  private readonly weights: Float64Array;
  private readonly states = new Float64Array(4);

  constructor({ length, diameter }: { length: number; diameter: number }, rate: number) {
    this.N = Math.max(1, (length * rate) / ACOUSTICS.waveSpeed);
    this.k = STEEPENING * this.N;
    // Room for as long as a value can take to arrive in cold gas, a shock's included.
    let size = 8;
    while (size < (4 * length * rate) / AIR.sound + 8) size *= 2;
    this.mask = size - 1;
    this.w = new Float64Array(size);
    this.sum = new Float64Array(size);
    this.sent = new Float64Array(size);
    this.at = new Float64Array(size);
    this.from = new Float64Array(size);
    this.poles = wallLossPoles(rate);
    this.weights = wallLossWeights(length, diameter, rate);
  }

  /** The gas's sound speed is now `c`. A tube is at least a sample long. */
  tune(c: number): void {
    this.pace = Math.min(this.N, c / ACOUSTICS.waveSpeed);
  }

  /** The value arriving now at the far end. */
  read(): number {
    const { w, sent, at, from, mask, k, n, tail } = this;
    const linear = this.now - this.N;
    let { head } = this;
    if (linear < 0 || head === tail) return 0;
    while (tail - head > 1 && (from[(head + 1) & mask]! <= linear || at[head & mask]! < n - mask)) head++;
    this.head = head;
    const best = at[head & mask]!;
    const earliest = this.last;
    this.last = best;
    // t - linear - k w(t) crosses nothing between two samples: the value arriving lies between theirs.
    const value = w[best & mask]!;
    const here = sent[best & mask]! - linear - k * value;
    if (here > 0 && best > earliest && best > 0) {
      const earlier = w[(best - 1) & mask]!;
      const before = sent[(best - 1) & mask]! - linear - k * earlier;
      if (before < 0) return earlier + (before / (before - here)) * (value - earlier);
    } else if (here < 0 && best < n - 1) {
      const later = w[(best + 1) & mask]!;
      const after = sent[(best + 1) & mask]! - linear - k * later;
      if (after > 0) return value + (here / (here - after)) * (later - value);
    }
    return value;
  }

  /** Sends a value in, and time on by a sample. */
  write(x: number): void {
    const { w, sum, sent, at, from, mask, k, now, poles, weights, states } = this;
    let y = weights[0]! * x;
    for (let s = 0; s < 4; s++) {
      states[s] = x - poles[s]! * states[s]!;
      y += weights[s + 1]! * states[s]!;
    }
    const n = this.n++;
    const before = (n - 1) & mask;
    const total = n === 0 ? 0 : sum[before]! + 0.5 * (w[before]! + y) * (now - sent[before]!);
    w[n & mask] = y;
    sum[n & mask] = total;
    sent[n & mask] = now;
    this.now = now + this.pace;
    let enters = -Infinity;
    while (this.tail > this.head) {
      const b = at[(this.tail - 1) & mask]! & mask;
      enters = (-k * (total - sum[b]!)) / (now - sent[b]!) + 0.5 * (now + sent[b]!);
      if (this.tail - this.head > 1 && enters <= from[(this.tail - 1) & mask]!) this.tail--;
      else break;
    }
    if (this.tail - this.head > mask) this.head++;
    at[this.tail & mask] = n;
    from[this.tail & mask] = enters;
    this.tail++;
  }
}
