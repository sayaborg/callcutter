/** The output's rate over the engine's: each a halving of the one before. */
export type RateDivisor = 1 | 2 | 4;

/** How many samples on either side the one between two is reckoned from. */
const REACH = 16;
/** The Kaiser window's shape: what the doubling adds beside the sound lies 80 dB under it. */
const SHAPE = 8;
const bessel = (x: number): number => {
  let sum = 1;
  for (let n = 1, term = 1; n < 30; n++) sum += term *= (x / (2 * n)) ** 2;
  return sum;
};
/** The band's own interpolation, sin(x) / x, windowed: the weights of the samples half a step away, one and a half, ... */
const WEIGHTS = Float64Array.from({ length: REACH }, (_, k) => {
  const x = k + 0.5;
  return (Math.sin(Math.PI * x) / (Math.PI * x)) * (bessel(SHAPE * Math.sqrt(1 - (x / REACH) ** 2)) / bessel(SHAPE));
});
{
  // A steady pressure stays what it is.
  const sum = 2 * WEIGHTS.reduce((all, one) => all + one, 0);
  for (let k = 0; k < REACH; k++) WEIGHTS[k]! /= sum;
}

/** Doubles a stream's rate: for each sample in, one of those before, and the one half a step before it. */
class Doubler {
  /** The last samples, each twice, so that they always lie in one row. */
  private readonly past = new Float64Array(4 * REACH);
  private at = 0;
  between = 0;
  on = 0;
  push(x: number): void {
    const { past } = this;
    past[this.at] = past[this.at + 2 * REACH] = x;
    this.at = (this.at + 1) % (2 * REACH);
    const middle = this.at + REACH;
    let sum = 0;
    for (let k = 0; k < REACH; k++) sum += WEIGHTS[k]! * (past[middle - 1 - k]! + past[middle + k]!);
    this.between = sum;
    this.on = past[middle]!;
  }
}

/** Brings the engine's sound to the output's rate, and adds nothing that was not in it: `ready` after each push. */
export class Upsampler {
  readonly ready: Float64Array;
  private readonly doublers: readonly Doubler[];
  constructor(private readonly divisor: RateDivisor) {
    this.doublers = Array.from({ length: Math.log2(divisor) }, () => new Doubler());
    this.ready = new Float64Array(divisor);
  }
  push(sample: number): void {
    this.raise(0, sample, 0);
  }
  /** Sends one sample through the doublers from `stage` on, laying what comes out at ready[at ..]. */
  private raise(stage: number, sample: number, at: number): void {
    const doubler = this.doublers[stage];
    if (!doubler) {
      this.ready[at] = sample;
      return;
    }
    doubler.push(sample);
    const { between, on } = doubler;
    this.raise(stage + 1, between, at);
    this.raise(stage + 1, on, at + (this.divisor >> (stage + 1)));
  }
}
