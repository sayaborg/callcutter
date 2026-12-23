/** A valve's cam: its lift over its greatest, `x` of the way through its opening. No value and no slope at both ends. */
export const camLift = (x: number): number => (x <= 0 || x >= 1 ? 0 : 16 * (x * (1 - x)) ** 2);
/** That lift's greatest falling curvature, at its top: what the spring must keep up with. */
const FALLS = 16;

/** A valve spring as makers pick one, and a valve's landing: none of it was found published for these engines. */
export const SPRING = Object.freeze({
  /** Its force over what the cam's top asks for at the red line: engineers' usual tenth. */
  margin: 1.1,
  /** Its force with the valve shut over that with it open. */
  seat: 0.5,
  /** The share of its speed a valve springs back with from its seat: 0.3 +- 0.1, measured on compressors' (Habing). */
  rebound: 0.3,
});

/**
 * A valve pressed on its cam by its spring. While the spring can, it follows; where the cam falls away faster, the valve
 * flies on, its own mass against its spring, until it meets the cam again, or its seat, from which it bounces. A valve
 * off its seat lets the charge go as it is pressed: that, and no set speed, is where an engine without a limiter ends.
 * Lifts are over the greatest.
 */
export class CamValve {
  lift = 0;
  private speed = 0;
  /** The spring's pull at the top of the lift over the valve's mass, 1/s^2. */
  private readonly pull: number;

  /** `redline` in radians per second of the crank, `open` the opening in its radians. */
  constructor(redline: number, open: number) {
    this.pull = SPRING.margin * FALLS * (redline / open) ** 2;
  }

  /** Moves on by `dt` to where the cam stands at `cam`. */
  follow(cam: number, dt: number): number {
    const speed = this.speed - this.pull * (SPRING.seat + (1 - SPRING.seat) * this.lift) * dt;
    const free = this.lift + speed * dt;
    if (free > cam) {
      this.speed = speed;
      this.lift = free;
    } else {
      this.speed = cam > 0 ? (cam - this.lift) / dt : -SPRING.rebound * speed;
      this.lift = cam;
    }
    return Math.min(1, this.lift);
  }
}
