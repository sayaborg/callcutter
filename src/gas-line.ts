import { ACOUSTICS, wallLossPoles, wallLossWeights } from './exhaust-acoustics.js';
import { AIR } from './gas-law.js';

const STEEPENING = (AIR.gamma + 1) / 2;

/**
 * What lies `x` of the way from `b` to `c`, on the cubic through them and the values before and after. A straight line there
 * would weaken what is high: at 24 kHz a sound of 6 kHz by up to 3 dB each time it is read, where the cubic takes 1.
 */
export function between(a: number, b: number, c: number, d: number, x: number): number {
  return b + x * (c - b) + x * (x - 1) * ((a - 2 * b + c) / 2 + ((x + 1) * (d - 3 * c + 3 * b - a)) / 6);
}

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

  /** `fine`: what lies between two samples is read on a cubic, not on a straight line. */
  constructor(
    { length, diameter }: { length: number; diameter: number },
    rate: number,
    private readonly fine = false,
  ) {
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
      if (before < 0) return this.meets(best - 1, linear, before / (before - here));
    } else if (here < 0 && best < n - 1) {
      const later = w[(best + 1) & mask]!;
      const after = sent[(best + 1) & mask]! - linear - k * later;
      if (after > 0) return this.meets(best, linear, here / (here - after));
    }
    return value;
  }

  /** The value `x` of the way from the one sent as `i` to the next. */
  private meets(i: number, linear: number, x: number): number {
    const { w, sent, mask, k, n } = this;
    const value = (j: number) => w[j & mask]!;
    const straight = value(i) + x * (value(i + 1) - value(i));
    if (!this.fine || i < 1 || i + 2 >= n || i - 1 <= n - mask) return straight;
    // The four must arrive in the order they were sent: beside a shock, some never do.
    const due = (j: number) => sent[j & mask]! - linear - k * value(j);
    if (due(i - 1) >= due(i) || due(i + 1) >= due(i + 2)) return straight;
    return between(value(i - 1), value(i), value(i + 1), value(i + 2), x);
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
