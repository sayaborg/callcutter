import { EXHAUST_LISTENING, xorshift } from './exhaust-waveguide.js';
import { burnedShare, Flame, flameSpeed, HEAT, richness, STOICHIOMETRIC } from './flame.js';
import { AIR, CHOKED, criticalRatio, endFlow, headIntoTube, headOutOfTube, Space, through } from './gas-law.js';
import { GasTrain } from './gas-train.js';
import { GasLine } from './gas-line.js';
import { camLift, CamValve } from './cam-valve.js';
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
  };
  /** One throttle for every cylinder, into a plenum of `volume`; from there each breathes by a runner of its own. */
  readonly manifold?: { readonly volume: number; readonly diameter: number } | undefined;
  /** The middle of a four-stroke's exhaust opening, degrees after the firing top, where it is known. */
  readonly exhaustCentre?: number | undefined;
  /** How far the idle screw holds the throttle open, of its whole area. */
  readonly idle: number;
  /** Degrees before the top: at idle, and from `rpm` on. */
  readonly spark: { readonly idle: number; readonly full: number; readonly rpm: number };
  readonly limiter?: { readonly rpm: number; readonly cutSeconds: number } | undefined;
  /** The gas in the first tube keeps its order (`GasTrain`), and a cylinder's gas is wholly mixed at every moment. */
  readonly train?: boolean | undefined;
  /** The walls rub the stream, wool is a layer round its core (`WoolTube`), and a step has its added length. */
  readonly walls?: boolean | undefined;
  /** Cycles differ as the eddies a flame meets do, in place of K's 3 % by ear. */
  readonly eddies?: boolean | undefined;
  /** Each tube's gas has its own temperature, instead of one for the whole exhaust. */
  readonly temperatures?: boolean | undefined;
  /** The cylinders' gas takes more heat the hotter it is (`RealSpace`), instead of one gamma throughout. */
  readonly heats?: boolean | undefined;
  /** A two-stroke's ports pass gas as sharp-edged holes do. */
  readonly ported?: boolean | undefined;
  /** The red line, by which a four-stroke's valve springs were picked; without it no valve ever leaves its cam. */
  readonly springsRpm?: number | undefined;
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
  pipeWall: 573,
  /**
   * The turbulence's speed near the top, over the piston's mean: the one that makes the HAWK II's published full
   * advance, 43 degrees, its best. Set by that one figure; the torques then come out as they come.
   */
  turbulence: 1.1,
  /** Scavenging: Benson and Brandham's two stages (1969), the first until this share of the cylinder is fresh. */
  displaces: 0.4,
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
/** Sutherland's viscosity over the density at the outside's pressure, m^2/s; `T` over the outside's. */
export const viscosity = (T: number): number => {
  const kelvin = T * AIR.kelvin;
  return (1.716e-5 * (kelvin / 273) ** 1.5 * (273 + 111) * T) / ((kelvin + 111) * AIR.density);
};
/** Lighthill's constant of a jet's noise: the power it radiates over rho U^8 D^2 / c^5. */
const JET = 6e-5;

/** The clutch and the starter, how they feel under the bars. */
export const DRIVE = Object.freeze({
  clutchPower: 1.7,
  clutchSeconds: 0.02,
  crankRpm: 320,
  crankSeconds: 0.45,
  catchSeconds: 0.6,
  stallRpm: 250,
});
/** A vacuum slide at rest leaves this much of its bore's height open. */
const LEAST_SLIDE = 0.1;
const RADIANS = Math.PI / 30;
const TURN = 2 * Math.PI;
const { gamma } = AIR;

/**
 * A stretch of the exhaust stirred to one temperature: a tube's gas, or the whole exhaust's. Its pressure stays about the
 * outside's, so what comes in hot pushes out as much volume.
 */
class Stream {
  /** Over the outside's temperature. */
  T = 573 / AIR.kelvin;
  /** The speed of sound, and the viscosity over the density. */
  c = Math.sqrt(gamma * 287 * 573);
  thick = viscosity(this.T);
  /** Come in since the last `warm`: enthalpy and mass; and the volume that has moved along the walls. */
  enthalpy = 0;
  mass = 0;
  moved = 0;

  /** `wet` is the walls' area over the cross-section, times Stanton's number. */
  constructor(
    readonly volume: number,
    private readonly wet: number,
  ) {}

  gain(q: number, m: number): void {
    this.enthalpy += q;
    this.mass += m;
  }

  /** Takes in what has come, and cools by the walls as a rough pipe's flow does. */
  warm(): void {
    this.T += ((this.enthalpy - this.mass * this.T) * this.T) / this.volume;
    this.T += Math.min(1, (this.moved * this.wet) / this.volume) * (TYPICAL.pipeWall / AIR.kelvin - this.T);
    this.T = Math.max(1, Math.min(6, this.T));
    this.c = AIR.sound * Math.sqrt(this.T);
    this.thick = viscosity(this.T);
    this.enthalpy = this.mass = this.moved = 0;
  }
}

interface Cylinder {
  readonly gas: Space;
  readonly runner: Space;
  readonly flame: Flame;
  /** Crank radians this cylinder is ahead of the engine. */
  readonly offset: number;
  readonly down: Line;
  readonly up: Line;
  readonly stream: Stream;
  readonly area: number;
  readonly junction: number;
  readonly crankcase: Space | null;
  readonly train: GasTrain | null;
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
  /** The volume that has come out of the tube since the last `warm`. */
  passed: number;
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
  weight = 2;
  lossScale = 1;
  state: 'stopped' | 'cranking' | 'running' = 'stopped';
  cut = false;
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
  /** The exhaust's gas: each tube's, or one for all. */
  private readonly streams: Stream[] = [];
  private n = 0;
  /** What lies unburned in the pipe, and the burning of it. */
  readonly pocket: Space;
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
    const { primaries, pipes } = sound.exhaust;
    const tubes = [...primaries.map((one) => ({ ...one, from: null, wool: undefined })), ...pipes];
    const { walls } = facts;
    const volume = tubes.reduce((sum, { length, diameter }) => sum + (Math.PI / 4) * diameter ** 2 * length, 0);
    // Reynolds: heat and momentum reach a wall by the same eddies, St = f / 2.
    const surface = tubes.reduce((sum, { length, diameter }) => sum + Math.PI * diameter * length, 0);
    const mouths = pipes.reduce((sum, { to, diameter }) => (to === null ? sum + (Math.PI / 4) * diameter ** 2 : sum), 0);
    if (!facts.temperatures) this.streams.push(new Stream(volume, ((TYPICAL.friction / 2) * surface) / mouths));
    // A stream spreading from a narrow tube into a wide one drags gas along beyond the step: so much more length
    // (Karal 1953, whose curve is close to a straight line).
    const added = (at: number | null, diameter: number) => {
      if (!walls || at === null) return 0;
      const wide = Math.max(...tubes.filter(({ from, to }) => from === at || to === at).map((one) => one.diameter));
      return (4 / (3 * Math.PI)) * diameter * Math.max(0, 1 - (1.25 * diameter) / wide);
    };
    const lines = (tube: { length: number; diameter: number; from?: number | null; to: number | null; wool?: number | undefined }) => {
      const { diameter, wool } = tube;
      const length = tube.length + added(tube.from ?? null, diameter) + added(tube.to, diameter);
      const line = () => new GasLine({ length, diameter, wool }, rate);
      const made = walls && wool ? new WoolTube({ length, diameter, wool }, rate) : { down: line(), up: line() };
      if (facts.temperatures) {
        const wide = wool && walls ? diameter - 2 * wool : diameter;
        const wet = (2 * TYPICAL.friction * tube.length) / wide;
        this.streams.push(new Stream((Math.PI / 4) * wide ** 2 * tube.length, wet));
      }
      const stream = this.streams.at(-1)!;
      this.lines.push({ line: made.down, stream }, { line: made.up, stream });
      return { ...made, stream };
    };
    /** The friction of `share` of a tube. */
    const rub = ({ length, diameter }: { length: number; diameter: number }, share: number): Rub => ({
      head: walls ? (4 * TYPICAL.friction * length * share) / diameter : 0,
      slow: 0,
    });
    const meet = (at: number, diameter: number, stream: Stream, read: Line, write: Line, rub: Rub, far = true) => {
      while (this.junctions.length <= at) this.junctions.push({ ends: [], H: 0 });
      const area = diameter ** 2;
      this.junctions[at]!.ends.push({ area, stream, far, wide: area, passed: 0, read, write, head: 0, rub, arriving: 0, push: 0, flow: 0 });
    };
    // Primed, as a choke or a few kicks leave it.
    const primed = TYPICAL.mixture / STOICHIOMETRIC;
    const opens = this.middle() - (this.valve().open * this.period) / 2;
    this.cylinders = primaries.map((primary, i) => {
      const { down, up, stream } = lines(primary);
      meet(primary.to, primary.diameter, stream, down, up, rub(primary, 1));
      const offset = opens - sound.firingPhases[i]! * this.period;
      const angle = this.wrap(offset);
      const [V] = this.volume(angle);
      const { crankcase } = facts;
      return {
        gas: facts.heats ? new RealSpace(V) : new Space(V),
        runner: new Space((Math.PI / 4) * (facts.manifold?.diameter ?? facts.throttle.bore) ** 2 * TYPICAL.runner, primed),
        flame: new Flame(facts.eddies ? () => (this.seed = xorshift(this.seed)) / 2147483648 : null),
        offset,
        down,
        up,
        stream,
        area: (Math.PI / 4) * primary.diameter ** 2,
        junction: primary.to,
        crankcase: crankcase ? new Space(this.swept / (crankcase.compression - 1) + this.swept - (V - this.clearance), primed) : null,
        train: facts.train ? new GasTrain((Math.PI / 4) * primary.diameter ** 2 * primary.length) : null,
        valves:
          facts.springsRpm && !this.twoStroke
            ? [
                new CamValve(facts.springsRpm * RADIANS, (facts.inlet.open * Math.PI) / 180),
                new CamValve(facts.springsRpm * RADIANS, sound.exhaust.valve.open * this.period),
              ]
            : null,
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
      const diameter = pipe.diameter - (walls && pipe.wool ? 2 * pipe.wool : 0);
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

  /** The throat between the outside and a runner, m^2. */
  private throttleArea(cylinder: Cylinder): number {
    const { idle } = this.facts;
    const { kind, bore } = this.facts.throttle;
    const whole = (Math.PI / 4) * bore * bore;
    if (kind === 'slide') return whole * Math.min(1, idle + segment(this.throttle));
    // A butterfly standing 10 degrees off square when shut.
    const shut = Math.PI / 18;
    const turned = shut + this.throttle * (Math.PI / 2 - shut);
    const plate = whole * Math.min(1, idle + 1 - Math.cos(turned) / Math.cos(shut));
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
    if (q < 0) {
      if (plenum) plenum.gain(-q, T, runner.air / runner.M, runner.fuel / runner.M);
      runner.lose(-q, T);
      return;
    }
    // The jet stands in the throat, whose stream draws the fuel up to it and through it, both by Bernoulli.
    const suction = (gamma / 2) * (cylinder.column / share) ** 2;
    const lifted = kind === 'injected' ? 1 : Math.sqrt(Math.max(0, 1 - TYPICAL.fuelLift / Math.max(suction, 1e-9)));
    const air = from.air / from.M;
    const fuel = Math.max(from.fuel / from.M, (air * TYPICAL.mixture * lifted) / STOICHIOMETRIC);
    const all = 1 + fuel - from.fuel / from.M;
    runner.gain(q, from.T, air / all, fuel / all);
    if (plenum) plenum.lose(q, from.T);
    if (kind === 'vacuum') {
      // The slide floats on the drop at its own throat. Where that is more, its chamber empties by its vent and the
      // slide climbs as fast as that lets it; where less, it sinks.
      const speed = cylinder.column / (TYPICAL.bore * segment(cylinder.slide));
      const over = (gamma * speed * speed) / 2 - TYPICAL.floats;
      const vent = AIR.sound * Math.sqrt((2 * Math.abs(over)) / gamma) * Math.sign(over);
      cylinder.slide = Math.max(LEAST_SLIDE, Math.min(1, cylinder.slide + (vent * TYPICAL.vent * this.dt) / bore));
    }
  }

  /** Gas between two spaces by a throat of `area`. */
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
    const fills = this.facts.ported ? portShare(Math.max(gas.P / behind, behind / gas.P)) : TYPICAL.valve;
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
      // Fresh gas drives the burned before it till it fills this much of the cylinder; from then on they mix.
      const ahead = this.twoStroke && !train && gas.air + gas.fuel < TYPICAL.displaces * gas.M;
      const air = ahead ? 0 : fresh / gas.M;
      const fuel = ahead ? 0 : rich / gas.M;
      gas.lose(q, T);
      if (ahead) [gas.air, gas.fuel] = [fresh, rich];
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
    gas.warm((film * walls * (TYPICAL.cylinderWall - kelvin) * this.dt) / AIR.pressure);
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
      this.seed = xorshift(this.seed);
      const speed = (facts.stroke * this.omega) / Math.PI;
      // The turbulence goes with the piston's mean speed, its eddies a fifth as tall as the chamber; no two cycles' are
      // alike (K's value, by ear).
      const varied = facts.eddies ? 1 : 1 + EXHAUST_LISTENING.chargeVariation * (this.seed / 2147483648);
      flame.spark(gas, TYPICAL.turbulence * speed * varied, 0.2 * (V / this.piston));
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
        this.pass(runner, crankcase, throttle * Math.max(0, (shut - down) / (shut - whole)), facts.ported);
      }
      this.pass(crankcase, gas, inletArea * opens, facts.ported);
    } else this.pass(runner, gas, inletArea * opens);
    this.exhale(cylinder, exhaust);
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
    if (rub.head === 0) return 0;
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
    if (this.plenum)
      this.pass(this.outside, this.plenum, (this.throttleArea(this.cylinders[0]!) * TYPICAL.bore) / TYPICAL.valve);
    let work = 0;
    let peak = 0;
    for (const cylinder of this.cylinders) {
      work += this.turn(cylinder, turned);
      peak += cylinder.lastPeak / this.cylinders.length;
    }
    const pin = (omega * facts.stroke) / 2;
    const bars = FRICTION[0] + FRICTION[1] * peak + FRICTION[2] * pin + FRICTION[3] * pin * pin;
    const rubbing = (this.lossScale * bars * 1e5 * this.swept * this.cylinders.length) / (2 * TURN);
    this.gasWork += work;
    this.work += work - rubbing * turned;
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
      const span = EXHAUST_LISTENING.afterfireSeconds * this.rate;
      swelling = (this.flash * (1 - Math.cos((TURN * (this.flashAge + 0.5)) / span))) / span;
      if (++this.flashAge >= span) this.flashAge = Infinity;
    }
    for (let j = 0; j < this.junctions.length; j++) {
      const junction = this.junctions[j]!;
      for (const end of junction.ends) {
        end.arriving = end.read.read();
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
    for (const { ends } of this.junctions)
      for (const end of ends) {
        end.write.write(end.arriving - end.flow);
        end.passed += end.flow * end.area * (Math.PI / 4) * end.stream.c * dt;
      }
    if (++this.n % 16 === 0) this.warm();
    return heard;
  }

  /** The streams' heat: what tubes pass on to each other where they meet, and the walls. */
  private warm(): void {
    const { streams, pocket } = this;
    if (streams.length > 1)
      for (const { ends } of this.junctions) {
        // What comes in, and its mass; what goes out shares both, an afterfire's heat among them.
        let mass = 0;
        let out = 0;
        for (const { passed, stream, far } of ends) {
          if (far) stream.moved += Math.abs(passed);
          if (passed > 0) mass += passed / stream.T;
          else out -= passed;
        }
        for (const end of ends) {
          if (end.passed < 0) end.stream.gain(-end.passed, (-end.passed / out) * mass);
          end.passed = 0;
        }
      }
    let held = 0;
    for (const stream of streams) {
      stream.warm();
      held += stream.volume / stream.T;
    }
    for (const { line, stream } of this.lines) line.tune(stream.c);
    for (const { ends } of this.junctions) for (const end of ends) end.wide = (end.area * end.stream.c) / ends[0]!.stream.c;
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

/** The share of a round bore a slide uncovers, lifted by `h` of the bore. */
export function segment(h: number): number {
  const x = Math.max(0, Math.min(1, h));
  return (Math.acos(1 - 2 * x) - (1 - 2 * x) * 2 * Math.sqrt(x * (1 - x))) / Math.PI;
}
