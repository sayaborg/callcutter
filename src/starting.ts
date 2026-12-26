import { AIR } from './gas-law.js';

const TURN = 2 * Math.PI;
/** The rider lets the starter's button go once the engine turns itself this much faster than its motor can. */
const AWAY = 1.5;

/** Pairs of gears that meet, by their teeth, from the motor or the pedal's shaft on to the crank; `null` where it was not found. */
export type Gears = readonly (readonly [number | null, number])[];

/** Two gears' teeth meeting: how many pairs meet in a turn of the crank, the teeth's module, m, and how many the smaller gear has. */
interface Mesh {
  readonly teeth: number;
  readonly module: number;
  readonly pinion: number;
}

/** A small motor's pinion has nine teeth (sold so for Honda's 400s). */
const PINION = 9;
/** The meshes of `gears`, each with its module, m. The last wheel turns with the crank. */
const meshes = (gears: Gears, modules: readonly number[]): readonly Mesh[] => {
  let turns = 1;
  return gears
    .map(([drives, driven], i) => ({ drives: drives ?? PINION, driven, module: modules[Math.min(i, modules.length - 1)]! }))
    .reverse()
    .map(({ drives, driven, module }) => {
      const teeth = driven * turns;
      turns = teeth / drives;
      return { teeth, module, pinion: Math.min(drives, driven) };
    });
};

/**
 * What turns a standing engine, and what of it is heard: typical values, all but the gears, for no maker gives them. The
 * gears are the only ones found, the JADE's and the GT380's (their makers' parts lists), and stand in for the others'.
 */
export const STARTS = Object.freeze({
  /**
   * An electric starter: a motor whose pull falls in a line to none at `freeRpm` of the crank; its most, W to each m^3 swept;
   * how long it takes to its speed when nothing holds it, s, and what of its pull its own bearings and brushes take. Its
   * gears, and their teeth's modules, m.
   */
  electric: {
    freeRpm: 450,
    power: 1e6,
    spins: 0.04,
    drags: 0.1,
    gears: [
      [null, 56],
      [10, 51],
    ] as Gears,
    modules: [0.001, 0.00175],
  },
  /**
   * A kick: the foot's push on the pedal, N, which falls in a line to none at `fastest`, m/s; the pedal's way, m; and how often
   * the crank turns the while. The pedal's own weight as the foot feels it, kg, its play before the gears take it, m, and
   * the foot's weight, kg. The foot stays on it so long at most, s; then its spring brings it back at `back`, m/s, over a ratchet of so many teeth and a pawl of so many kg.
   */
  kick: {
    push: 700,
    fastest: 3,
    way: 0.3,
    turns: 1.5,
    pedal: 0.4,
    play: 0.005,
    foot: 5,
    stays: 0.6,
    back: 1.5,
    clicks: 6,
    pawl: 0.03,
    gears: [
      [36, 29],
      [29, 21],
      [68, 24],
    ] as Gears,
    modules: [0.0025],
  },
  /** Of the teeth's force, what comes and goes as one pair carries it or two, `pairs` of them on the mean. */
  ripple: 0.05,
  /** No gear is quite round: how much harder its teeth press on one side of it, of the mean. */
  uneven: 0.4,
  pairs: 1.6,
  /** How long metal strikes metal through oil, s. */
  strikes: 0.002,
  /** The casing: what moves of it, in each of its tones, kg, the face that moves the air, m^2, how it is damped, and the tones, Hz. */
  casing: { mass: 2, face: 0.05, damping: 0.03, tones: [650, 1150, 1900, 2800, 4100] },
});

/** A casing shaken by a force, and the sound of its face: a mass on a spring for each tone. */
class Casing {
  private readonly tones: { stiff: number; damp: number; x: number; v: number }[];
  /** A small face's pressure far off goes with its area times its acceleration, here in the measure of the exhaust's. */
  private readonly gives: number;
  constructor(private readonly dt: number) {
    const { face, damping, tones } = STARTS.casing;
    this.gives = (2 * face) / (Math.PI * AIR.sound ** 2);
    this.tones = tones.map((tone) => ({
      // The step's own error in the tone, taken out.
      stiff: ((2 / dt) * Math.sin(Math.PI * tone * dt)) ** 2,
      damp: 2 * damping * TURN * tone,
      x: 0,
      v: 0,
    }));
  }
  step(force: number): number {
    const { tones, dt } = this;
    const push = force / STARTS.casing.mass;
    let sum = 0;
    for (const tone of tones) {
      const quickens = push - tone.damp * tone.v - tone.stiff * tone.x;
      tone.v += quickens * dt;
      tone.x += tone.v * dt;
      sum += quickens;
    }
    return this.gives * sum;
  }
}

/** The electric starter and the kick of an engine that sweeps `swept`, m^3. */
export class Starting {
  /** The starter's button. Its freewheel lets go of an engine that has got away. */
  button = false;
  /** What the crank turns with it while the freewheel holds, kg m^2: the motor's rotor, so much the heavier for its gears. */
  inertia = 0;
  /** The motor's speed, as the crank's that it would turn, rad/s. */
  private motor = 0;
  private readonly free = (STARTS.electric.freeRpm * TURN) / 60;
  private readonly pull: number;
  /** How hard the foot is on the pedal, 0 to 1; how far the pedal has still to go, and how far back, m. */
  private foot = 0;
  private down = 0;
  private pressed = 0;
  private up = 0;
  /** How far each gear has turned, in teeth. */
  private readonly turned: number[];
  private readonly motors: readonly Mesh[];
  private readonly pedals: readonly Mesh[];
  private readonly casing: Casing;
  /** A blow that the casing is taking: its momentum, N s, and how long ago it began, s. */
  private blow = 0;
  private since = Infinity;
  /** The force on the casing. */
  private force = 0;
  private quiet = 0;

  constructor(
    swept: number,
    private readonly dt: number,
    gears: { readonly electric?: Gears | undefined; readonly kick?: Gears | undefined } = {},
  ) {
    const { electric, kick } = STARTS;
    this.motors = meshes(gears.electric ?? electric.gears, electric.modules);
    this.pedals = meshes(gears.kick ?? kick.gears, kick.modules);
    this.turned = [...this.motors, ...this.pedals].map(() => 0);
    this.pull = (4 * electric.power * swept) / this.free;
    this.casing = new Casing(dt);
  }

  /** One kick, `strength` 0 to 1; none until the pedal is back. */
  kick(strength: number): void {
    if (this.down > 0 || this.up > 0 || strength <= 0) return;
    const { way, push, play, foot, pedal } = STARTS.kick;
    this.foot = strength;
    this.down = way;
    this.pressed = 0;
    // The foot runs through the play, and the pedal's weight meets the gears.
    this.strike(pedal * Math.sqrt((2 * push * strength * play) / foot));
  }

  private strike(momentum: number): void {
    this.blow = momentum;
    this.since = 0;
  }

  /** What two gears that carry the crank's `torque`, turning with it at `omega`, shake their casing with. */
  private mesh(at: number, { teeth, module, pinion }: Mesh, torque: number, omega: number): void {
    const { pairs, ripple, uneven } = STARTS;
    const turned = (this.turned[at] = (this.turned[at]! + (teeth * omega * this.dt) / TURN) % pinion);
    const most = Math.min(4, Math.floor(0.4 / Math.max(1e-9, (teeth * omega * this.dt) / TURN)));
    let wave = 0;
    // Two pairs carry for the part of each tooth that `pairs` is over one: that square wave's first tones.
    for (let n = 1; n <= most; n++) wave += ((2 * Math.sin(Math.PI * n * (pairs - 1))) / (Math.PI * n)) * Math.cos(TURN * n * turned);
    this.force += ((2 * torque) / (teeth * module)) * ripple * wave * (1 + uneven * Math.cos((TURN * turned) / pinion));
  }

  /** A sample: what the starter, if it has `current`, and the foot turn a crank at `omega` with, N m. */
  step(omega: number, current: boolean): number {
    const { dt, free, pull } = this;
    const { electric, kick } = STARTS;
    this.force = 0;
    this.inertia = 0;
    let torque = 0;
    if (omega >= AWAY * free) this.button = false;
    if ((this.button && current) || this.motor > 0) {
      const drives = this.button && current ? pull * (1 - this.motor / free) : 0;
      const drags = electric.drags * pull;
      this.motor = Math.max(0, this.motor + (((drives - drags) / pull) * free * dt) / electric.spins);
      if (drives > 0 && this.motor >= omega) {
        this.motor = omega;
        torque = drives;
        this.inertia = (pull * electric.spins) / free;
      }
      this.motors.forEach((mesh, i) => this.mesh(i, mesh, Math.max(torque, drags), this.motor));
    }
    if (this.down > 0) {
      const { push, fastest, way, turns, pedal } = kick;
      const arm = way / (TURN * turns);
      const foots = Math.max(0, push * this.foot * (1 - (omega * arm) / (fastest * this.foot))) * arm;
      const speed = Math.min(omega * arm, fastest * this.foot);
      this.pedals.forEach((mesh, i) => this.mesh(this.motors.length + i, mesh, foots, speed / arm));
      torque += foots;
      this.down -= Math.max(speed, 1e-3 * fastest) * dt;
      this.pressed += dt;
      if (this.down <= 0 || this.pressed > kick.stays) {
        this.up = way - Math.max(0, this.down);
        this.down = 0;
        this.strike(pedal * speed);
      }
    } else if (this.up > 0) {
      const { way, back, clicks, pawl, pedal } = kick;
      const before = Math.ceil((this.up * clicks) / way);
      this.up -= back * dt;
      if (this.up <= 0) this.strike(pedal * back);
      else if (Math.ceil((this.up * clicks) / way) < before) this.strike(pawl * back);
    }
    if (this.since < STARTS.strikes) {
      this.since += dt;
      this.force += ((Math.PI * this.blow) / (2 * STARTS.strikes)) * Math.sin((Math.PI * Math.min(this.since, STARTS.strikes)) / STARTS.strikes);
    }
    // Long after the last of it there is nothing to hear.
    this.quiet = this.force === 0 ? this.quiet + dt : 0;
    return torque;
  }

  /** What is heard of it in this sample. */
  sound(): number {
    return this.quiet > 0.3 ? 0 : this.casing.step(this.force);
  }
}
