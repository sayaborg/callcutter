// The call simulator: the chosen bike's engine under two bars, the throttle and the clutch, sounded by the exhaust kernel
// through the pipe that is fitted.
import { CallEngine, type CallEngineFacts } from '../src/call-engine.js';
import type { CycleModel } from '../src/cylinder-cycle.js';
import { EngineChain, engineGain } from '../src/engine-chain.js';
import { ExhaustRenderer, type ExhaustRateDivisor } from '../src/exhaust-rate.js';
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
  readonly redlineRpm: number;
  /** The loudness every pipe's gain is taken from, at each of the kernel's rates: one for the bike, so pipes differ. */
  readonly lufs: readonly number[];
  /** The same, of the reworked sound. */
  readonly newLufs: readonly number[];
  /** The milder exhaust cam below a speed, on an engine that has two. */
  readonly lowCam?: CycleModel['lowCam'];
  readonly pipes: readonly {
    readonly id: string;
    readonly name: string;
    readonly sound: VehicleEngineSound;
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
});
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
  engine!: CallEngine;
  /** The share of real time the sound takes to compute. */
  load = 0;
  private bike!: CallBike;
  private pipe!: CallBike['pipes'][number];
  private divisor: ExhaustRateDivisor = 2;
  private kernel!: ExhaustRenderer;
  private chain!: EngineChain;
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
    const last = this.engine as CallEngine | undefined;
    this.bike = bike;
    this.pipe = bike.pipes[0]!;
    this.engine = new CallEngine(bike.facts);
    if (!last) return;
    const { throttle, clutch, weight, lossScale } = last;
    Object.assign(this.engine, { throttle, clutch, weight, lossScale });
    this.engine.slides = this.rework.slides;
    if (last.state !== 'stopped') this.engine.start();
  }

  private build(): void {
    const { rework, bike } = this;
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
    const { engine } = this;
    if (message.throttle !== undefined) engine.throttle = message.throttle;
    if (message.clutch !== undefined) engine.clutch = message.clutch;
    if (message.weight !== undefined) engine.weight = message.weight;
    if (message.lossScale !== undefined) engine.lossScale = message.lossScale;
    if (message.start) engine.start();
    const pipe = this.bike.pipes.find(({ id }) => id === message.pipe) ?? this.pipe;
    const divisor = message.divisor ?? this.divisor;
    if (pipe !== fitted || divisor !== this.divisor || message.rework) {
      this.rework = message.rework ?? this.rework;
      engine.slides = this.rework.slides;
      this.pipe = pipe;
      this.divisor = divisor;
      this.build();
    }
  }

  /** Fills `out` (any length) with sound, the engine following its bars. */
  process(out: Float32Array): void {
    const { engine, kernel, chain, rate, rpmBlock, openBlock, raw, rework } = this;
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
}
