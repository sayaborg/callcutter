import { ACOUSTICS, WOOL } from './exhaust-acoustics.js';
import { AIR } from './gas-law.js';
import { between } from './gas-line.js';

/** One direction of a tube, as its two ends know it. */
export interface Line {
  read(): number;
  write(x: number): void;
  tune(c: number): void;
}

const FINE = 2;
/**
 * A pierced pipe in a layer of glass wool: a plane wave runs along the core, and all along it the gas pushes into the
 * wool. The wool is a resistance spread through the layer, the gas between its threads a spring, held at the threads'
 * own temperature. Such a layer's impedance, w coth(w) of its resistance and spring, is to the first two terms a third
 * of its whole resistance before its whole spring: up to 2 kHz the loss is right to a tenth in the layers silencers have,
 * and above it the thickest take less than they should. The line is cut into pieces with the layer's share at each cut, so
 * waves slow, weaken and return as it makes them.
 *
 * Its clock is the way sound has gone, as a `GasLine`'s is: the pieces are always as many, each a tick long, and the ticks
 * come faster as the gas warms. What enters and leaves between two ticks lies on the line between theirs. If
 * `fine`, there are `FINE` times as many pieces, for the layer's sake, and what enters lies on a cubic.
 */
export class WoolTube {
  readonly down: Line;
  readonly up: Line;
  /** What travels down and up in each piece, and the pressure within the wool at each cut. */
  private readonly f: Float64Array;
  private readonly b: Float64Array;
  private readonly within: Float64Array;
  /** What the layer takes for each unit of pressure over its own, and how far that raises its own. */
  private takes = 0;
  private readonly fills: number;
  private readonly core: number;
  private readonly length: number;
  private readonly resistance: number;
  /** The clock, in ticks, and how fast it goes; the ticks done; and how long after its tick a value is due. */
  private now = 0;
  private pace = 1;
  private ticks = -1;
  private readonly due: number;
  /** What has come out at each end, by its tick; and what went in last. */
  private readonly downs = new Float64Array(32);
  private readonly ups = new Float64Array(32);
  /** Ticks to a sample, in gas of the reference sound speed. */
  private readonly fast: number;
  private inDown = 0;
  /** The last four samples that came in at each end, the latest last. */
  private readonly inDowns = new Float64Array(4);
  private readonly inUps = new Float64Array(4);

  constructor(
    { length, diameter, wool }: { length: number; diameter: number; wool: number },
    rate: number,
    private readonly fine = false,
  ) {
    this.length = length;
    this.core = diameter / 2 - wool;
    // The layer is a ring: more gas stands behind each piece of the core than behind a flat wall.
    const depth = wool * (1 + wool / (2 * this.core));
    this.resistance = (WOOL.resistivity * wool) / 3;
    this.fast = fine ? FINE : 1;
    // A tick is known when the sample after it has come, or for a cubic the one after that, and until it is read the clock
    // may go on by twice its usual pace: that much of the way is spent waiting.
    const whole = (this.fast * length * rate) / ACOUSTICS.waveSpeed;
    const waits = 1 + (fine ? 3 : 2) * this.fast;
    const pieces = Math.max(2, Math.floor(whole) + 1 - waits);
    this.due = Math.max(waits, whole - pieces + 1);
    this.f = new Float64Array(pieces);
    this.b = new Float64Array(pieces);
    this.within = new Float64Array(pieces);
    // Behind a cut lies its share of the layer; what a tick brings had filled a tick's way of the core.
    this.fills = (this.core / (2 * AIR.gamma * depth)) * ((pieces - 1) / whole);
    this.tune(ACOUSTICS.waveSpeed);
    const tune = (c: number) => this.tune(c);
    this.down = { read: () => this.at(this.downs), write: (x) => (this.inDown = x), tune };
    // The far end writes last: then a sample has passed.
    this.up = { read: () => this.at(this.ups), write: (x) => this.pass(this.inDown, x), tune: () => undefined };
  }

  private tune(c: number): void {
    this.pace = this.fast * Math.min(2, c / ACOUSTICS.waveSpeed);
    const cuts = this.f.length - 1;
    const G = ((2 * this.length) / (cuts * this.core)) * ((AIR.gamma * AIR.pressure) / (c * this.resistance));
    this.takes = G / (1 + (G / 2) * (1 + this.fills));
  }

  /** What is due now of what has come out. */
  private at(out: Float64Array): number {
    const tick = this.now - this.due;
    const whole = Math.floor(tick);
    if (whole < 1) return 0;
    const first = out[whole & 31]!;
    return first + (tick - whole) * (out[(whole + 1) & 31]! - first);
  }

  /** A sample passes, and with it the ticks that fall within it. */
  private pass(down: number, up: number): void {
    const { inDowns, inUps, pace, now, fine } = this;
    inDowns.copyWithin(0, 1);
    inUps.copyWithin(0, 1);
    inDowns[3] = down;
    inUps[3] = up;
    const lies = ([a, b, c, d]: Float64Array, x: number): number => (fine ? between(a!, b!, c!, d!, x) : c! + x * (d! - c!));
    while (this.ticks + 1 <= now) {
      this.ticks++;
      const share = 1 - (now - this.ticks) / pace;
      this.step(lies(inDowns, share), lies(inUps, share));
    }
    this.now = now + pace;
  }

  private step(down: number, up: number): void {
    const { f, b, within, takes, fills } = this;
    const cuts = f.length - 1;
    let arriving = f[0]!;
    f[0] = down;
    for (let j = 0; j < cuts; j++) {
      const back = b[j + 1]!;
      const taken = takes * (arriving + back - within[j]!);
      within[j]! += fills * taken;
      const next = f[j + 1]!;
      f[j + 1] = arriving - taken / 2;
      b[j] = back - taken / 2;
      arriving = next;
    }
    b[cuts] = up;
    this.downs[this.ticks & 31] = f[cuts]!;
    this.ups[this.ticks & 31] = b[0]!;
  }
}
