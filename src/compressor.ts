/** The level it follows is the sound's mean square over this long, s, as in the game's chain. */
const SECONDS = 0.05;
/** A wave that stands higher over that level than this, in square, 12 dB, lifts it at once. */
const CREST = 16;

/**
 * A compressor over the whole range, for the ear and not for truth: it divides the spread of a sound's level, in dB, by
 * `ratio`, so that an idle is heard beside an open throttle. As no wave stands more than `CREST` over the level, a sound
 * within 1 comes out within 1, and nothing need be clipped.
 */
export class Compressor {
  /** 1 leaves the sound as it is. */
  ratio: number;
  private level = 0;
  private readonly follow: number;
  constructor(rate: number, ratio: number) {
    this.ratio = ratio;
    this.follow = 1 - Math.exp(-1 / (SECONDS * rate));
  }
  process(x: number): number {
    const square = x * x;
    this.level = Math.max(this.level + this.follow * (square - this.level), square / CREST);
    return this.level > 0 ? x * (CREST * this.level) ** ((1 / this.ratio - 1) / 2) : 0;
  }
}
