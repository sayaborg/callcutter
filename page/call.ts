// The call simulator: the chosen vehicle's engine under two bars, the throttle and the clutch, heard through the pipe that
// is fitted.
import { Compressor } from '../src/compressor.js';
import { DRIVE, GasEngine, type GasEngineFacts } from '../src/gas-engine.js';
import { Ground } from '../src/ground.js';
import { type RateDivisor, Upsampler } from '../src/upsampler.js';
import type { VehicleEngineSound } from '../src/vehicle-engine-sound.js';
import { WARM } from '../src/warmth.js';

export { DRIVE, WARM };

/**
 * Where the greatest pressure of a pipe stands in the output: 3 dB below its top, for the echo's sake.
 */
const LOUDEST = 0.7;
/** How far the compressor narrows the strong and the weak, in dB, for K, who could not hear the idles: the game's own 2. */
export const RATIO = 2;

/** A bike as the page carries it (`build-call.mjs`). */
export interface CallBike {
  readonly id: string;
  readonly name: string;
  /** Its engine; where the idle screw stands and how hot the tubes are is each pipe's own. */
  readonly facts: Omit<GasEngineFacts, 'idle' | 'walls'>;
  readonly pipes: readonly {
    readonly id: string;
    readonly name: string;
    readonly sound: VehicleEngineSound;
    readonly idle: number;
    readonly walls: readonly number[];
    /** The greatest pressure it gives in a call. */
    readonly peak: number;
  }[];
}

/** What the page sends: any of these. */
export interface CallMessage {
  readonly throttle?: number;
  readonly clutch?: number;
  /** Changing the bike fits the first of its pipes, unless `pipe` names another. */
  readonly bike?: string;
  readonly pipe?: string;
  readonly divisor?: RateDivisor;
  readonly weight?: number;
  readonly lossScale?: number;
  /** How loud the starter and the kick are, of what is calculated. */
  readonly startsLoud?: number;
  /** The compressor's: 1 is none. */
  readonly ratio?: number;
  /** The key: off, the engine dies. */
  readonly key?: boolean;
  /** The electric starter's button, as long as it is held. */
  readonly starter?: boolean;
  /** One stroke of the kick, by how hard the foot is, 0 to 1. */
  readonly kick?: number;
  /** 0 is neutral. */
  readonly gear?: number;
  /** Turns the key and holds the starter's button until the engine runs. */
  readonly start?: boolean;
  /** Stops the engine for so many minutes: without end for a cold one, its starting device pulled. */
  readonly stood?: number;
  /** The starting device's lever, 0 to 1; from then on the page's rider leaves it alone. */
  readonly choke?: number;
  /** How many times too fast a cold engine warms. */
  readonly rush?: number;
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
  private divisor: RateDivisor = 2;
  private upsampler!: Upsampler;
  private raised = 0;
  private readonly ground: Ground;
  private readonly compressor: Compressor;
  private stood = 0;
  private rush = 20;
  private ridden = true;
  private seconds = 0;

  constructor(
    private readonly bikes: readonly CallBike[],
    private readonly rate: number,
  ) {
    this.ground = new Ground(rate);
    this.compressor = new Compressor(rate, RATIO);
    this.bike = bikes[0]!;
    this.pipe = this.bike.pipes[0]!;
    this.build();
  }

  /** Bolts the pipe on, the bars, the key and the tuning as they stand; the engine starts anew if `runs`. */
  private build(runs = false): void {
    const { bike, pipe, divisor, rate, stood } = this;
    const last = this.engine as GasEngine | undefined;
    const { sound, idle, walls } = pipe;
    this.engine = new GasEngine(sound, { ...bike.facts, stood, idle, walls }, rate / divisor);
    this.engine.rush = this.rush;
    // Within the hour it starts without the lever.
    this.engine.choke = stood > 60 ? 1 : 0;
    this.ridden = stood > 60;
    this.seconds = 0;
    this.upsampler = new Upsampler(divisor);
    this.raised = divisor;
    if (!last) return;
    const { throttle, clutch, key, gear, weight, lossScale, startsLoud } = last;
    Object.assign(this.engine, { throttle, clutch, key, gear, weight, lossScale, startsLoud });
    if (runs) this.engine.start();
  }

  /** What the page shows. */
  get shown(): { rpm: number; state: GasEngine['state']; key: boolean; load: number; warmth: number | null; choke: number } {
    const { engine, load } = this;
    const { rpm, state, key, warmth, choke } = engine;
    return { rpm, state, key, load, warmth: warmth && warmth.kelvin, choke };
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
    if (pipe !== this.pipe || divisor !== this.divisor) {
      const runs = this.engine.state !== 'stopped';
      Object.assign(this, { bike, pipe, divisor, stood: runs ? 0 : this.stood });
      this.build(runs);
    }
    const { engine } = this;
    if (message.throttle !== undefined) engine.throttle = message.throttle;
    if (message.clutch !== undefined) engine.clutch = message.clutch;
    if (message.weight !== undefined) engine.weight = message.weight;
    if (message.ratio !== undefined) this.compressor.ratio = message.ratio;
    if (message.startsLoud !== undefined) engine.startsLoud = message.startsLoud;
    if (message.lossScale !== undefined) engine.lossScale = message.lossScale;
    if (message.rush !== undefined) this.rush = engine.rush = message.rush;
    if (message.choke !== undefined) {
      engine.choke = message.choke;
      this.ridden = false;
    }
    if (message.stood !== undefined) {
      this.stood = message.stood;
      this.build();
    }
    if (message.key !== undefined) this.engine.key = message.key;
    if (message.gear !== undefined) this.engine.gear = message.gear;
    if (message.starter !== undefined) this.engine.starter = message.starter;
    if (message.kick) this.engine.kick(message.kick);
    // Without `stood`, an engine that stalled is started again as warm as it was.
    if (message.start) {
      this.engine.key = true;
      this.engine.start();
    }
  }

  /** Fills `out` (any length) with sound, the engine following its bars. */
  process(out: Float32Array): void {
    const { engine, upsampler, ground, compressor, divisor, rate } = this;
    const { peak } = this.pipe;
    const clock: { now(): number } = (globalThis as { performance?: { now(): number } }).performance ?? Date;
    const started = clock.now();
    for (let i = 0; i < out.length; i++) {
      if (this.raised === divisor) {
        upsampler.push(engine.step());
        this.raised = 0;
      }
      out[i] = LOUDEST * compressor.process(ground.process(upsampler.ready[this.raised++]!) / peak);
    }
    this.ride(out.length / rate);
    const spent = (clock.now() - started) / 1000 / (out.length / rate);
    this.load += 0.02 * (spent - this.load);
  }
}
