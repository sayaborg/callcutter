/** Where one listens, m: the exhaust's mouth and the ear over the road, and the way between them along it. Chosen, not measured. */
const MOUTH = 0.35;
const EAR = 1.5;
const AWAY = 3;
/** Asphalt gives back nearly all of a sound's pressure. */
const ROAD = 0.95;
const AIR_SPEED = 343;

/** The road's one echo: the same sound from the mouth's mirror image below it, later and a little weaker by its longer way. */
export class Ground {
  private readonly past: Float64Array;
  private at = 0;
  private readonly gives: number;
  /** As loud as without the echo, were the two unlike. */
  private readonly level: number;
  constructor(rate: number) {
    const straight = Math.hypot(AWAY, EAR - MOUTH);
    const mirrored = Math.hypot(AWAY, EAR + MOUTH);
    this.past = new Float64Array(Math.round(((mirrored - straight) / AIR_SPEED) * rate));
    this.gives = (ROAD * straight) / mirrored;
    this.level = 1 / Math.hypot(1, this.gives);
  }
  process(x: number): number {
    const { past, at } = this;
    const echo = past[at]!;
    past[at] = x;
    this.at = (at + 1) % past.length;
    return this.level * (x + this.gives * echo);
  }
}
