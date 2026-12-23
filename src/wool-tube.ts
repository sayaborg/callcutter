import { WOOL } from './exhaust-acoustics.js';
import { AIR } from './gas-law.js';

/** One direction of a tube, as its two ends know it. */
export interface Line {
  read(): number;
  write(x: number): void;
  tune(c: number): void;
}

/**
 * A pierced pipe in a layer of glass wool: a plane wave runs along the core, and all along it the gas pushes into the
 * wool. The wool is a resistance spread through the layer, the gas between its threads a spring, held at the threads'
 * own temperature. Such a layer's impedance, w coth(w) of its resistance and spring, is to the first two terms a third
 * of its whole resistance before its whole spring: up to 2 kHz the loss is right to a tenth in the layers silencers have,
 * and above it the thickest take less than they should. The line is cut into pieces a sample long, with the layer's
 * share at each cut, so waves slow, weaken and return as it makes them.
 */
export class WoolTube {
  readonly down: Line;
  readonly up: Line;
  private N = 0;
  /** What travels down and up in each piece, and the pressure within the wool at each cut. */
  private readonly f: Float64Array;
  private readonly b: Float64Array;
  private readonly within: Float64Array;
  /** What the layer takes for each unit of pressure over its own, and how far that raises its own. */
  private takes = 0;
  private fills = 0;
  private readonly core: number;
  private readonly depth: number;
  private readonly resistance: number;
  private readonly length: number;
  private in = 0;

  constructor(
    { length, diameter, wool }: { length: number; diameter: number; wool: number },
    private readonly rate: number,
  ) {
    this.length = length;
    this.core = diameter / 2 - wool;
    // The layer is a ring: more gas stands behind each piece of the core than behind a flat wall.
    this.depth = wool * (1 + wool / (2 * this.core));
    this.resistance = (WOOL.resistivity * wool) / 3;
    const size = Math.ceil((2 * length * rate) / AIR.sound) + 2;
    this.f = new Float64Array(size);
    this.b = new Float64Array(size);
    this.within = new Float64Array(size);
    this.tune(AIR.sound * 1.5);
    const tune = (c: number) => this.tune(c);
    this.down = { read: () => this.f[this.N - 1]!, write: (x) => (this.in = x), tune };
    // The far end writes last: then a sample has passed.
    this.up = { read: () => this.b[0]!, write: (x) => this.step(this.in, x), tune: () => undefined };
  }

  private tune(c: number): void {
    const exact = (this.length * this.rate) / c;
    if (Math.abs(exact - this.N) > 0.7) {
      const N = Math.max(2, Math.round(exact));
      // A piece more or less at the far end carries on what its neighbour holds.
      for (let i = Math.max(1, this.N); i < N; i++) {
        this.f[i] = this.f[i - 1]!;
        this.b[i] = this.b[i - 1]!;
        this.within[i] = this.within[i - 1]!;
      }
      this.N = N;
    }
    const cuts = this.N - 1;
    const G = ((2 * this.length) / (cuts * this.core)) * ((AIR.gamma * AIR.pressure) / (c * this.resistance));
    this.fills = (((c * cuts) / (this.rate * this.length)) * this.core) / (2 * AIR.gamma * this.depth);
    this.takes = G / (1 + (G / 2) * (1 + this.fills));
  }

  private step(down: number, up: number): void {
    const { f, b, within, takes, fills } = this;
    const cuts = this.N - 1;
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
  }
}
