import { AIR } from './gas-law.js';
import type { Stream } from './stream.js';

/** Steel as exhausts are made of: its thickness, m, and the heat a cubic metre of it holds, J/K. */
const STEEL = { thick: 0.0012, holds: 7850 * 500 };
/** Oxidized steel, or its paint, shines nearly as a black body: 0.85 to 0.97 in the tables. */
const SHINES = 0.9 * 5.67e-8;
/** What still air carries off a hot pipe, W/(m^2 K): typical, not measured on these. */
const STILL_AIR = 10;
/** Glass wool's conductivity at some 300 degrees, W/(m K): typical; and what leaves its shell, the shining with it. */
const WOOL_CONDUCTS = 0.08;
const SHELL = 16;

/**
 * A tube's steel: it takes the heat its gas gives, holds it, and gives it to the air around by the air's rising and by
 * shining, or through its wool. So a header by the port glows while a tail stays cool, and all warm as they are revved.
 */
export class Wall {
  private readonly area: number;
  private readonly holds: number;
  /** Through a wool lining, W/K; 0 for a bare pipe. */
  private readonly lining: number;

  /** `kelvin` is how hot it starts. */
  constructor(
    readonly stream: Stream,
    { length, diameter, wool = 0 }: { length: number; diameter: number; wool?: number | undefined },
    public kelvin: number,
  ) {
    const core = diameter - 2 * wool;
    this.area = Math.PI * core * length;
    this.holds = STEEL.thick * STEEL.holds * this.area;
    const around = 2 * Math.PI * length;
    this.lining = wool && around / (Math.log(diameter / core) / WOOL_CONDUCTS + 2 / (SHELL * diameter));
  }

  get lined(): boolean {
    return this.lining > 0;
  }

  /** The engine stands for `minutes`, and nothing warms the steel. */
  stand(minutes: number): void {
    this.stream.given = 0;
    // Ten hours are a night: as cold as the air.
    if (minutes > 600) this.kelvin = AIR.kelvin;
    else for (let second = 0; second < 60 * minutes; second += 5) this.step(5);
    this.stream.rest(this.kelvin / AIR.kelvin);
  }

  /** `seconds` pass, `rush` times over for its own warmth. */
  step(seconds: number, rush = 1): void {
    const { stream, area, lining, kelvin } = this;
    const taken = stream.given * (AIR.gamma / (AIR.gamma - 1)) * AIR.pressure;
    stream.given = 0;
    const over = kelvin - AIR.kelvin;
    const lost = lining ? lining * over : area * (STILL_AIR * over + SHINES * (kelvin ** 4 - AIR.kelvin ** 4));
    this.kelvin += (rush * (taken - lost * seconds)) / this.holds;
    stream.lined(this.kelvin / AIR.kelvin);
  }
}
