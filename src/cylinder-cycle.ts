import { GAS } from './exhaust-acoustics.js';
import type { VehicleEngineSound } from './vehicle-engine-sound.js';

/**
 * What a call's engine does that the game's kernel leaves out, each on its own switch so that before and after can be
 * heard. With no model the kernel is the game's, to the last digit.
 */
export interface CycleModel {
  /** A cylinder's gas is the air it drew and the burned gas left in it, and only a rich enough mixture burns. */
  readonly mixture: boolean;
  /** A four-stroke's exhaust valve opens as early as real ones do, not centred on the exhaust stroke. */
  readonly timing: boolean;
  /** The cylinders do not all draw alike. */
  readonly uneven: boolean;
  /** The pipe's gas is hotter, and its waves faster, the more is burned. */
  readonly heat: boolean;
  /** The streams through the valves and out of the mouths are turbulent, and hiss. */
  readonly jet: boolean;
  /** A two-stroke's exhaust port is uncovered by its piston, at once and fast, not lifted off its seat like a valve. */
  readonly port: boolean;
  /** A second, milder exhaust cam below `rpm` (Honda's VTEC). */
  readonly lowCam?: { readonly rpm: number; readonly diameter: number; readonly open: number } | undefined;
}

/** Estimates, none measured on these engines. */
export const CYCLE = Object.freeze({
  /** Gas that was not burned, as the exhaust valve opens, K: compressed and swelled again, a little warmed. */
  unfiredKelvin: 350,
  /** The burned gas a cylinder keeps, K. */
  residualKelvin: 900,
  /** What the inlet's vacuum draws back of the exhaust while both valves are open, at a full vacuum; little at idle's. */
  backflow: 0.16,
  /** A four-stroke's mixture burns whole with this share of burned gas in it, and not at all with `dead`. */
  sound: 0.45,
  dead: 0.6,
  /** How far one charge's share strays from the next, either way. */
  stray: 0.04,
  /** A two-stroke's throughput at full throttle, over its swept volume, and the fresh share its charge lights at. */
  scavenging: 1.4,
  lights: 0.3,
  /** A two-stroke's gas as its port opens unfired, K: mostly the burned gas of cycles before. */
  heldKelvin: 500,
  /** The unburned fuel a cycle leaves in the pipe, of what was there; and the most, of a full charge. */
  kept: 0.9,
  mostFuel: 0.6,
  /** The middle of a four-stroke's exhaust opening, degrees after the power stroke's top. */
  centreDegrees: 252.5,
  /** How far the cylinders' charges differ, either way: with the throttle open, and so much more with it shut. */
  uneven: 0.03,
  unevenShut: 0.1,
  /** The pipe's gas, K: with nothing burning, and so much more at a full charge; and how fast it follows. */
  coldKelvin: 420,
  hotterKelvin: 430,
  heatSeconds: 0.08,
  /**
   * A stream's rough pressure over the square of its Mach number: a valve's, within its pipe; and a mouth's, whose jet
   * roars in the open, where little of it is heard. More than this and a stock silencer hisses over its own note.
   */
  valveRoughness: 0.1,
  mouthRoughness: 0.003,
});

/** Where each cylinder stands in the spread of charges, -1 to 1: the first four sum to nothing. */
const PLACES = [1, -0.7, -0.9, 0.6];

/** The cylinders' filling and firing, the pipe's heat and fuel, one step at a time; nothing here allocates. */
export class CylinderCycle {
  /** What `fill` found: the cylinder's pressure as its valve opens, over the outside's, and its gas's temperature. */
  opened = 0;
  kelvin: number = GAS.intakeKelvin;
  /** The middle of the exhaust opening, radians, where it is not the game's. */
  readonly centre: number | undefined;
  /** The unburned fuel lying in the pipe, of a full charge. */
  private fuel = 0;
  private heat = 0;
  /** A two-stroke's share of fresh gas, cylinder by cylinder. */
  private readonly fresh: Float64Array;
  private readonly twoStroke: boolean;
  private readonly clearanceResidual: number;
  /** Whether each cylinder rides the low cam. */
  private readonly low: Uint8Array;
  private seed = 362436069;
  private rough = 0;
  private readonly roughFollow: number;

  constructor(
    readonly model: CycleModel,
    private readonly sound: VehicleEngineSound,
    rate: number,
  ) {
    this.twoStroke = sound.cycleRevolutions === 1;
    this.centre = model.timing && !this.twoStroke ? (CYCLE.centreDegrees * Math.PI) / 180 : undefined;
    this.fresh = new Float64Array(sound.firingPhases.length);
    this.clearanceResidual = GAS.intakeKelvin / CYCLE.residualKelvin / (sound.compressionRatio - 1);
    this.low = new Uint8Array(sound.firingPhases.length).fill(model.lowCam ? 1 : 0);
    // A jet's noise falls off above about 4 kHz: its speed over its width.
    this.roughFollow = 1 - Math.exp((-2 * Math.PI * 4000) / rate);
  }

  /** Evenly from -1 to 1. */
  private random(): number {
    let { seed } = this;
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    this.seed = seed;
    return seed / 2147483648;
  }

  /** As cylinder `i`'s valve opens: the cam it rides until it opens again. The change comes 100 rpm later rising. */
  choose(i: number, rpm: number): void {
    const { lowCam } = this.model;
    if (lowCam) this.low[i] = rpm < lowCam.rpm + (this.low[i] ? 100 : -100) ? 1 : 0;
  }

  /** Cylinder `i`'s exhaust valve on the cam it rides. */
  valve(i: number): { readonly diameter: number; readonly open: number } {
    return this.low[i] ? this.model.lowCam! : this.sound.exhaust.valve;
  }

  /**
   * How far open the exhaust is at `position` (0 to 1) of an opening `open` of the cycle long, of its most: a lift curve
   * of no slope at either end, or a two-stroke's port, as much of its height as the piston has passed.
   */
  aperture(position: number, open: number): number {
    if (!this.model.port || !this.twoStroke) return 16 * position * position * (1 - position) * (1 - position);
    const half = Math.PI * open;
    const least = Math.cos(half);
    return Math.max(0, (Math.cos(half * (1 - 2 * position)) - least) / (1 - least));
  }

  /** Cylinder `i`'s charge over the cylinders' mean, `air` of a full one drawn. */
  share(i: number, air: number): number {
    return 1 + PLACES[i & 3]! * (CYCLE.uneven + CYCLE.unevenShut * (1 - Math.min(1, air)) ** 2);
  }

  /** Cylinder `i` as its valve opens on `volume`, having drawn `air` of a full charge: into `opened` and `kelvin`. */
  fill(i: number, air: number, rpm: number, volume: number, burns: boolean): void {
    const { sweptVolume } = this.sound;
    let drawn = air * (1 + 0.03 * this.random());
    if (this.model.uneven) drawn *= this.share(i, air);
    drawn = Math.max(0.005, drawn);
    let burned: number;
    if (this.twoStroke) {
      // Fresh gas mixes into what the cylinder holds; one that did not light is richer the next time round.
      const before = this.fresh[i]!;
      const passed = Math.exp(-CYCLE.scavenging * drawn);
      const fresh = 1 - (1 - before) * passed;
      const lit = burns && fresh + CYCLE.stray * this.random() > CYCLE.lights;
      this.fresh[i] = lit ? 0 : fresh;
      const full = 1 - Math.exp(-CYCLE.scavenging);
      burned = lit ? fresh / full : 0;
      this.kelvin = CYCLE.heldKelvin + (GAS.burnedKelvin - CYCLE.heldKelvin) * Math.min(1.1, burned);
      // Its port shut on the outside's pressure and opens at the same volume: unfired, it stands level with the pipe.
      const fired = ((GAS.burnedKelvin / GAS.intakeKelvin) * sweptVolume) / volume;
      this.opened = 1 + burned * Math.max(0, fired - 1);
      this.leave(before * (1 - passed), burns);
    } else {
      const kept = this.clearanceResidual + CYCLE.backflow * Math.max(0, 1 - drawn) ** 4;
      const foul = kept / (drawn + kept) + CYCLE.stray * this.random();
      const lit = burns ? Math.max(0, Math.min(1, (CYCLE.dead - foul) / (CYCLE.dead - CYCLE.sound))) : 0;
      burned = lit * drawn;
      this.kelvin = CYCLE.unfiredKelvin + ((GAS.burnedKelvin - CYCLE.unfiredKelvin) * burned) / (drawn + kept);
      this.opened = ((drawn + kept) * (this.kelvin / GAS.intakeKelvin) * sweptVolume) / volume;
      this.leave((1 - lit) * drawn, burns);
    }
    this.warm(burned, rpm);
  }

  private leave(unburned: number, burns: boolean): void {
    this.fuel = Math.min(CYCLE.mostFuel, this.fuel * CYCLE.kept + (burns ? unburned : 0));
  }

  addFuel(least: number): void {
    this.fuel = Math.max(this.fuel, least);
  }

  takeFuel(): number {
    const { fuel } = this;
    this.fuel = 0;
    return fuel;
  }

  /** A firing of `burned` of a full charge heats the pipe's gas. */
  warm(burned: number, rpm: number): void {
    const { cycleRevolutions, firingPhases } = this.sound;
    const seconds = (60 * cycleRevolutions) / Math.max(rpm, 60) / firingPhases.length;
    this.heat += (1 - Math.exp(-seconds / CYCLE.heatSeconds)) * (burned - this.heat);
  }

  /** The waves' speed in the pipe over its reference. */
  soundSpeed(): number {
    return Math.sqrt((CYCLE.coldKelvin + CYCLE.hotterKelvin * Math.min(1, this.heat)) / GAS.pipeKelvin);
  }

  /** The next sample's roughness. */
  tick(): void {
    if (this.model.jet) this.rough += this.roughFollow * (this.random() - this.rough);
  }

  /** The rough pressure of a stream of Mach number `m`, of this roughness. */
  jet(m: number, roughness: number): number {
    return roughness * m * m * this.rough;
  }
}
