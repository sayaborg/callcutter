// The call simulator: the chosen vehicle's engine under two bars, the throttle and the clutch, heard through the pipe that
// is fitted.
import { EngineChain, engineGain } from '../src/engine-chain.js';
import { RateRaiser, type ExhaustRateDivisor } from '../src/exhaust-rate.js';
import { DRIVE, GasEngine, type GasEngineFacts } from '../src/gas-engine.js';
import { Ground } from '../src/ground.js';
import type { VehicleEngineSound } from '../src/vehicle-engine-sound.js';
import { VERSIONS } from '../src/versions.js';
import { WARM } from '../src/warmth.js';

export { DRIVE, WARM };

/** The loudness the bike's loudest pipe is brought to: louder than the free-rev page's -24, for a phone's speaker. */
const DRIVE_LUFS = -14;
/** Where the greatest pressure of a pipe stands in the output when the sound is left plain. */
const LOUDEST = 0.7;

/** A bike as the page carries it (`build-call.mjs`). */
export interface CallBike {
  readonly id: string;
  readonly name: string;
  /** Its engine; `idle`, the idle screw, is each pipe's own. */
  readonly facts: Omit<GasEngineFacts, 'idle'>;
  /**
   * By version, `''` the standard: the loudness every pipe's gain is taken from, at each of the engine's rates. One for the
   * bike, so pipes differ.
   */
  readonly lufs: Readonly<Record<string, readonly number[]>>;
  readonly pipes: readonly {
    readonly id: string;
    readonly name: string;
    readonly sound: VehicleEngineSound;
    /** By version, where the idle screw stands with this pipe on. */
    readonly idle: Readonly<Record<string, number>>;
    /** The greatest pressure it gives in a call. */
    readonly peak: number;
    /** How hot its tubes are where the version reckons it, K. */
    readonly walls: readonly number[];
  }[];
}

/** What the page sends: any of these. */
export interface CallMessage {
  readonly throttle?: number;
  readonly clutch?: number;
  /** Changing the bike fits the first of its pipes, unless `pipe` names another. */
  readonly bike?: string;
  readonly pipe?: string;
  readonly divisor?: ExhaustRateDivisor;
  readonly weight?: number;
  readonly lossScale?: number;
  /** One of `VERSIONS`. */
  readonly version?: string;
  readonly start?: boolean;
  /** With `start`: the minutes the engine has stood, without end for a cold one, its starting device pulled. */
  readonly stood?: number;
  /** The starting device's lever, 0 to 1; from then on the page's rider leaves it alone. */
  readonly choke?: number;
  /** How many times too fast a cold engine warms. */
  readonly rush?: number;
  /** Whether the road's echo is heard. */
  readonly road?: boolean;
  /** Whether the sound keeps its own strong and weak, with no compressor and no clip. */
  readonly plain?: boolean;
}

/**
 * The page's rider lets the lever half back 25 seconds after a cold start (Yamaha's manual for the XJR400: 20 to 30) and home
 * at 60 degrees, an estimate for its "once warm". Where the warming is hurried the 25 seconds are too, but 5 are always heard.
 */
const HALF = { seconds: 25, heard: 5 };
const HOME = 333;

export class CallSim {
  engine!: GasEngine;
  /** The share of real time the sound takes to compute. */
  load = 0;
  private bike: CallBike;
  private pipe: CallBike['pipes'][number];
  private divisor: ExhaustRateDivisor = 2;
  private version = '';
  private chain!: EngineChain;
  private raiser!: RateRaiser;
  private raised = 0;
  private road = false;
  private plain = false;
  private readonly ground: Ground;
  private stood = 0;
  private rush = 20;
  private ridden = true;
  private seconds = 0;

  constructor(
    private readonly bikes: readonly CallBike[],
    private readonly rate: number,
  ) {
    this.ground = new Ground(rate);
    this.bike = bikes[0]!;
    this.pipe = this.bike.pipes[0]!;
    this.build();
  }

  /** Bolts the pipe on: the engine starts anew, if the last one ran, the bars and the tuning as they stand. */
  private build(): void {
    const { bike, pipe, divisor, rate, version } = this;
    const last = this.engine as GasEngine | undefined;
    const { stood } = this;
    const facts = { ...bike.facts, stood, trials: VERSIONS[version], idle: pipe.idle[version]!, walls: pipe.walls };
    this.engine = new GasEngine(pipe.sound, facts, rate / divisor);
    this.engine.rush = this.rush;
    // Within the hour it starts without the lever.
    this.engine.choke = stood > 60 ? 1 : 0;
    this.ridden = stood > 60;
    this.seconds = 0;
    this.raiser = new RateRaiser(divisor);
    this.raised = divisor;
    this.chain = new EngineChain(rate, engineGain(DRIVE_LUFS, bike.lufs[version]![Math.log2(divisor)]!));
    if (!last) return;
    const { throttle, clutch, weight, lossScale } = last;
    Object.assign(this.engine, { throttle, clutch, weight, lossScale });
    if (last.state !== 'stopped') this.engine.start();
  }

  /** What the page shows. */
  get shown(): { rpm: number; state: GasEngine['state']; load: number; warmth: number | null; choke: number } {
    const { engine, load } = this;
    const { rpm, state, warmth, choke } = engine;
    return { rpm, state, load, warmth: warmth && warmth.kelvin, choke };
  }

  /** The rider's hand on the lever, `passed` seconds on; an injected engine needs none. */
  private ride(passed: number): void {
    const { engine, ridden, rush } = this;
    const { warmth } = engine;
    if (!warmth || !ridden || engine.state !== 'running' || this.bike.facts.throttle.kind === 'injected') return;
    this.seconds += passed;
    if (warmth.kelvin >= HOME) engine.choke = 0;
    else if (this.seconds >= Math.max(HALF.heard, HALF.seconds / rush)) engine.choke = 0.5;
  }

  receive(message: CallMessage): void {
    const bike = this.bikes.find(({ id }) => id === message.bike) ?? this.bike;
    const pipe = bike.pipes.find(({ id }) => id === message.pipe) ?? (bike === this.bike ? this.pipe : bike.pipes[0]!);
    const divisor = message.divisor ?? this.divisor;
    const version = message.version ?? this.version;
    if (pipe !== this.pipe || divisor !== this.divisor || version !== this.version) {
      Object.assign(this, { bike, pipe, divisor, version, stood: 0 });
      this.build();
    }
    const { engine } = this;
    if (message.throttle !== undefined) engine.throttle = message.throttle;
    if (message.clutch !== undefined) engine.clutch = message.clutch;
    if (message.weight !== undefined) engine.weight = message.weight;
    if (message.lossScale !== undefined) engine.lossScale = message.lossScale;
    if (message.rush !== undefined) this.rush = engine.rush = message.rush;
    if (message.road !== undefined) this.road = message.road;
    if (message.plain !== undefined) this.plain = message.plain;
    if (message.choke !== undefined) {
      engine.choke = message.choke;
      this.ridden = false;
    }
    if (message.start) {
      // Without `stood`, an engine that stalled is started again as warm as it was.
      if (message.stood) {
        this.stood = message.stood;
        engine.state = 'stopped';
        this.build();
      }
      this.engine.start();
    }
  }

  /** Fills `out` (any length) with sound, the engine following its bars. */
  process(out: Float32Array): void {
    const { engine, chain, raiser, divisor, rate } = this;
    const clock: { now(): number } = (globalThis as { performance?: { now(): number } }).performance ?? Date;
    const started = clock.now();
    for (let i = 0; i < out.length; i++) {
      if (this.raised === divisor) {
        raiser.push(engine.step());
        this.raised = 0;
      }
      // The chain's ceiling is 2 and the output's own is 1: everything plays 6 dB down.
      const heard = raiser.ready[this.raised++]!;
      const echoed = this.ground.process(heard);
      const sound = this.road ? echoed : heard;
      // Plain, the level is the recordist's: the loudest this pipe gets lies 3 dB below the output's top, for the echo's sake.
      out[i] = this.plain ? (LOUDEST * sound) / this.pipe.peak : 0.5 * chain.process(sound);
    }
    this.ride(out.length / rate);
    const spent = (clock.now() - started) / 1000 / (out.length / rate);
    this.load += 0.02 * (spent - this.load);
  }
}
