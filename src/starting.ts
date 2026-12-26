import { AIR } from './gas-law.js';

const TURN = 2 * Math.PI;
/** The rider lets the starter's button go once the engine turns itself this much faster than its motor can. */
const AWAY = 2;
/** The gears' teeth are followed in steps no longer than this, s. */
const FINE = 5e-6;

/**
 * How a train's teeth meet: how stiff two of them and what bears them are, N/m, and how a pair is damped, of its critical (0.03
 * to 0.17 is measured on gears in oil); how far each stands from its place, m; how far the shape of all alike leans from the true one,
 * m, which is what sounds as the one tone of teeth meeting; and the driving end's own weight as the first teeth feel it, kg.
 */
interface Teeth {
  readonly stiff: number;
  readonly damping: number;
  readonly errs: number;
  readonly lean: number;
  readonly drives: number;
}

/** Pairs of gears that meet, by their teeth, from the motor or the pedal's shaft on to the crank; `null` where it was not found. */
export type Gears = readonly (readonly [number | null, number])[];

/** A small motor's pinion has nine teeth (sold so for Honda's 400s). */
const PINION = 9;

/**
 * What turns a standing engine, and what of it is heard: typical values, all but the gears, for no maker gives them. The
 * gears are the only ones found, the JADE's and the GT380's (their makers' parts lists), and stand in for the others'.
 */
export const STARTS = Object.freeze({
  /**
   * An electric starter: a motor whose pull falls in a line to none at `freeRpm` of the crank (a Hornet 250 heard in a video
   * is turned at about 310); its most, W to each m^3 swept; how long it takes to its speed when nothing holds it, s, and what of its pull its
   * own bearings and brushes take. Its gears, their teeth's modules, m, and how these meet: finely cut (DIN 3961's grade 7), and
   * the first teeth feel little but the pinion, for the rotor hangs behind a thin shaft.
   */
  electric: {
    freeRpm: 350,
    power: 1e6,
    spins: 0.04,
    drags: 0.1,
    gears: [
      [null, 56],
      [10, 51],
    ] as Gears,
    modules: [0.001, 0.00175],
    teeth: { stiff: 1.5e8, damping: 0.17, errs: 3e-6, lean: 1.5e-5, drives: 0.1 },
  },
  /**
   * A kick: the foot's push on the pedal, N, which falls in a line to none at `fastest`, m/s; the pedal's way, m; and how often
   * the crank turns the while. The pedal's own weight as the foot feels it, kg, its arm, a round bar of steel so long and so thick, m, its play before the gears take it, m, and
   * the foot's weight, kg. The foot stays on it so long at most, s; then its spring brings it back at `back`, m/s, over a ratchet of so many teeth and a pawl of so many kg.
   */
  kick: {
    push: 700,
    fastest: 3,
    way: 0.3,
    turns: 1.5,
    pedal: 0.4,
    arm: [0.2, 0.015] as readonly [number, number],
    play: 0.005,
    foot: 5,
    stays: 0.6,
    back: 1,
    clicks: 7,
    pawl: 0.3,
    gears: [
      [36, 29],
      [29, 21],
      [68, 24],
    ] as Gears,
    modules: [0.0025],
    teeth: { stiff: 5e7, damping: 0.05, errs: 1e-5, lean: 1e-5, drives: 1.5 },
  },
  /** All the gears: their width, m; the play between the teeth, m; and how many pairs carry on the mean. */
  teeth: { wide: 0.01, play: 1e-4, pairs: 1.6 },
  /** How long metal strikes metal, s: the ratchet's pawl. The pedal strikes for longer, for its arm gives. */
  strikes: 0.0004,
  /**
   * The casing: plates of cast aluminium held at their edges, the covers and the walls, each so long, so high and so thick, m;
   * how they are damped; and how much of the bearings' force, which pulls along the wall, bends it, a guess. The plates' sizes
   * are estimates, from a clutch's cover down to a generator's: loudest at 400 to 1,000 Hz, lower than telephones' recordings of real
   * starters (1,250 to 2,000 Hz), as an ear that knows them asked. The damping lets a blow fall 20 dB in about 30 ms, as kicks' do in recordings (16 to 60).
   */
  casing: {
    plates: [
      [0.26, 0.2, 0.006],
      [0.23, 0.17, 0.006],
      [0.2, 0.16, 0.006],
      [0.17, 0.13, 0.005],
      [0.14, 0.11, 0.005],
      [0.11, 0.09, 0.004],
    ] as readonly (readonly [number, number, number])[],
    damping: 0.02,
    bends: 0.01,
  },
});

/** Aluminium: Young's modulus over 1 less Poisson's ratio squared, Pa, and density. */
const ALUMINIUM = { stiff: 7e10 / (1 - 0.33 ** 2), density: 2700 };
const STEEL = 7850;
/** A standing engine as one lump: kg, by what it sweeps, m^3 (an estimate: a 50 about 15, a 400 about 50, a car's 1600 about 170), and kg to each m^3 of it. */
const lump = (swept: number): number => 10 + 1e5 * swept;
const DENSE = 1500;
/**
 * How long a pedal strikes, s: half a swing of its weight on its arm, a steel bar held at the shaft (205 GPa).
 */
const swings = ((): number => {
  const [long, thick] = STARTS.kick.arm;
  const stiff = (3 * 2.05e11 * (Math.PI / 64) * thick ** 4) / long ** 3;
  return Math.PI * Math.sqrt(STARTS.kick.pedal / stiff);
})();
/** As far up as the casing's tones are followed, Hz. */
const HEARD = 9000;

/** How much of a plate's bending with `n` half waves along `length` reaches an ear aside, where the sound passes `phase` along it. */
const reaches = (n: number, phase: number): number => {
  const near = (phase / (n * Math.PI)) ** 2 - 1;
  const [re, im] = [(n % 2 ? -1 : 1) * Math.cos(phase) - 1, (n % 2 ? 1 : -1) * Math.sin(phase)];
  return Math.hypot(re, im) / (n * Math.PI) / Math.max(0.1, Math.abs(near));
};

/**
 * A casing shaken by a force, and its sound. Each plate bends in its tones, which follow from its size (a plate held at its
 * edges, free to turn there), and each tone reaches an ear 45 degrees aside as Wallace gives it (JASA 51, 1972).
 */
class Casing {
  private readonly tones: { stiff: number; damp: number; takes: number; gives: number; x: number; v: number }[] = [];
  constructor(private readonly dt: number) {
    const { plates, damping, bends } = STARTS.casing;
    const top = Math.min(HEARD, 0.4 / dt);
    for (const [a, b, thick] of plates) {
      const speed = (Math.PI / 2) * Math.sqrt((ALUMINIUM.stiff * thick * thick) / 12 / ALUMINIUM.density);
      const weight = (ALUMINIUM.density * thick * a * b) / 4;
      for (let m = 1; m < 20; m++)
        for (let n = 1; n < 20; n++) {
          const tone = speed * ((m / a) ** 2 + (n / b) ** 2);
          if (tone > top) break;
          // The ear stands 45 degrees aside, midway between the plate's length and its height.
          const passes = (TURN * tone) / AIR.sound / 2;
          this.tones.push({
            // The step's own error in the tone, taken out.
            stiff: ((2 / dt) * Math.sin(Math.PI * tone * dt)) ** 2,
            damp: 2 * damping * TURN * tone,
            // The bearing sits off the plate's middle.
            takes: (bends * Math.sin(0.4 * Math.PI * m) * Math.sin(0.43 * Math.PI * n)) / weight,
            // In the measure of the exhaust's sound.
            gives: ((2 * a * b) / (Math.PI * AIR.sound ** 2)) * reaches(m, passes * a) * reaches(n, passes * b),
            x: 0,
            v: 0,
          });
        }
    }
  }
  step(force: number): number {
    const { tones, dt } = this;
    let sum = 0;
    for (const tone of tones) {
      const quickens = force * tone.takes - tone.damp * tone.v - tone.stiff * tone.x;
      tone.v += quickens * dt;
      tone.x += tone.v * dt;
      sum += tone.gives * quickens;
    }
    return sum;
  }
}

/**
 * The whole engine, thrown about by what pushes it from outside, and its sound: that of a ball that swings to and fro
 * (Morse and Ingard, Theoretical Acoustics), heard 45 degrees aside. The gears' forces are left out: they push the casing one way at one
 * shaft and as much the other way at the next.
 */
class Body {
  private readonly gives: number;
  private readonly passes: number;
  private x = 0;
  private v = 0;
  constructor(
    swept: number,
    private readonly dt: number,
  ) {
    const weight = lump(swept);
    const radius = Math.cbrt((3 * weight) / (4 * Math.PI * DENSE));
    this.passes = radius / AIR.sound;
    // In the measure of the exhaust's sound.
    this.gives = (8 * radius * Math.SQRT1_2) / (AIR.sound * weight);
  }
  step(force: number): number {
    const { passes, dt } = this;
    this.v += (force - (2 / passes) * this.v - (2 / passes ** 2) * this.x) * dt;
    this.x += this.v * dt;
    return this.gives * this.v;
  }
}

/** Two gears that meet, and what drives the first of them. */
interface Mesh {
  /** How many pairs of teeth meet in a turn of the crank. */
  readonly pairs: number;
  /** The gears' radii, m. */
  readonly drives: number;
  readonly driven: number;
  /** How far each tooth stands from its place, m. */
  readonly errs: readonly (readonly number[])[];
  /** The driving wheel's inertia, kg m^2, how far it is off its even turning, rad, and how fast. */
  readonly inertia: number;
  off: number;
  going: number;
  /** Teeth that have met. */
  met: number;
}

/**
 * A train of gears between a motor or a pedal and the crank. It turns as the crank does but for what its teeth do: none stands
 * quite in its place, so the wheels are thrown to and fro between the teeth before them and behind them, across their play when little
 * weighs on them (Kahraman and Singh's equation, J. Sound and Vibration 142, 1990).
 */
class Train {
  private readonly meshes: Mesh[];
  /** Turns of the first wheel to one of the crank. */
  private readonly turns: number;
  private readonly teeth: Teeth;
  constructor(gears: Gears, { modules, teeth }: { readonly modules: readonly number[]; readonly teeth: Teeth }) {
    const { wide } = STARTS.teeth;
    const { errs, drives: weight } = teeth;
    this.teeth = teeth;
    // Which tooth stands how far out is anyone's guess: a fixed row, the same at every start.
    let seed = 1;
    const row = (teeth: number) =>
      Array.from({ length: teeth }, () => errs * (((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1) * Math.sqrt(3));
    let turns = 1;
    let behind = 0;
    this.meshes = gears
      .map(([first, driven], i) => ({ first: first ?? PINION, driven, half: modules[Math.min(i, modules.length - 1)]! / 2 }))
      .map((mesh, i) => {
        const [drives, driven] = [mesh.first * mesh.half, mesh.driven * mesh.half];
        // A wheel is a disc of steel, as wide as its larger gear.
        const inertia = i === 0 ? weight * drives ** 2 : (Math.PI / 2) * STEEL * wide * Math.max(behind, drives) ** 4;
        behind = driven;
        return { pairs: 0, drives, driven, errs: [row(mesh.first), row(mesh.driven)], inertia, off: 0, going: 0, met: 0, teeth: mesh };
      })
      .reverse()
      .map(({ teeth, ...mesh }) => {
        const pairs = teeth.driven * turns;
        turns = pairs / teeth.first;
        return { ...mesh, pairs };
      })
      .reverse();
    this.turns = turns;
  }

  /** `dt` on, the crank at `omega` and taking `torque`: the force on the bearings. */
  step(torque: number, omega: number, dt: number): number {
    const { play, pairs } = STARTS.teeth;
    const { stiff, damping, lean } = this.teeth;
    const { meshes } = this;
    let bears = 0;
    let before = torque / this.turns;
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i]!;
      const next = meshes[i + 1];
      mesh.met += (mesh.pairs * omega * dt) / TURN;
      const tooth = Math.floor(mesh.met);
      const along = mesh.met - tooth;
      // One pair hands over to the next while two carry.
      const hands = Math.min(1, along / (pairs - 1));
      const share = hands * hands * (3 - 2 * hands);
      let out = lean * (along - share);
      for (const row of mesh.errs) out += row[tooth % row.length]! * share + row[(tooth + row.length - 1) % row.length]! * (1 - share);
      // The coming pair takes its load bit by bit: two pairs hold most midway, and one alone holds 0.65 of that.
      const holds = stiff * (0.65 + 1.4 * share * (1 - share));
      const nears = mesh.drives * mesh.off - (next ? mesh.driven * next.off : 0) + out;
      const speed = mesh.drives * mesh.going - (next ? mesh.driven * next.going : 0);
      const pressed = nears > 0 ? nears : nears < -play ? nears + play : 0;
      const light = mesh.inertia / mesh.drives ** 2;
      const force = pressed === 0 ? 0 : holds * pressed + 2 * damping * Math.sqrt(stiff * light) * speed;
      mesh.going += ((before - force * mesh.drives) / mesh.inertia) * dt;
      before = force * mesh.driven;
      bears += force;
    }
    for (const mesh of meshes) mesh.off += mesh.going * dt;
    return bears;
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
  private readonly motors: Train;
  private readonly pedals: Train;
  private readonly casing: Casing;
  private readonly body: Body;
  /** A blow that the casing is taking: its momentum, N s, how long ago it began and how long it lasts, s. */
  private blow = 0;
  private since = Infinity;
  private lasts = 1;
  /** The force on the casing, and that on the whole engine. */
  private force = 0;
  private shove = 0;
  private quiet = 0;

  constructor(
    swept: number,
    private readonly dt: number,
    gears: { readonly electric?: Gears | undefined; readonly kick?: Gears | undefined } = {},
  ) {
    const { electric, kick } = STARTS;
    this.motors = new Train(gears.electric ?? electric.gears, electric);
    this.pedals = new Train(gears.kick ?? kick.gears, kick);
    this.pull = (4 * electric.power * swept) / this.free;
    this.casing = new Casing(dt);
    this.body = new Body(swept, dt);
  }

  /** One kick, `strength` 0 to 1; none until the pedal is back. */
  kick(strength: number): void {
    if (this.down > 0 || this.up > 0 || strength <= 0) return;
    const { way, push, play, foot, pedal } = STARTS.kick;
    this.foot = strength;
    this.down = way;
    this.pressed = 0;
    // The foot runs through the play, and the pedal's weight meets the gears.
    this.strike(pedal * Math.sqrt((2 * push * strength * play) / foot), swings);
  }

  private strike(momentum: number, lasts: number): void {
    this.blow = momentum;
    this.lasts = lasts;
    this.since = 0;
  }

  /** What `train`, carrying `torque` to a crank at `omega`, shakes the casing with. Its teeth ring faster than the sound's samples. */
  private rattle(train: Train, torque: number, omega: number): void {
    const parts = Math.ceil(this.dt / FINE);
    for (let i = 0; i < parts; i++) this.force += train.step(torque, omega, this.dt / parts) / parts;
  }

  /** A sample: what the starter, if it has `current`, and the foot turn a crank at `omega` with, N m. */
  step(omega: number, current: boolean): number {
    const { dt, free, pull } = this;
    const { electric, kick } = STARTS;
    this.force = 0;
    this.shove = 0;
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
      this.rattle(this.motors, Math.max(torque, drags), this.motor);
    }
    if (this.down > 0) {
      const { push, fastest, way, turns, pedal } = kick;
      const arm = way / (TURN * turns);
      // The arm bends before it carries the whole push to the gears.
      const bent = (1 - Math.cos(Math.PI * Math.min(1, this.pressed / swings))) / 2;
      const foots = bent * Math.max(0, push * this.foot * (1 - (omega * arm) / (fastest * this.foot))) * arm;
      const speed = Math.min(omega * arm, fastest * this.foot);
      this.rattle(this.pedals, foots, speed / arm);
      this.shove += foots / arm;
      torque += foots;
      this.down -= Math.max(speed, 1e-3 * fastest) * dt;
      this.pressed += dt;
      if (this.down <= 0 || this.pressed > kick.stays) {
        this.up = way - Math.max(0, this.down);
        this.down = 0;
        this.strike(pedal * speed, swings);
      }
    } else if (this.up > 0) {
      const { way, back, clicks, pawl, pedal } = kick;
      const before = Math.ceil((this.up * clicks) / way);
      this.up -= back * dt;
      if (this.up <= 0) this.strike(pedal * back, swings);
      else if (Math.ceil((this.up * clicks) / way) < before) this.strike(pawl * back, STARTS.strikes);
    }
    if (this.since < this.lasts) {
      this.since += dt;
      const strikes = ((Math.PI * this.blow) / (2 * this.lasts)) * Math.sin((Math.PI * Math.min(this.since, this.lasts)) / this.lasts);
      this.force += strikes;
      this.shove += strikes;
    }
    // Long after the last of it there is nothing to hear.
    this.quiet = this.force === 0 && this.shove === 0 ? this.quiet + dt : 0;
    return torque;
  }

  /** What is heard of it in this sample. */
  sound(): number {
    return this.quiet > 0.3 ? 0 : this.casing.step(this.force) + this.body.step(this.shove);
  }
}
