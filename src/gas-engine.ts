import { xorshift } from './exhaust-waveguide.js';
import { burnedShare, Flame, flameSpeed, HEAT, richness, STOICHIOMETRIC } from './flame.js';
import { Film, Fog, Jet, jetPasses, STAYS } from './carburettor.js';
import { Crevice } from './crevice.js';
import { AIR, CHOKED, criticalRatio, endFlow, headIntoTube, headOutOfTube, Space, through } from './gas-law.js';
import { GasTrain } from './gas-train.js';
import { GasLine } from './gas-line.js';
import { Inlet } from './inlet.js';
import { camLift, CamValve } from './cam-valve.js';
import { Stream } from './stream.js';
import { TubeGas } from './tube-gas.js';
import type { Trial } from './versions.js';
import { Wall } from './wall.js';
import { dries, Warmth } from './warmth.js';
import { type Line, WoolTube } from './wool-tube.js';
import { RealSpace } from './real-space.js';
import type { VehicleEngineSound } from './vehicle-engine-sound.js';

/** An engine as the calculation needs it: lengths in m, angles in crank degrees, a cylinder's own of each thing. */
export interface GasEngineFacts {
  readonly bore: number;
  readonly stroke: number;
  /** What turns with the crank while the clutch is pulled, kg m^2. */
  readonly inertia: number;
  readonly idleRpm: number;
  /** The most the fully engaged clutch drags, N m at the crank. */
  readonly clutchTorque: number;
  /** `diameter` is that of one valve as wide as all of them. A two-stroke's `transfer` is its ports. */
  readonly inlet: {
    readonly diameter: number;
    /** Whole opening; and its middle, after the firing top (a two-stroke's: about bottom dead centre). */
    readonly open: number;
    readonly centre: number;
  };
  /** A two-stroke's: its inlet's whole opening about top dead centre, or null for a reed; and the crankcase's. */
  readonly crankcase?: { readonly open: number | null; readonly compression: number } | undefined;
  readonly throttle: {
    /** `vacuum`: a butterfly and a slide the engine's draught lifts; `slide`: the cable lifts it; `injected`: a butterfly. */
    readonly kind: 'vacuum' | 'slide' | 'injected';
    readonly bore: number;
    /** With `carb`: the main jet, m (`tools/jets.mjs`). */
    readonly jet?: number | undefined;
  };
  /** One throttle for every cylinder, into a plenum of `volume`; from there each breathes by a runner of its own. */
  readonly manifold?: { readonly volume: number; readonly diameter: number; readonly length?: number } | undefined;
  /** The middle of a four-stroke's exhaust opening, degrees after the firing top, where it is known. */
  readonly exhaustCentre?: number | undefined;
  /** How far the idle screw holds the throttle open, of its whole area. */
  readonly idle: number;
  /** Degrees before the top: at idle, and from `rpm` on. */
  readonly spark: { readonly idle: number; readonly full: number; readonly rpm: number };
  readonly limiter?: { readonly rpm: number; readonly cutSeconds: number } | undefined;
  /** The red line, by which a four-stroke's valve springs were picked. */
  readonly redlineRpm: number;
  /**
   * For K to judge, none in the standard. `waves`: the inlets are pipes (`Inlet`), not a column and a space each, and every
   * engine's first exhaust tube keeps its gas in order (`TubeGas`), not a two-stroke's alone. `heat`: every tube is as hot
   * as its gas and the air around make it (`Wall`), not all at `TYPICAL.pipeWall`. `carb`: the fuel is what
   * a main and a pilot jet pass (`Jet`), not a mixture given beforehand, and some lies on the inlet's walls (`Film`). `crevice`: gas hides about the
   * pistons' rings (`Crevice`). `fine`: the tubes lose less of what is high to the coarseness of their samples.
   */
  readonly trials?: readonly Trial[] | undefined;
  /** For how many minutes it has stood since it ran, without end for a cold one: engine and exhaust have cooled, and warm as they run. */
  readonly stood?: number | undefined;
  /** What its starting device, pulled, adds to `idle`: a choke's fast idle cam, a starter circuit or an injected engine's air valve. */
  readonly fast?: number | undefined;
  /** With `heat`: the tubes' steel, K, as minutes of calls leave it (`tools/walls.mjs`). */
  readonly walls?: readonly number[] | undefined;
  /** The milder cams below a speed, on an engine that has two of each; without `inlet` the exhaust's alone. */
  readonly lowCam?:
    | { readonly rpm: number; readonly diameter: number; readonly open: number; readonly inlet?: GasEngineFacts['inlet'] }
    | undefined;
}

/** Measurable, and not measured on these engines: typical values. */
export const TYPICAL = Object.freeze({
  /** Discharge coefficients: valves and ports, and a carburettor's bore. */
  valve: 0.65,
  bore: 0.8,
  /** The walls, K: a cylinder's, the exhaust's. */
  cylinderWall: 450,
  /** The room about the rings and the top land, over the clearance: measured on a car's engine. */
  crevice: 0.035,
  pipeWall: 573,
  /**
   * The turbulence's speed near the top, over the piston's mean: the one that makes the HAWK II's published full
   * advance, 43 degrees, its best. Set by that one figure; the torques then come out as they come.
   */
  turbulence: 1.1,
  /** The inlet tract between the throttle and the valve, m. */
  runner: 0.12,
  /** The air that moves as one from the bell to the valve, m. */
  column: 0.2,
  /** The crank's throw over the rod's length. */
  throw: 0.25,
  /** The middle of a four-stroke's exhaust opening, degrees after the firing top. */
  exhaustCentre: 252.5,
  /** The mixture a carburettor is jetted for, and how high its jet stands over the fuel, as a pressure over outside's. */
  mixture: 1.15,
  fuelLift: (740 * 9.81 * 0.02) / AIR.pressure,
  /** A vacuum slide: the depression that floats it, and the vent its chamber breathes by over the diaphragm. */
  floats: 1500 / AIR.pressure,
  vent: (2 * 0.0025 ** 2) / 0.06 ** 2,
  /** Fanning's friction in a pipe. */
  friction: 0.006,
  /** A gas this hot lights a mixture it meets, K. */
  lights: 1000,
});
/**
 * Chen and Flynn's friction, bar: standing, over the peak pressure, over the crank pin's m/s, and its square. It is a
 * four-stroke's. A two-stroke's crank on rollers alone has less (Blair: 3150 Pa over the piston's mean m/s), but with
 * the clutch pulled that crank also drags the primary gears, the clutch's oil and the generator, of which no measured
 * values were found: by Blair's alone the revs take twice as long to fall. So it stands for the whole, an estimate.
 */
const FRICTION = [0.3, 0.006, 0.05, 0.00085] as const;
/**
 * The share of a sharp-edged square hole that a jet fills, at `ratio` of the pressures before and behind it: measured
 * from 1.15 to 3.2 (Callaghan and Bowden, NACA TN 1947), one line for a jet slower than sound and one for a choked one.
 */
export const portShare = (ratio: number): number => Math.min(0.467 + 0.15 * ratio, 0.655 + 0.061 * Math.min(ratio, 3.2));
/**
 * How far a sound's own layer at the wall may reach, in the stream's wall units, before the stream's eddies hold it: the
 * middle of the 5 to 10 that measurements bracket (arXiv 1812.11063). Slower than that the friction follows the flow.
 */
const EDDIES = 7.5;
/** Lighthill's constant of a jet's noise: the power it radiates over rho U^8 D^2 / c^5. */
const JET = 6e-5;

/** Chosen by K's ear, none measured: the feel under the bars, and how long what lights in the pipe burns. */
export const DRIVE = Object.freeze({
  /** Every engine's estimated inertia is multiplied by this: by the estimate alone revs came and went too quickly. */
  weight: 2,
  afterfireSeconds: 0.0015,
  clutchPower: 1.7,
  clutchSeconds: 0.02,
  crankRpm: 320,
  crankSeconds: 0.45,
  /** The starter still helps this long after the first spark, should the engine fall below its speed. */
  catchSeconds: 1.5,
  stallRpm: 250,
});
/** A vacuum slide at rest leaves this much of its bore's height open. */
const LEAST_SLIDE = 0.1;
const RADIANS = Math.PI / 30;
const TURN = 2 * Math.PI;
const { gamma } = AIR;

interface Cylinder {
  readonly gas: Space;
  readonly runner: Space;
  readonly inlet: Inlet | null;
  readonly carb: { readonly main: Jet; readonly film: Film; readonly fog: Fog; due: number } | null;
  readonly crevice: Crevice | null;
  readonly flame: Flame;
  /** Crank radians this cylinder is ahead of the engine. */
  readonly offset: number;
  readonly down: Line;
  readonly up: Line;
  readonly stream: Stream;
  readonly area: number;
  readonly junction: number;
  readonly crankcase: Space | null;
  readonly train: GasTrain | TubeGas | null;
  /** The inlet's and the exhaust's, where they can leave their cams. */
  readonly valves: readonly [CamValve, CamValve] | null;
  slide: number;
  /** The inlet's column of air, a Mach number. */
  column: number;
  angle: number;
  swept: number;
  peak: number;
  lastPeak: number;
  arriving: number;
  leaving: number;
  /** The tube's flow at its valve, a Mach number. */
  flow: number;
}
interface Pipe {
  readonly down: Line;
  readonly up: Line;
  readonly stream: Stream;
  readonly diameter: number;
  readonly to: number | null;
  /** What a mouth's radiation remembers. */
  rest: number;
  noise: number;
  readonly rub: Rub;
  flow: number;
}
/** The walls' friction on a stream, met at a tube's end: `head` over its dynamic pressure, at the flow `slow`. */
interface Rub {
  readonly head: number;
  slow: number;
}
interface End {
  readonly area: number;
  readonly stream: Stream;
  /** The tube's far end from the engine. */
  readonly far: boolean;
  /**
   * `area`, times its gas's sound speed over the first end's. What goes in and out at a junction is energy, which a
   * stream carries as pressure times volume, however hot: so it is volumes that add up to nothing, not Mach numbers.
   */
  wide: number;
  readonly read: Line;
  readonly write: Line;
  /** The head lost where the tube widens into the junction, less what a stream carries in. */
  readonly head: number;
  readonly rub: Rub;
  /** Twice the wave that arrives, less the friction on the way. */
  arriving: number;
  push: number;
  flow: number;
}
interface Junction {
  readonly ends: End[];
  H: number;
}

/**
 * An engine from its throttles to its tail pipe, as one body of gas. Spaces (runners, crankcases, cylinders) keep
 * mass and energy; throats between them, whatever they are, pass gas by one law (`through`); tubes carry waves
 * (`GasLine`) and meet without gaining energy. The crank is turned by the gas on the pistons and by nothing else, so
 * idling, overrun, pumping, misfires and the pull of a tuned pipe are not put in: they come out.
 */
export class GasEngine {
  /** The bars, 0 to 1. */
  throttle = 0;
  clutch = 0;
  weight: number = DRIVE.weight;
  lossScale = 1;
  state: 'stopped' | 'cranking' | 'running' = 'stopped';
  cut = false;
  /** How far the starting device is pulled, 0 to 1. An injected engine lets it go by itself as it warms. */
  choke = 0;
  /** Heat makes this many times the warmth it should: for those who cannot wait minutes. The sound's own time is not touched. */
  rush = 1;
  /** Of an engine that had stood. */
  readonly warmth: Warmth | null;
  private cylinderWall: number = TYPICAL.cylinderWall;
  private rubs = 1;
  private readonly drying: { share: number };
  private heat = 0;
  /** The spark, for tests to take away. */
  sparks = true;
  /** Holds the crank at a speed, for measuring; then `work` is what the gas gave less friction, J. */
  held: number | null = null;
  work = 0;
  /** The gas's own work, and friction's, J. */
  gasWork = 0;
  private omega = 0;
  private plates = 0;
  private since = 0;
  private cutLeft = 0;
  private low: boolean;
  private seed = 123456789;
  private readonly cylinders: Cylinder[];
  private readonly pipes: Pipe[];
  private readonly junctions: Junction[] = [];
  private readonly plenum: Space | null;
  /** From the outside through the one throttle into the plenum. */
  private readonly trunk: Inlet | null = null;
  /** So great that nothing changes it. */
  private readonly outside = new Space(1e6);
  private readonly lines: { readonly line: Line; readonly stream: Stream }[] = [];
  private readonly dt: number;
  private readonly period: number;
  private readonly swept: number;
  private readonly clearance: number = 0;
  private readonly piston: number;
  private readonly bore: number;
  private readonly twoStroke: boolean;
  /** Each tube's gas. */
  private readonly streams: Stream[] = [];
  /** What lies unburned in the pipe, and the burning of it. */
  readonly pocket: Space;
  /** With `heat`, the tubes' steel, as the tubes stand: primaries, then pipes. */
  readonly walls: Wall[] = [];
  private sinceWalls = 0;
  /** How often the pipe has lit. */
  lit = 0;
  private flash = 0;
  private flashAge = Infinity;
  private flashAt = 0;

  constructor(
    private readonly sound: VehicleEngineSound,
    private readonly facts: GasEngineFacts,
    readonly rate: number,
  ) {
    this.dt = 1 / rate;
    this.drying = { share: this.dt / dries(Infinity) };
    this.period = sound.cycleRevolutions * TURN;
    this.twoStroke = sound.cycleRevolutions === 1;
    this.swept = sound.sweptVolume;
    // A two-stroke's ratio is counted, as its makers count it, from where its piston shuts the exhaust port.
    const shuts = this.twoStroke ? this.volume(Math.PI * (1 + sound.exhaust.valve.open))[0] : this.swept;
    this.clearance = shuts / (sound.compressionRatio - 1);
    this.piston = this.swept / facts.stroke;
    this.bore = Math.sqrt((4 * this.piston) / Math.PI);
    this.low = facts.lowCam !== undefined;
    this.plenum = facts.manifold ? new Space(facts.manifold.volume) : null;
    const tried = (trial: Trial) => facts.trials?.includes(trial) ?? false;
    const { primaries, pipes } = sound.exhaust;
    const tubes = [...primaries.map((one) => ({ ...one, from: null, wool: undefined })), ...pipes];
    const volume = tubes.reduce((sum, { length, diameter }) => sum + (Math.PI / 4) * diameter ** 2 * length, 0);
    const added = (at: number | null, diameter: number) => {
      if (at === null) return 0;
      const wide = Math.max(...tubes.filter(({ from, to }) => from === at || to === at).map((one) => one.diameter));
      return stepLength(diameter, wide);
    };
    // A tube shut at its far end, a room's corner past a pipe that stands in it, holds the gas of what blows into the room.
    const past = ({ from, to }: { from?: number | null; to: number | null }): Stream | undefined =>
      from == null || to === null || tubes.some((one) => one.from === to || (one.to === to && one.from !== from))
        ? undefined
        : this.junctions[from]!.ends.find(({ far }) => far)!.stream;
    const lines = (tube: { length: number; diameter: number; from?: number | null; to: number | null; wool?: number | undefined }) => {
      const { diameter, wool } = tube;
      const length = tube.length + added(tube.from ?? null, diameter) + added(tube.to, diameter);
      const line = () => new GasLine({ length, diameter }, rate, tried('fine'));
      const made = wool ? new WoolTube({ length, diameter, wool }, rate, tried('fine')) : { down: line(), up: line() };
      const wide = diameter - 2 * (wool ?? 0);
      // Reynolds: heat and momentum reach a wall by the same eddies, St = f / 2.
      const wet = (2 * TYPICAL.friction * tube.length) / wide;
      const room = (Math.PI / 4) * wide ** 2 * tube.length;
      const kelvin = (tried('heat') && facts.walls?.[this.streams.length]) || TYPICAL.pipeWall;
      const blown = past(tube);
      if (blown) {
        this.lines.push({ line: made.down, stream: blown }, { line: made.up, stream: blown });
        return { ...made, stream: blown };
      }
      const stream = new (tried('waves') && tube.from === undefined ? TubeGas : Stream)(room, wet, kelvin / AIR.kelvin);
      this.streams.push(stream);
      if (tried('heat')) {
        const wall = new Wall(stream, tube, kelvin);
        this.walls.push(wall);
        if (facts.stood) wall.stand(facts.stood);
      } else if (facts.stood) stream.rest(1);
      this.lines.push({ line: made.down, stream }, { line: made.up, stream });
      return { ...made, stream };
    };
    /** The friction of `share` of a tube. */
    const rub = ({ length, diameter }: { length: number; diameter: number }, share: number): Rub => ({
      head: (4 * TYPICAL.friction * length * share) / diameter,
      slow: 0,
    });
    const meet = (at: number, diameter: number, stream: Stream, read: Line, write: Line, rub: Rub, far = true) => {
      while (this.junctions.length <= at) this.junctions.push({ ends: [], H: 0 });
      const area = diameter ** 2;
      this.junctions[at]!.ends.push({ area, stream, far, wide: area, read, write, head: 0, rub, arriving: 0, push: 0, flow: 0 });
    };
    // Primed, as a choke or a few kicks leave it.
    const primed = TYPICAL.mixture / STOICHIOMETRIC;
    const { bore } = facts.throttle;
    const { runner, column, friction } = TYPICAL;
    if (this.plenum && tried('waves')) this.trunk = new Inlet(null, { bore, before: column - runner, behind: runner, friction }, this.plenum, rate);
    const opens = this.middle() - (this.valve().open * this.period) / 2;
    this.cylinders = primaries.map((primary, i) => {
      const { down, up, stream } = lines(primary);
      meet(primary.to, primary.diameter, stream, down, up, rub(primary, 1));
      const offset = opens - sound.firingPhases[i]! * this.period;
      const angle = this.wrap(offset);
      const [V] = this.volume(angle);
      const { crankcase, manifold } = facts;
      const carb = tried('carb') ? { main: new Jet(this.dt), film: new Film(), fog: new Fog(), due: 0 } : null;
      const inlet = !tried('waves')
        ? null
        : manifold
          ? new Inlet(this.plenum, { bore: manifold.diameter, before: 0, behind: manifold.length ?? column, friction }, null, rate, primed)
          : new Inlet(null, { bore, before: column - runner, behind: runner, friction }, null, rate, primed, carb?.fog);
      return {
        gas: new RealSpace(V),
        inlet,
        runner: inlet?.end ?? new Space((Math.PI / 4) * (facts.manifold?.diameter ?? facts.throttle.bore) ** 2 * TYPICAL.runner, primed),
        carb,
        crevice: tried('crevice') ? new Crevice(TYPICAL.crevice * this.clearance, TYPICAL.cylinderWall / AIR.kelvin) : null,
        flame: new Flame(() => (this.seed = xorshift(this.seed)) / 2147483648),
        offset,
        down,
        up,
        stream,
        area: (Math.PI / 4) * primary.diameter ** 2,
        junction: primary.to,
        crankcase: crankcase ? new Space(this.swept / (crankcase.compression - 1) + this.swept - (V - this.clearance), primed) : null,
        train: stream instanceof TubeGas ? stream : this.twoStroke ? new GasTrain((Math.PI / 4) * primary.diameter ** 2 * primary.length) : null,
        valves: this.twoStroke
          ? null
          : [
              new CamValve(facts.redlineRpm * RADIANS, (facts.inlet.open * Math.PI) / 180),
              new CamValve(facts.redlineRpm * RADIANS, sound.exhaust.valve.open * this.period),
            ],
        slide: LEAST_SLIDE,
        column: 0,
        angle,
        swept: V,
        peak: 1,
        lastPeak: 1,
        arriving: 0,
        leaving: 0,
        flow: 0,
      };
    });
    this.pipes = pipes.map((pipe) => {
      const { down, up, stream } = lines(pipe);
      const diameter = pipe.diameter - 2 * (pipe.wool ?? 0);
      const tube = { length: pipe.length, diameter };
      meet(pipe.from, diameter, stream, up, down, rub(tube, 0.5), false);
      if (pipe.to !== null) meet(pipe.to, diameter, stream, down, up, rub(tube, 0.5));
      return { down, up, stream, diameter, to: pipe.to, rest: 0, noise: 0, rub: rub(tube, 0.5), flow: 0 };
    });
    for (const { ends } of this.junctions)
      ends.forEach((end, e) => {
        const others = ends.reduce((sum, { area }, o) => (o === e ? sum : sum + area), 0);
        const share = Math.min(1, end.area / others);
        (end as { head: number }).head = (1 - share) ** 2 - 1;
      });
    this.pocket = new Space(volume);
    this.pocket.air = 0;
    this.warmth = facts.stood ? new Warmth(this.swept * this.cylinders.length, facts.stood) : null;
    this.temper(0);
  }

  get rpm(): number {
    return this.omega / RADIANS;
  }
  set rpm(value: number) {
    this.omega = value * RADIANS;
  }
  get pipeKelvin(): number {
    return (this.streams.reduce((sum, { T, volume }) => sum + T * volume, 0) / this.pocket.V) * AIR.kelvin;
  }
  /** What the first cylinder's gas does, for tests to read. */
  get first(): Cylinder {
    return this.cylinders[0]!;
  }

  start(): void {
    if (this.state !== 'stopped') return;
    this.state = 'cranking';
    this.since = 0;
  }

  /** `seconds` have passed: what the walls and the oil took in warms them. */
  private temper(seconds: number): void {
    const { warmth, rush } = this;
    for (const wall of this.walls) wall.step(seconds, warmth ? rush : 1);
    if (!warmth) return;
    warmth.take(rush * this.heat);
    this.heat = 0;
    this.cylinderWall = AIR.kelvin + warmth.share * (TYPICAL.cylinderWall - AIR.kelvin);
    this.rubs = warmth.rubs;
    this.drying.share = this.dt / dries(warmth.kelvin);
    if (this.facts.throttle.kind === 'injected') this.choke = 1 - warmth.share;
  }

  /** How far the throttle stands open at rest, of its area. */
  private get idles(): number {
    return this.facts.idle + this.choke * (this.facts.fast ?? 0);
  }

  private wrap(angle: number): number {
    return angle - this.period * Math.floor(angle / this.period);
  }
  private valve(): { readonly diameter: number; readonly open: number } {
    return this.low ? this.facts.lowCam! : this.sound.exhaust.valve;
  }
  private middle(): number {
    return this.twoStroke ? Math.PI : ((this.facts.exhaustCentre ?? TYPICAL.exhaustCentre) * Math.PI) / 180;
  }

  /** The cylinder at a crank angle: its volume, and the piston's distance from the top over the crank's throw. */
  private volume(angle: number): [number, number] {
    const l = TYPICAL.throw;
    const s = Math.sin(angle);
    const down = 1 - Math.cos(angle) + (1 - Math.sqrt(1 - l * l * s * s)) / l;
    return [this.clearance + (this.swept / 2) * down, down];
  }

  /** How open a valve or port of `open` radians about `middle` is, 0 to 1. */
  private aperture(angle: number, middle: number, open: number, down: number): number {
    let off = Math.abs(angle - middle);
    if (off > this.period / 2) off = this.period - off;
    if (off >= open / 2) return 0;
    if (!this.twoStroke) {
      // A cam: a lift of no value and no slope at both ends.
      return camLift(0.5 + off / open);
    }
    // A port: as much as the piston's edge has uncovered.
    const [, shut] = this.volume(middle + open / 2);
    const [, whole] = this.volume(middle);
    return Math.max(0, Math.min(1, (down - shut) / (whole - shut)));
  }

  /** The share of its bore that a butterfly leaves open, standing 10 degrees off square when shut. */
  private plate(): number {
    const shut = Math.PI / 18;
    const turned = shut + this.throttle * (Math.PI / 2 - shut);
    return Math.min(1, this.idles + 1 - Math.cos(turned) / Math.cos(shut));
  }

  /** The throat between the outside and a runner, m^2. */
  private throttleArea(cylinder: Cylinder): number {
    const { kind, bore } = this.facts.throttle;
    const whole = (Math.PI / 4) * bore * bore;
    if (kind === 'slide') return whole * Math.min(1, this.idles + segment(this.throttle));
    const plate = whole * this.plate();
    if (kind === 'injected') return plate;
    const slide = whole * segment(cylinder.slide);
    return 1 / Math.sqrt(1 / (plate * plate) + 1 / (slide * slide));
  }

  /**
   * The throttle: the column of air from the bell to the runner, which has weight and so goes on when the draught
   * ends. What drives it is spent on speeding it up and on the throat: the law of a tube's end, no faster than choked.
   * With a manifold the column is a runner's, from the plenum, and its throat is the whole of it.
   */
  private breathe(cylinder: Cylinder): void {
    if (cylinder.inlet) {
      this.draw(cylinder, cylinder.inlet);
      return;
    }
    const { runner } = cylinder;
    const { plenum } = this;
    const { kind } = this.facts.throttle;
    const bore = this.facts.manifold?.diameter ?? this.facts.throttle.bore;
    const whole = (Math.PI / 4) * bore * bore;
    const share = Math.min(1, plenum ? 1 : (TYPICAL.bore * this.throttleArea(cylinder)) / whole);
    const each = whole * AIR.sound * this.dt;
    const weighs = (gamma * TYPICAL.column) / (AIR.sound * this.dt);
    const from = plenum ?? this.outside;
    const drop = from.P - runner.P;
    const m = endFlow(drop + weighs * cylinder.column, weighs + (gamma * each) / runner.V, gamma / (share * share));
    const T = runner.T;
    const most = CHOKED * share * (m > 0 ? 1 : runner.P * Math.sqrt(T));
    cylinder.column = Math.max(-most, Math.min(most, m));
    const q = cylinder.column * each;
    // The jet stands in the throat, whose stream draws the fuel up to it and through it, both by Bernoulli.
    const suction = (gamma / 2) * (cylinder.column / share) ** 2;
    if (q < 0) {
      if (plenum) plenum.gain(-q, T, runner.air / runner.M, runner.fuel / runner.M);
      runner.lose(-q, T);
      return;
    }
    const lifted = this.lifted(cylinder, suction);
    const air = from.air / from.M;
    const fuel = Math.max(from.fuel / from.M, (air * TYPICAL.mixture * lifted) / STOICHIOMETRIC);
    const all = 1 + fuel - from.fuel / from.M;
    runner.gain(q, from.T, air / all, fuel / all);
    if (plenum) plenum.lose(q, from.T);
    if (kind === 'vacuum') this.lift(cylinder, cylinder.column);
  }

  /**
   * The fuel falls `into` the inlet, whichever way the throat's `flow` goes, over the outside's sound speed. The main jet
   * stands under the slide, whose needle shuts it when the slide rests and bares as much of it as the slide does of the
   * bore. What the slide leaves open at rest is the pilot's, screwed to give the air that goes in there its mixture. An
   * injector gives all the air that stays in, metered, the same.
   */
  private spray(cylinder: Cylinder, flow: number, into: Space): void {
    const { throttle, manifold } = this.facts;
    const { idles } = this;
    const { kind, bore, jet = 0 } = throttle;
    const { carb, runner } = cylinder;
    const { main, film } = carb!;
    const rich = ((Math.PI / 4) * (manifold?.diameter ?? bore) ** 2 * AIR.sound * TYPICAL.mixture) / STOICHIOMETRIC;
    let fuel: number;
    if (kind === 'injected') {
      const due = carb!.due + rich * flow;
      fuel = Math.max(0, due);
      carb!.due = due - fuel;
    } else {
      const vacuum = kind === 'vacuum';
      const rests = vacuum ? segment(LEAST_SLIDE) : idles;
      const open = vacuum ? segment(cylinder.slide) : Math.min(1, idles + segment(this.throttle));
      const suction = (gamma / 2) * (flow / (TYPICAL.bore * open)) ** 2;
      // The starting device's share is rich enough to make up for what a dry wall keeps: an estimate.
      const richer = 1 + ((idles - this.facts.idle) / idles) * (1 / (1 - STAYS) - 1);
      fuel = jetPasses(jet) * (open - rests) * main.step(suction) + richer * rich * Math.max(0, flow) * (rests / open);
    }
    film.step(fuel * this.dt, into, runner, this.drying.share);
  }

  /** The share of its mixture that the throat's `suction` draws from the jet; with `carb`, the jet sprays by itself. */
  private lifted({ carb }: Cylinder, suction: number): number {
    if (carb) return 0;
    if (this.facts.throttle.kind === 'injected') return 1;
    return Math.sqrt(Math.max(0, 1 - TYPICAL.fuelLift / Math.max(suction, 1e-9)));
  }

  /** A sample of the inlet as a pipe. The jet stands in the throat, whose stream draws the fuel up to it and through it. */
  private draw(cylinder: Cylinder, inlet: Inlet): void {
    const { kind, bore } = this.facts.throttle;
    const share = Math.min(1, (TYPICAL.bore * this.throttleArea(cylinder)) / ((Math.PI / 4) * bore * bore));
    const rich = TYPICAL.mixture / STOICHIOMETRIC;
    inlet.step(share, (suction) => rich * this.lifted(cylinder, suction));
    if (cylinder.carb && inlet !== this.trunk) {
      const at = Math.max(0, inlet.throttle);
      this.spray(cylinder, inlet.flows[at]!, inlet.cells[at]!);
    }
    if (kind === 'vacuum') this.lift(cylinder, inlet.flows[inlet.throttle]!);
  }

  /** The slide floats on the drop at its own throat. */
  private lift(cylinder: Cylinder, flow: number): void {
    // Where that is more, its chamber empties by its vent and the slide climbs as fast as that lets it; where less, it
    // sinks.
    const speed = flow / (TYPICAL.bore * segment(cylinder.slide));
    const over = (gamma * speed * speed) / 2 - TYPICAL.floats;
    const vent = AIR.sound * Math.sqrt((2 * Math.abs(over)) / gamma) * Math.sign(over);
    cylinder.slide = Math.max(LEAST_SLIDE, Math.min(1, cylinder.slide + (vent * TYPICAL.vent * this.dt) / this.facts.throttle.bore));
  }

  /** Gas between two spaces by a throat of `area`: a port, or a valve, a reed among them. */
  private pass(from: Space, to: Space, area: number, port = false, oneWay = false): void {
    if (area <= 0) return;
    if (from.P < to.P) {
      if (!oneWay) this.pass(to, from, area, port, true);
      return;
    }
    const { T, M } = from;
    const air = from.air / M;
    const fuel = from.fuel / M;
    const C = (port ? portShare(from.P / to.P) : TYPICAL.valve) * area * AIR.sound * Math.sqrt(T) * CHOKED * this.dt;
    const q = Math.min(through(C, criticalRatio(1), from.P, to.P, from.gamma / from.V, to.gamma / to.V), 0.5 * M * T);
    from.lose(q, T);
    to.gain(q, T, air, fuel);
  }

  /** The exhaust valve, between the cylinder and its tube, whose end answers a flow at once with a wave. */
  private exhale(cylinder: Cylinder, open: number): void {
    const { gas, area, stream } = cylinder;
    const w = cylinder.arriving;
    const behind = tubePressure(2 * w);
    const fills = this.twoStroke ? portShare(Math.max(gas.P / behind, behind / gas.P)) : TYPICAL.valve;
    const share = Math.min(0.98, (fills * (Math.PI / 4) * this.valve().diameter ** 2 * open) / area);
    cylinder.leaving = w;
    if (share <= 0) {
      cylinder.flow = 0;
      return;
    }
    const { pocket } = this;
    const each = stream.c * area * this.dt;
    const throat = CHOKED * share * area * this.dt * AIR.sound;
    const out = gas.P >= behind;
    const { train } = cylinder;
    const T = out ? gas.T : (train?.topT(stream.T) ?? stream.T);
    const C = throat * Math.sqrt(T);
    const b = criticalRatio(out ? headIntoTube(share) : headOutOfTube(share));
    const give = gas.gamma / gas.V;
    // The tube's end stands at the pressure its two waves make, and the flow is one of them: a tangent at the flow
    // found, and again. `m` is into the tube.
    let m = cylinder.flow;
    let q = 0;
    for (let round = 0; round < 4; round++) {
      const sum = 2 * w + m;
      const P = tubePressure(sum);
      const rises = (gamma * P) / (1 + ((gamma - 1) / 2) * sum);
      const carries = each * (P + m * rises);
      const slope = Math.max(0, rises / Math.max(1e-12, carries));
      const still = P - slope * each * m * P;
      q = out ? through(C, b, gas.P, still, give, slope) : -through(C, b, still, gas.P, slope, give);
      const moved = (q - each * m * P) / Math.max(1e-12, carries);
      m += moved;
      if (Math.abs(moved) < 1e-6) break;
    }
    cylinder.flow = m;
    cylinder.leaving = w + m;
    if (out) {
      q = Math.min(q, 0.5 * gas.M * T);
      const { air: fresh, fuel: rich } = gas;
      const air = fresh / gas.M;
      const fuel = rich / gas.M;
      gas.lose(q, T);
      if (train) train.push(q, T, air, fuel, pocket);
      else {
        pocket.M += q / T;
        pocket.air += (q / T) * air;
        pocket.fuel += (q / T) * fuel;
      }
      if (T * AIR.kelvin > TYPICAL.lights && this.flashAge === Infinity) this.light(cylinder);
    } else if (train) train.draw(-q, gas, pocket, stream.T);
    else {
      gas.gain(-q, T, pocket.air / pocket.M, pocket.fuel / pocket.M);
      pocket.shed(-q / T);
    }
    stream.gain(q, q / T);
  }

  /** What lies in the pipe meets gas hot enough to light it: it burns, if it is a mixture that burns. */
  private light({ stream, junction }: Cylinder): void {
    const { pocket } = this;
    if (flameSpeed(richness(pocket), stream.T, 1, burnedShare(pocket)) <= 0) return;
    // The flame runs through what the last cylinder let out; what lies further on is past reach.
    const near = Math.min(1, this.swept / pocket.M);
    const air = near * Math.min(pocket.air, pocket.fuel * STOICHIOMETRIC);
    pocket.air -= air;
    pocket.fuel -= air / STOICHIOMETRIC;
    this.flash = ((gamma - 1) / gamma) * HEAT * air;
    this.flashAge = 0;
    this.lit++;
    this.flashAt = junction;
  }

  /** The gas's push on the walls it warms: Woschni's film (bar, m, m/s, K; W/m^2 K). */
  private cool(cylinder: Cylinder, still: boolean): void {
    const { gas, flame } = cylinder;
    const kelvin = gas.T * AIR.kelvin;
    const speed = (this.facts.stroke * this.omega) / Math.PI;
    const stirred = (still ? 2.28 : 6.18) * speed + flame.stir(gas, this.swept);
    const film = 129.8 * (gas.P * 1.01325 * stirred) ** 0.8 * this.bore ** -0.2 * kelvin ** -0.55;
    const walls = 2 * this.piston + Math.PI * this.bore * (gas.V / this.piston);
    const given = film * walls * (this.cylinderWall - kelvin) * this.dt;
    this.heat -= given;
    gas.warm(given / AIR.pressure);
  }

  /** One cylinder's sample, the crank having turned by `turned`. Returns the gas's work on its pistons, J. */
  private turn(cylinder: Cylinder, turned: number): number {
    const { facts } = this;
    const { gas, runner, crankcase, flame } = cylinder;
    const before = cylinder.angle;
    const angle = (cylinder.angle = this.wrap(before + turned));
    const [V, down] = this.volume(angle);
    const grown = V - gas.V;
    const start = gas.P;
    gas.squeeze(V);
    let work = (0.5 * (start + gas.P) - 1) * grown;
    if (crankcase) {
      const P = crankcase.P;
      crankcase.squeeze(crankcase.V - grown);
      work -= (0.5 * (P + crankcase.P) - 1) * grown;
    }

    // Burning.
    const { idle, full, rpm } = facts.spark;
    const over = Math.max(0, Math.min(1, (this.rpm - 1.2 * facts.idleRpm) / (rpm - 1.2 * facts.idleRpm)));
    const spark = this.period - ((idle + (full - idle) * over) * Math.PI) / 180;
    if (before < spark && (angle >= spark || angle < before) && this.sparks && this.state === 'running' && !this.cut) {
      const speed = (facts.stroke * this.omega) / Math.PI;
      // The turbulence goes with the piston's mean speed, its eddies a fifth as tall as the chamber.
      flame.spark(gas, TYPICAL.turbulence * speed, 0.2 * (V / this.piston));
    }
    const middle = this.middle();
    const valve = this.valve();
    const { valves } = cylinder;
    const pushed = this.aperture(angle, middle, valve.open * this.period, down);
    const exhaust = valves ? valves[1].follow(pushed, this.dt) : pushed;
    if (flame.burning) {
      if (exhaust > 0) flame.burning = false;
      else flame.step(gas, this.bore, this.dt);
    }
    if (gas.P > cylinder.peak) cylinder.peak = gas.P;
    if (angle < before) {
      cylinder.lastPeak = cylinder.peak;
      cylinder.peak = 1;
      if (facts.lowCam) this.low = this.rpm < facts.lowCam.rpm + (this.low ? 100 : -100);
    }

    // Breathing, from the throttle to the tube.
    this.breathe(cylinder);
    const inlet = (this.low && facts.lowCam?.inlet) || facts.inlet;
    const inletArea = (Math.PI / 4) * inlet.diameter ** 2;
    const lifted = this.aperture(angle, (inlet.centre * Math.PI) / 180, (inlet.open * Math.PI) / 180, down);
    const opens = valves ? valves[0].follow(lifted, this.dt) : lifted;
    if (crankcase && facts.crankcase) {
      const { open } = facts.crankcase;
      const throttle = (Math.PI / 4) * facts.throttle.bore ** 2;
      if (open === null) {
        if (runner.P > crankcase.P) this.pass(runner, crankcase, throttle);
      } else {
        // The skirt uncovers the inlet as it rises.
        const [, whole] = this.volume(0);
        const [, shut] = this.volume((open * Math.PI) / 360);
        this.pass(runner, crankcase, throttle * Math.max(0, (shut - down) / (shut - whole)), true);
      }
      this.pass(crankcase, gas, inletArea * opens, true);
    } else this.pass(runner, gas, inletArea * opens);
    this.exhale(cylinder, exhaust);
    cylinder.crevice?.step(gas);
    this.cool(cylinder, exhaust === 0 && opens === 0);
    return work * AIR.pressure;
  }

  /** A junction holds nothing: it finds the total pressure H at which what comes in goes out, none faster than sound. */
  private settle(junction: Junction, entering: number): void {
    const { ends } = junction;
    if (entering === 0 && ends.length === 2) {
      // Two ends: what the one gives the other takes, and H drops out of their two laws.
      const forth = ends[0]!.push >= ends[1]!.push ? 0 : 1;
      const from = ends[forth]!;
      const to = ends[1 - forth]!;
      const ratio = from.wide / to.wide;
      const most = Math.min(sonic(from.arriving, 1), sonic(to.arriving, -1) / ratio);
      from.flow = Math.min(most, endFlow(from.push - to.push, 1 + ratio, from.head + ratio * ratio));
      to.flow = -ratio * from.flow;
      return;
    }
    let { H } = junction;
    let low = -Infinity;
    let high = Infinity;
    for (let round = 0; round < 40; round++) {
      // Heat swells gas the less, the more it is pressed.
      const swells = entering === 0 ? 0 : entering / tubePressure(H);
      let left = swells;
      let slope = (gamma * swells) / Math.max(0.1, 1 + ((gamma - 1) / 2) * H);
      for (const end of ends) {
        const d = end.push - H;
        const K = d >= 0 ? end.head : 1;
        const m = Math.max(-sonic(end.arriving, -1), Math.min(sonic(end.arriving, 1), endFlow(d, 1, K)));
        end.flow = m;
        left += end.wide * m;
        slope += end.wide / Math.max(1e-3, 1 + K * Math.abs(m));
      }
      if (left === 0) break;
      if (left > 0) low = H;
      else high = H;
      let next = H + left / slope;
      if (next <= low || next >= high) next = 0.5 * (Math.max(low, H - 1) + Math.min(high, H + 1));
      const moved = Math.abs(next - H);
      H = next;
      if (moved < 1e-9) break;
    }
    junction.H = H;
  }

  /** What the walls' friction takes of what drives a stream of `flow`, which it follows as fast as the eddies turn. */
  private drag(rub: Rub, flow: number, { c, thick }: Stream): number {
    const shear = (TYPICAL.friction / 2) * (flow * c) ** 2;
    rub.slow += Math.min(1, (2 * shear * this.dt) / (EDDIES ** 2 * thick)) * (flow - rub.slow);
    return (rub.head / 2) * rub.slow * Math.abs(rub.slow);
  }

  /** One sample of everything: what is heard. */
  step(): number {
    const { dt, omega } = this;
    this.since += dt;
    const { facts } = this;
    const turned = omega * dt;

    // The crank.
    this.plates += (1 - Math.exp(-dt / DRIVE.clutchSeconds)) * (this.clutch - this.plates);
    const { limiter } = facts;
    this.cutLeft -= dt;
    if (limiter && this.cutLeft <= 0 && this.rpm >= limiter.rpm) this.cutLeft = limiter.cutSeconds;
    this.cut = this.cutLeft > 0;
    for (const cylinder of this.cylinders) cylinder.arriving = cylinder.up.read();
    // A throttle's own share of its bore passes, where `pass` counts a valve's.
    if (this.trunk) this.draw(this.cylinders[0]!, this.trunk);
    else if (this.plenum)
      this.pass(this.outside, this.plenum, (this.throttleArea(this.cylinders[0]!) * TYPICAL.bore) / TYPICAL.valve);
    let work = 0;
    let peak = 0;
    for (const cylinder of this.cylinders) {
      work += this.turn(cylinder, turned);
      peak += cylinder.lastPeak / this.cylinders.length;
    }
    const pin = (omega * facts.stroke) / 2;
    const bars = FRICTION[0] + FRICTION[1] * peak + FRICTION[2] * this.rubs * pin + FRICTION[3] * pin * pin;
    const rubbing = (this.lossScale * bars * 1e5 * this.swept * this.cylinders.length) / (2 * TURN);
    this.gasWork += work;
    this.work += work - rubbing * turned;
    this.heat += rubbing * turned;
    const drag = facts.clutchTorque * this.plates ** DRIVE.clutchPower;
    if (this.held !== null) this.rpm = this.held;
    else if (this.state === 'cranking') {
      this.rpm += (1 - Math.exp(-dt / 0.06)) * (DRIVE.crankRpm - this.rpm);
      if (this.since >= DRIVE.crankSeconds) {
        this.state = 'running';
        this.since = 0;
      }
    } else if (this.state === 'running' && this.since < DRIVE.catchSeconds && this.rpm < DRIVE.crankRpm) this.rpm = DRIVE.crankRpm;
    else {
      // Work over the sample is the change of the crank's energy.
      const lost = (rubbing + drag) * turned;
      this.omega = Math.sqrt(Math.max(0, omega * omega + (2 * (work - lost)) / (facts.inertia * this.weight)));
      if (this.rpm < DRIVE.stallRpm) {
        if (this.state === 'running') this.state = 'stopped';
        this.omega *= 1 - Math.min(1, 20 * dt);
        if (this.rpm < 5) this.omega = 0;
      }
    }

    // The pipe's gas.
    let swelling = 0;
    if (this.flashAge < Infinity) {
      const span = DRIVE.afterfireSeconds * this.rate;
      swelling = (this.flash * (1 - Math.cos((TURN * (this.flashAge + 0.5)) / span))) / span;
      if (++this.flashAge >= span) this.flashAge = Infinity;
    }
    for (let j = 0; j < this.junctions.length; j++) {
      const junction = this.junctions[j]!;
      for (const end of junction.ends) {
        end.arriving = end.read.read();
        end.wide = (end.area * end.stream.c) / junction.ends[0]!.stream.c;
        end.push = 2 * end.arriving - this.drag(end.rub, end.flow, end.stream);
      }
      this.settle(junction, j === this.flashAt && swelling > 0 ? swelling / ((Math.PI / 4) * junction.ends[0]!.stream.c * dt) : 0);
    }
    let heard = 0;
    for (const pipe of this.pipes) {
      if (pipe.to !== null) continue;
      const w = pipe.down.read();
      const { stream } = pipe;
      // The outside pushes back as a mouth's radiation does: one pole at ka = 1, by the bilinear rule, so that what is
      // not radiated comes back whole. P = rest + give m.
      const t = (stream.c * dt) / pipe.diameter;
      const give = 1 / (1 + 2 * t);
      const d = 2 * w - this.drag(pipe.rub, pipe.flow, pipe.stream) - give * pipe.rest;
      const m = Math.max(-sonic(w, -1), Math.min(sonic(w, 1), endFlow(d, 1 + give, d > 0 ? 0 : 1)));
      pipe.flow = m;
      const P = give * (m + pipe.rest);
      pipe.rest = -m + (1 - 2 * t) * P;
      pipe.up.write(w - m);
      stream.moved += Math.abs(m) * stream.c * dt * (Math.PI / 4) * pipe.diameter ** 2;
      // A jet's own noise, by Lighthill's eighth power, its middle at St = 0.2.
      this.seed = xorshift(this.seed);
      const fast = Math.min(1, (TURN * 0.2 * Math.abs(m) * stream.c * dt) / pipe.diameter);
      pipe.noise += fast * (this.seed / 2147483648 - pipe.noise);
      const loud = 4 * Math.sqrt(JET / (2 * TURN)) * m ** 4 * Math.sqrt((3 * (2 - fast)) / Math.max(fast, 1e-6));
      heard += pipe.diameter * (P + loud * pipe.noise);
    }
    for (const cylinder of this.cylinders) cylinder.down.write(cylinder.leaving);
    for (const { ends } of this.junctions) {
      // The volumes that come in, and their mass; what goes out shares both, an afterfire's heat among them.
      let mass = 0;
      let out = 0;
      for (const { write, arriving, flow, area, stream, far } of ends) {
        write.write(arriving - flow);
        const passed = flow * area * (Math.PI / 4) * stream.c * dt;
        if (far) stream.moved += Math.abs(passed);
        if (passed > 0) mass += passed / stream.T;
        else out -= passed;
      }
      for (const { flow, area, stream } of ends) {
        const passed = -flow * area * (Math.PI / 4) * stream.c * dt;
        if (passed > 0) stream.gain(passed, (passed / out) * mass);
      }
    }
    this.warm();
    return heard;
  }

  /** The streams take in what has come, and cool by the walls. */
  private warm(): void {
    const { streams, pocket } = this;
    let held = 0;
    for (const stream of streams) {
      stream.warm();
      if (!(stream instanceof TubeGas)) held += stream.volume / stream.T;
    }
    for (const { stream, junction } of this.cylinders)
      if (stream instanceof TubeGas) stream.fill(pocket, this.junctions[junction]!.ends.find(({ far }) => !far)!.stream.T);
    for (const { line, stream } of this.lines) line.tune(stream.c);
    // Steel warms over seconds: a hundredth of one is no step that could be heard.
    this.sinceWalls += this.dt;
    if (this.sinceWalls > 0.01) {
      this.temper(this.sinceWalls);
      this.sinceWalls = 0;
    }
    // What the tract has no room for goes out of its mouths.
    if (pocket.M > held) pocket.shed(pocket.M - held);
  }
}

/**
 * The pressure where a tube's two waves add to `sum`. The waves are Riemann's invariants: the gas's sound speed is
 * 1 + (gamma - 1) / 2 of their sum and its speed their difference, however strong they are.
 */
export function tubePressure(sum: number): number {
  return Math.max(0.05, 1 + ((gamma - 1) / 2) * sum) ** ((2 * gamma) / (gamma - 1));
}

/**
 * The most that passes the end of a tube where the wave `w` arrives: its own sound speed there, which the flow itself
 * lowers as it leaves (`way` 1) and raises as it enters (-1).
 */
export function sonic(w: number, way: 1 | -1): number {
  const e = (gamma - 1) / 2;
  return Math.max(0, 1 + 2 * e * w) / (1 + way * e);
}

/**
 * A stream spreading from a narrow tube into a wide one drags gas along beyond the step: so much more length (Karal
 * 1953, whose curve is close to a straight line).
 */
export function stepLength(narrow: number, wide: number): number {
  return (4 / (3 * Math.PI)) * narrow * Math.max(0, 1 - (1.25 * narrow) / wide);
}

/** The share of a round bore a slide uncovers, lifted by `h` of the bore. */
export function segment(h: number): number {
  const x = Math.max(0, Math.min(1, h));
  return (Math.acos(1 - 2 * x) - (1 - 2 * x) * 2 * Math.sqrt(x * (1 - x))) / Math.PI;
}
