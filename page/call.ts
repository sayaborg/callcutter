// The call simulator: the chosen bike's engine under two bars, the throttle and the clutch, sounded by the exhaust kernel
// through the pipe that is fitted.
import { CallEngine, type CallEngineFacts } from '../src/call-engine.js';
import type { CycleModel } from '../src/cylinder-cycle.js';
import { EngineChain, engineGain } from '../src/engine-chain.js';
import { ExhaustRenderer, RateRaiser, type ExhaustRateDivisor } from '../src/exhaust-rate.js';
import { GasEngine, type GasEngineFacts } from '../src/gas-engine.js';
import type { VehicleEngineSound } from '../src/vehicle-engine-sound.js';

/** The loudness the bike's loudest pipe is brought to: louder than the free-rev page's -24, for a phone's speaker. */
const DRIVE_LUFS = -14;
/** The engine moves in steps of this many samples. */
const STEP = 16;
/** How long the kernel takes to follow the engine: short, for the engine here moves smoothly by itself. */
const OBSERVATION_SECONDS = 0.004;

/** A bike as the page carries it (`build-call.mjs`). */
export interface CallBike {
  readonly id: string;
  readonly name: string;
  readonly facts: CallEngineFacts;
  /** The same engine as the gas calculation needs it. */
  readonly gas: GasEngineFacts;
  /** And with what was found of it since, for the calculation's last step. */
  readonly laterGas: GasEngineFacts;
  readonly redlineRpm: number;
  /** The loudness every pipe's gain is taken from, at each of the kernel's rates: one for the bike, so pipes differ. */
  readonly lufs: readonly number[];
  /** The same, of the reworked sound. */
  readonly newLufs: readonly number[];
  /** The same, of the gas calculation. */
  readonly gasLufs: readonly number[];
  readonly trainLufs?: readonly number[] | undefined;
  /** The same, with the tubes' walls. */
  readonly wallsLufs?: readonly number[] | undefined;
  /** And with each tube's own temperature. */
  readonly temperaturesLufs?: readonly number[] | undefined;
  /** And with the cylinders' gas taking more heat the hotter it is. */
  readonly heatsLufs?: readonly number[] | undefined;
  /** The milder exhaust cam below a speed, on an engine that has two. */
  readonly lowCam?: CycleModel['lowCam'];
  readonly pipes: readonly {
    readonly id: string;
    readonly name: string;
    readonly sound: VehicleEngineSound;
    /** Where the idle screw stands with this pipe on, for the gas calculation. */
    readonly idle: number;
    /** A two-stroke's pipe as its later calculation takes it: its chamber's cones, and its own idle. */
    readonly train?: { readonly sound: VehicleEngineSound; readonly idle: number } | undefined;
    /** Its idle in the calculation with the tubes' walls. */
    readonly walls?: { readonly idle: number } | undefined;
    readonly temperatures?: { readonly idle: number } | undefined;
    readonly heats?: { readonly idle: number } | undefined;
    /** The headers' lengths before they were corrected, on a pipe where they were. */
    readonly headersBefore?: readonly number[] | undefined;
  }[];
}

/** What was reworked in the sound (2026-12-23), each part on its own switch; all off is the sound before. */
export interface Rework extends Omit<CycleModel, 'lowCam'> {
  /** Fuel the limiter let through burns in the pipe as the firing comes back. */
  readonly limiter: boolean;
  /** The low cam of an engine that has two. */
  readonly cams: boolean;
  /** A vacuum carburettor's slide lags behind the throttle. */
  readonly slides: boolean;
  /** Equal headers on the triples' collectors. */
  readonly headers: boolean;
  /** The whole engine as one calculation of its gas (`GasEngine`), in place of every other part. */
  readonly gas: boolean;
  /** With `gas`, the two-strokes' later calculation: the pipes' gas keeps its order, and the chambers their cones. */
  readonly train: boolean;
  /** With `train`, the tubes' walls: friction, wool round a core, and the added length of a step. */
  readonly walls: boolean;
  /** With `walls`, each tube's gas at its own temperature, and cycles that differ as the eddies a flame meets do. */
  readonly temperatures: boolean;
  /** With `temperatures`, the cylinders' gas takes more heat the hotter it is. */
  readonly heats: boolean;
  /** With `gas`, the valves as masses on springs, which leave their cams where they are turned too fast. */
  readonly springs: boolean;
}
export const REWORKED: Rework = Object.freeze({
  mixture: true,
  timing: true,
  uneven: true,
  heat: true,
  jet: true,
  limiter: true,
  cams: true,
  slides: true,
  port: true,
  headers: true,
  gas: false,
  train: false,
  walls: false,
  temperatures: false,
  heats: false,
  springs: false,
});
/** The engine as one calculation of its gas. */
export const GAS_ENGINE: Rework = Object.freeze({ ...REWORKED, gas: true, springs: true });
export const TRAIN_ENGINE: Rework = Object.freeze({ ...GAS_ENGINE, train: true });
export const WALLS_ENGINE: Rework = Object.freeze({ ...TRAIN_ENGINE, walls: true });
export const TEMPERATURES_ENGINE: Rework = Object.freeze({ ...WALLS_ENGINE, temperatures: true });
export const HEATS_ENGINE: Rework = Object.freeze({ ...TEMPERATURES_ENGINE, heats: true });
/** The sound K preferred to the first (2026-12-23), before the corrections that followed: what the page plays as before. */
export const BEFORE: Rework = Object.freeze({ ...REWORKED, port: false, headers: false });
/** What the limiter leaves in the pipe to burn, of a full charge: an estimate, one cylinder's whole. */
const LIMITER_FUEL = 1;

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
  readonly start?: boolean;
  readonly rework?: Rework;
}

export { CALL_ENGINE } from '../src/call-engine.js';

export class CallSim {
  engine!: CallEngine | GasEngine;
  /** The share of real time the sound takes to compute. */
  load = 0;
  private bike!: CallBike;
  private pipe!: CallBike['pipes'][number];
  private divisor: ExhaustRateDivisor = 2;
  private kernel!: ExhaustRenderer;
  private chain!: EngineChain;
  private raiser!: RateRaiser;
  private raised = 0;
  private rework: Rework = REWORKED;
  private seed = 521288629;
  private readonly rpmBlock = new Float64Array(STEP);
  private readonly openBlock = new Float64Array(STEP);
  private readonly raw = new Float64Array(STEP);

  constructor(
    private readonly bikes: readonly CallBike[],
    private readonly rate: number,
  ) {
    this.mount(bikes[0]!);
    this.build();
  }

  /** Takes a bike in the last one's place, the bars and the tuning as they stand; started, if the last one ran. */
  private mount(bike: CallBike): void {
    this.bike = bike;
    this.pipe = bike.pipes[0]!;
    this.crank();
  }

  /** The engine that turns: the gas's own, or the one whose torque is told it. */
  private crank(): void {
    const { bike } = this;
    const last = this.engine as CallEngine | GasEngine | undefined;
    const train = this.rework.train ? this.pipe.train : undefined;
    const { sound } = train ?? this.pipe;
    const walls = this.rework.walls ? this.pipe.walls : undefined;
    const own = this.rework.temperatures ? this.pipe.temperatures : undefined;
    const heats = this.rework.heats ? this.pipe.heats : undefined;
    const { idle } = heats ?? own ?? walls ?? train ?? this.pipe;
    const steps = { train: train !== undefined, walls: walls !== undefined, temperatures: own !== undefined, eddies: own !== undefined, heats: heats !== undefined, ported: heats !== undefined && bike.laterGas.ported };
    const springsRpm = this.rework.springs ? bike.gas.springsRpm : undefined;
    this.engine = this.rework.gas
      ? new GasEngine(sound, { ...(heats ? bike.laterGas : bike.gas), idle, ...steps, springsRpm }, this.rate / this.divisor)
      : new CallEngine(bike.facts);
    if (this.engine instanceof CallEngine) this.engine.slides = this.rework.slides;
    if (!last) return;
    const { throttle, clutch, weight, lossScale } = last;
    Object.assign(this.engine, { throttle, clutch, weight, lossScale });
    if (last.state !== 'stopped') this.engine.start();
  }

  private build(): void {
    const { rework, bike } = this;
    this.raiser = new RateRaiser(this.divisor);
    this.raised = this.divisor;
    if (rework.gas) {
      // A pipe is bolted on, a rate or a calculation changed: the engine starts anew.
      this.crank();
      const lufs =
        (rework.heats && bike.heatsLufs) ||
        (rework.temperatures && bike.temperaturesLufs) ||
        (rework.walls && bike.wallsLufs) ||
        (rework.train && bike.trainLufs) ||
        bike.gasLufs;
      this.chain = new EngineChain(this.rate, engineGain(DRIVE_LUFS, lufs[Math.log2(this.divisor)]!));
      return;
    }
    if (!(this.engine instanceof CallEngine)) this.crank();
    const lowCam = rework.cams ? bike.lowCam : undefined;
    const { mixture, timing, uneven, heat, jet, port } = rework;
    // With every part off, no model: the sound before, to the last digit.
    const model = mixture || timing || uneven || heat || jet || port || lowCam ? { ...rework, lowCam } : null;
    const { sound, headersBefore } = this.pipe;
    const primaries = sound.exhaust.primaries.map((one, i) => ({ ...one, length: headersBefore?.[i] ?? one.length }));
    const fitted = rework.headers ? sound : { ...sound, exhaust: { ...sound.exhaust, primaries } };
    this.kernel = new ExhaustRenderer(fitted, this.rate, this.divisor, OBSERVATION_SECONDS, model);
    const lufs = mixture ? bike.newLufs : bike.lufs;
    this.chain = new EngineChain(this.rate, engineGain(DRIVE_LUFS, lufs[Math.log2(this.divisor)]!));
  }

  receive(message: CallMessage): void {
    const fitted = this.pipe;
    const bike = this.bikes.find(({ id }) => id === message.bike) ?? this.bike;
    if (bike !== this.bike) this.mount(bike);
    let { engine } = this;
    if (message.throttle !== undefined) engine.throttle = message.throttle;
    if (message.clutch !== undefined) engine.clutch = message.clutch;
    if (message.weight !== undefined) engine.weight = message.weight;
    if (message.lossScale !== undefined) engine.lossScale = message.lossScale;
    const pipe = this.bike.pipes.find(({ id }) => id === message.pipe) ?? this.pipe;
    const divisor = message.divisor ?? this.divisor;
    if (pipe !== fitted || divisor !== this.divisor || message.rework) {
      this.rework = message.rework ?? this.rework;
      if (engine instanceof CallEngine) engine.slides = this.rework.slides;
      this.pipe = pipe;
      this.divisor = divisor;
      this.build();
      engine = this.engine;
    }
    if (message.start) engine.start();
  }

  /** Fills `out` (any length) with sound, the engine following its bars. */
  process(out: Float32Array): void {
    const { engine } = this;
    if (engine instanceof GasEngine) return this.sound(engine, out);
    const { kernel, chain, rate, rpmBlock, openBlock, raw, rework } = this;
    const clock: { now(): number } = (globalThis as { performance?: { now(): number } }).performance ?? Date;
    const started = clock.now();
    for (let at = 0; at < out.length; at += STEP) {
      const n = Math.min(STEP, out.length - at);
      const firing = !engine.cut;
      engine.step(n / rate);
      // The limiter lets fuel through unburned: as the firing comes back, some of it burns in the pipe. Asked for as the
      // cut began, as it was before, the kernel forgot it: with its fuel cut a charge does not burn there either.
      if (rework.limiter ? !firing && !engine.cut && engine.state === 'running' : firing && engine.cut)
        kernel.afterfire(LIMITER_FUEL);
      // With the throttle shut above twice idle, an afterfire once a second on average.
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      if (
        engine.state === 'running' &&
        engine.throttle < 0.02 &&
        engine.rpm > 2 * this.bike.facts.idleRpm &&
        this.seed / 4294967296 < n / rate
      )
        kernel.afterfire();
      rpmBlock.fill(engine.rpm);
      openBlock.fill(rework.mixture ? engine.air : engine.charge);
      kernel.render(raw, 0, n, rpmBlock, openBlock, engine.state === 'running' && !engine.cut);
      // The chain's ceiling is 2 and the output's own is 1: everything plays 6 dB down.
      for (let i = 0; i < n; i++) out[at + i] = 0.5 * chain.process(raw[i]!);
    }
    const spent = (clock.now() - started) / 1000 / (out.length / rate);
    this.load += 0.02 * (spent - this.load);
  }

  /** The same of the gas's engine, which makes its sound and its speed together, a sample at a time. */
  private sound(engine: GasEngine, out: Float32Array): void {
    const { chain, raiser, divisor, rate } = this;
    const clock: { now(): number } = (globalThis as { performance?: { now(): number } }).performance ?? Date;
    const started = clock.now();
    for (let i = 0; i < out.length; i++) {
      if (this.raised === divisor) {
        raiser.push(engine.step());
        this.raised = 0;
      }
      out[i] = 0.5 * chain.process(raiser.ready[this.raised++]!);
    }
    const spent = (clock.now() - started) / 1000 / (out.length / rate);
    this.load += 0.02 * (spent - this.load);
  }
}
