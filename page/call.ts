// The call simulator: the chosen vehicle's engine under two bars, the throttle and the clutch, heard through the pipe that
// is fitted.
import { EngineChain, engineGain } from '../src/engine-chain.js';
import { RateRaiser, type ExhaustRateDivisor } from '../src/exhaust-rate.js';
import { DRIVE, GasEngine, type GasEngineFacts } from '../src/gas-engine.js';
import type { VehicleEngineSound } from '../src/vehicle-engine-sound.js';

export { DRIVE };

/** The loudness the bike's loudest pipe is brought to: louder than the free-rev page's -24, for a phone's speaker. */
const DRIVE_LUFS = -14;

/** A bike as the page carries it (`build-call.mjs`). */
export interface CallBike {
  readonly id: string;
  readonly name: string;
  /** Its engine; `idle`, the idle screw, is each pipe's own. */
  readonly facts: Omit<GasEngineFacts, 'idle'>;
  /** The loudness every pipe's gain is taken from, at each of the engine's rates: one for the bike, so pipes differ. */
  readonly lufs: readonly number[];
  /** The same, of the next version. */
  readonly nextLufs: readonly number[];
  readonly pipes: readonly {
    readonly id: string;
    readonly name: string;
    readonly sound: VehicleEngineSound;
    /** Where the idle screw stands with this pipe on; and in the next version. */
    readonly idle: number;
    readonly nextIdle: number;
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
  /** The version K has yet to judge, in place of the standard; and whether its inlets are heard. */
  readonly next?: boolean;
  readonly inletHeard?: boolean;
  readonly start?: boolean;
}

export class CallSim {
  engine!: GasEngine;
  /** The share of real time the sound takes to compute. */
  load = 0;
  private bike: CallBike;
  private pipe: CallBike['pipes'][number];
  private divisor: ExhaustRateDivisor = 2;
  private next = false;
  private chain!: EngineChain;
  private raiser!: RateRaiser;
  private raised = 0;

  constructor(
    private readonly bikes: readonly CallBike[],
    private readonly rate: number,
  ) {
    this.bike = bikes[0]!;
    this.pipe = this.bike.pipes[0]!;
    this.build();
  }

  /** Bolts the pipe on: the engine starts anew, if the last one ran, the bars and the tuning as they stand. */
  private build(): void {
    const { bike, pipe, divisor, rate, next } = this;
    const last = this.engine as GasEngine | undefined;
    this.engine = new GasEngine(pipe.sound, { ...bike.facts, next, idle: next ? pipe.nextIdle : pipe.idle }, rate / divisor);
    this.raiser = new RateRaiser(divisor);
    this.raised = divisor;
    this.chain = new EngineChain(rate, engineGain(DRIVE_LUFS, (next ? bike.nextLufs : bike.lufs)[Math.log2(divisor)]!));
    if (!last) return;
    const { throttle, clutch, weight, lossScale, inletHeard } = last;
    Object.assign(this.engine, { throttle, clutch, weight, lossScale, inletHeard });
    if (last.state !== 'stopped') this.engine.start();
  }

  receive(message: CallMessage): void {
    const bike = this.bikes.find(({ id }) => id === message.bike) ?? this.bike;
    const pipe = bike.pipes.find(({ id }) => id === message.pipe) ?? (bike === this.bike ? this.pipe : bike.pipes[0]!);
    const divisor = message.divisor ?? this.divisor;
    const next = message.next ?? this.next;
    if (pipe !== this.pipe || divisor !== this.divisor || next !== this.next) {
      Object.assign(this, { bike, pipe, divisor, next });
      this.build();
    }
    const { engine } = this;
    if (message.throttle !== undefined) engine.throttle = message.throttle;
    if (message.clutch !== undefined) engine.clutch = message.clutch;
    if (message.weight !== undefined) engine.weight = message.weight;
    if (message.lossScale !== undefined) engine.lossScale = message.lossScale;
    if (message.inletHeard !== undefined) engine.inletHeard = message.inletHeard;
    if (message.start) engine.start();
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
      out[i] = 0.5 * chain.process(raiser.ready[this.raised++]!);
    }
    const spent = (clock.now() - started) / 1000 / (out.length / rate);
    this.load += 0.02 * (spent - this.load);
  }
}
