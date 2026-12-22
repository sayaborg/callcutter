/**
 * A motorcycle's engine as a call is played on it: in gear, the rear brake on, so the clutch's output never turns. The
 * throttle lets air in, the clutch drags the crank towards standing still, and an engine dragged too slow stalls.
 */

export interface CallEngineFacts {
  readonly idleRpm: number;
  /** Full throttle's torque at the crank, N m, its own losses already taken. */
  readonly torqueCurve: readonly { readonly rpm: number; readonly torqueNewtonMeters: number }[];
  /** What turns with the crank while the clutch is pulled, kg m^2, as estimated from its parts. */
  readonly inertia: number;
  /** The torque that slows the engine with the throttle shut, N m: `standing` and so much more each 1,000 rpm. */
  readonly closedLoss: { readonly standing: number; readonly perThousandRpm: number };
  /** The most the fully engaged clutch drags, N m at the crank. */
  readonly clutchTorque: number;
  /**
   * `vacuum`: a constant-vacuum carburettor, whose slide the engine's own draught lifts. Else the throttle's air is let
   * in at once.
   */
  readonly carburettor?: 'vacuum' | undefined;
  /** A rev limiter, on the bikes that have one: at `rpm` nothing fires for `cutSeconds`, then it all comes back. */
  readonly limiter?: { readonly rpm: number; readonly cutSeconds: number } | undefined;
}

/** The model's own values, none measured on an engine: how the bars feel. */
export const CALL_ENGINE = Object.freeze({
  /**
   * Every bike's estimated inertia is multiplied by this: K found the estimate alone (1) too quick, both rising and
   * falling (2026-12-23). A bike's file keeps its estimate as summed from the parts; the feel is set here, for all.
   */
  weight: 2,
  /**
   * A constant-vacuum carburettor's slide stands as high as the engine's draught needs and `slideRoom` over, never lower
   * than `slideLeast` (air, over what the engine draws at 9,000 rpm), and comes there over `slideSeconds`: estimates.
   */
  slideSeconds: 0.1,
  slideRoom: 1.2,
  slideLeast: 0.15,
  /** Below this speed (rpm) the engine stalls. */
  stallRpm: 450,
  /** The air full throttle would pass, over what the engine draws at 9,000 rpm. */
  fullAir: 2.5,
  /** The clutch's drag grows as this power of its bar. */
  clutchPower: 1.7,
  /** How long the plates take to follow the bar, seconds. */
  clutchSeconds: 0.02,
  /** The starter turns the crank at `crankRpm` for `crankSeconds` before the engine fires. */
  crankRpm: 320,
  crankSeconds: 0.45,
  /** From its first firing the engine is not called stalled for this long. */
  catchSeconds: 0.4,
});

const AIR_RPM = 9000;
const RADIANS = Math.PI / 30;

export type CallEngineState = 'stopped' | 'cranking' | 'running';

export class CallEngine {
  /** The bars, 0 to 1. */
  throttle = 0;
  clutch = 0;
  /** Multiplies the losses, for trying the estimate. */
  lossScale = 1;
  /** Whether a vacuum carburettor's slide takes its time. */
  slides = true;
  /** Multiplies the inertia: heavier rises and falls slower. */
  weight: number = CALL_ENGINE.weight;
  rpm = 0;
  state: CallEngineState = 'stopped';
  /** The share of a full charge the throttle lets in now; idle's own air is not counted. */
  charge = 0;
  /** The share of a full charge of air the cylinders draw now, idle's own included, whether it burns or not. */
  air = 0;
  /** The limiter is holding the firing off. */
  cut = false;
  private cutLeft = 0;
  /** How much air the carburettor's slide lets by. */
  private slide: number = CALL_ENGINE.slideLeast;
  private load = 0;
  private plates = 0;
  private since = 0;
  /** Idle's own air, over what the engine draws at 9,000 rpm. */
  readonly idleAir: number;

  constructor(private readonly facts: CallEngineFacts) {
    // Idle's air is what balances the losses at idle.
    const { idleRpm } = facts;
    const loss = this.loss(idleRpm);
    this.idleAir = ((loss / (this.fullTorque(idleRpm) + loss)) * idleRpm) / AIR_RPM;
  }

  start(): void {
    if (this.state !== 'stopped') return;
    this.state = 'cranking';
    this.since = 0;
  }

  private fullTorque(rpm: number): number {
    const curve = this.facts.torqueCurve;
    if (rpm <= curve[0]!.rpm) return curve[0]!.torqueNewtonMeters;
    for (let i = 1; i < curve.length; i++) {
      const low = curve[i - 1]!,
        high = curve[i]!;
      if (rpm <= high.rpm)
        return (
          low.torqueNewtonMeters +
          ((rpm - low.rpm) / (high.rpm - low.rpm)) * (high.torqueNewtonMeters - low.torqueNewtonMeters)
        );
    }
    return curve[curve.length - 1]!.torqueNewtonMeters;
  }

  private loss(rpm: number): number {
    const { standing, perThousandRpm } = this.facts.closedLoss;
    return this.lossScale * (standing + (perThousandRpm * rpm) / 1000);
  }

  /** The share of a full charge drawn at `rpm` through `air`: what it is let in, and never more than full. */
  private static drawn(air: number, rpm: number): number {
    const x = (air * AIR_RPM) / Math.max(rpm, 100);
    return x / (1 + x ** 4) ** 0.25;
  }

  step(seconds: number): void {
    const { facts, rpm } = this;
    this.since += seconds;
    this.plates += (1 - Math.exp(-seconds / CALL_ENGINE.clutchSeconds)) * (this.clutch - this.plates);
    // Wet plates drag a little harder the faster they slip.
    const drag = facts.clutchTorque * this.plates ** CALL_ENGINE.clutchPower * (0.8 + (0.2 * rpm) / AIR_RPM);

    // The throttle's plate opens as the square of its turn; past it, a vacuum carburettor's slide lets by what it can.
    let thrown = CALL_ENGINE.fullAir * this.throttle ** 2;
    if (this.slides && facts.carburettor === 'vacuum') {
      const { slideSeconds, slideRoom, slideLeast } = CALL_ENGINE;
      const lifted = Math.max(slideLeast, slideRoom * Math.min(thrown, rpm / AIR_RPM));
      this.slide += (1 - Math.exp(-seconds / slideSeconds)) * (lifted - this.slide);
      thrown = Math.min(thrown, this.slide);
    }
    const breathe = 1 - Math.exp(-seconds / Math.min(0.1, 120 / Math.max(rpm, 1)));
    this.air += breathe * (CallEngine.drawn(this.idleAir + thrown, rpm) - this.air);

    if (this.state === 'cranking') {
      this.rpm += (1 - Math.exp(-seconds / 0.06)) * (CALL_ENGINE.crankRpm - rpm);
      this.load = this.charge = 0;
      if (this.since >= CALL_ENGINE.crankSeconds) {
        this.state = 'running';
        this.since = 0;
      }
      return;
    }

    const loss = this.loss(rpm);
    let torque = -loss - drag;
    if (this.state === 'running') {
      // Idle's thin charge no longer burns well above idle.
      const thin = Math.max(0, Math.min(1, 2.5 - rpm / facts.idleRpm));
      // A change of air reaches the crank over one cycle.
      const follow = 1 - Math.exp(-seconds / Math.min(0.1, 120 / Math.max(rpm, 1)));
      this.load += follow * (CallEngine.drawn(this.idleAir * thin + thrown, rpm) - this.load);
      this.charge += follow * (CallEngine.drawn(thrown, rpm) - this.charge);
      const { limiter } = facts;
      this.cutLeft -= seconds;
      if (limiter && this.cutLeft <= 0 && rpm >= limiter.rpm) this.cutLeft = limiter.cutSeconds;
      this.cut = this.cutLeft > 0;
      if (!this.cut) torque += this.load * (this.fullTorque(rpm) + loss);
    } else {
      this.load = this.charge = this.cutLeft = 0;
      this.cut = false;
    }

    this.rpm = Math.max(0, rpm + ((torque / (facts.inertia * this.weight)) * seconds) / RADIANS);
    if (
      this.state === 'running' &&
      this.rpm < CALL_ENGINE.stallRpm &&
      (this.since > CALL_ENGINE.catchSeconds || this.rpm === 0)
    )
      this.state = 'stopped';
  }
}
