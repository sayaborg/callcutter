import type { Fog } from './carburettor.js';
import { AIR, CHOKED, endFlow, Space } from './gas-law.js';

const { gamma } = AIR;
/** Sound crosses half a piece of the pipe in a sample, so that gas four times as hot still crosses less than one. */
const PIECE = 2;

/**
 * An inlet pipe, from the outside or a plenum to where its last space is emptied: pieces that hold gas, and between them
 * the gas's momentum. Mass, energy and momentum pass from piece to piece, so its waves, its ram and what the engine blows
 * back into it are the one calculation. Somewhere along it a throttle may stand.
 */
export class Inlet {
  readonly cells: Space[];
  /** The flow into each piece from the one before, over what the bore would pass at the outside's density and sound speed. */
  readonly flows: Float64Array;
  /** Which of the flows passes the throttle; -1, none. */
  readonly throttle: number;
  private readonly each: number;
  private readonly weighs: number;
  private readonly rub: number;
  /** What the mouth's radiation remembers. */
  private rest = 0;
  private readonly turn: number;

  /**
   * `behind` is the pipe from the throttle to its end, `before` from the mouth to the throttle; `into`, a space it opens
   * into, stands for its last piece.
   */
  constructor(
    private readonly from: Space | null,
    { bore, before, behind, friction }: { bore: number; before: number; behind: number; friction: number },
    into: Space | null,
    rate: number,
    fuel = 0,
    private readonly fog: Fog | null = null,
  ) {
    const step = AIR.sound / rate;
    const count = Math.max(2, Math.floor((before + behind) / (PIECE * step)));
    const dx = (before + behind) / count;
    const area = (Math.PI / 4) * bore * bore;
    this.cells = Array.from({ length: count }, () => new Space(area * dx, fuel));
    if (into) this.cells.push(into);
    this.flows = new Float64Array(this.cells.length);
    this.throttle = before > 0 ? Math.max(1, Math.round(before / dx)) : -1;
    this.each = area * step;
    this.weighs = (gamma * dx) / step;
    this.rub = (4 * friction * dx) / bore;
    this.turn = step / bore;
  }

  /** The piece that the engine empties. */
  get end(): Space {
    return this.cells[this.cells.length - 1]!;
  }

  /**
   * One sample: the throttle passes `share` of the bore, and its jet gives each unit of air that goes in `jet(suction)`
   * of fuel, the suction being the throat's own.
   */
  step(share: number, jet: (suction: number) => number): void {
    const { cells, flows, from, each } = this;
    for (let i = 0; i < flows.length; i++) {
      const right = cells[i]!;
      const left = i === 0 ? from : cells[i - 1]!;
      const throttled = i === this.throttle;
      // Half a piece's gas stands on either side; at the mouth, half in all and what its radiation holds.
      let weighs = i === 0 ? this.weighs / 2 : this.weighs;
      // Where a valve that has left its cam lets a burning charge back in, sound would cross a whole piece in a sample:
      // there the gas counts as heavy enough that it does not.
      weighs = Math.max(weighs, 0.55 * gamma * each * (right.T / right.V + (left ? left.T / left.V : 0)));
      let push = (left?.P ?? 1) - right.P + weighs * flows[i]!;
      let give = 0;
      if (!left) {
        // As at the exhaust's mouths: one pole at ka = 1, by the bilinear rule.
        give = 1 / (1 + 2 * this.turn);
        push += gamma * give * this.rest;
        weighs += gamma * give;
      }
      const inwards = push >= 0;
      const up = inwards ? left : right;
      const thin = up ? up.T / up.P : 1;
      // Going in, the stream takes its speed from the pressure; coming out, it loses its speed's whole head there. In the
      // throat it speeds up, and spreading behind it loses the difference.
      const head = (i === 0 && inwards ? 1 : 0) + (throttled ? (1 / share - 1) ** 2 : 0) + this.rub;
      const most = CHOKED * (throttled ? share : 1) * (up ? up.P / Math.sqrt(up.T) : 1);
      const flow = Math.max(-most, Math.min(most, endFlow(push, weighs, gamma * head * thin)));
      flows[i] = flow;
      if (!left) {
        const P = give * (this.rest - flow);
        this.rest = flow + (1 - 2 * this.turn) * P;
      }
    }
    // The flows are all found before any gas moves: a step of the one, a step of the other, and no wave gains by it.
    for (let i = 0; i < flows.length; i++) {
      const right = cells[i]!;
      const left = i === 0 ? from : cells[i - 1]!;
      const flow = flows[i]!;
      const inwards = flow >= 0;
      const mass = Math.abs(flow) * each;
      if (inwards) {
        const T = left?.T ?? 1;
        let air = left ? left.air / left.M : 1;
        let fuel = left ? left.fuel / left.M : 0;
        if (!left && this.fog) ({ air, fuel } = this.fog.back(mass));
        if (i === this.throttle) {
          const mixed = Math.max(fuel, air * jet((gamma / 2) * (left ? T / left.P : 1) * (flow / share) ** 2));
          const all = 1 + mixed - fuel;
          [air, fuel] = [air / all, mixed / all];
        }
        left?.lose(mass * T, T);
        right.gain(mass * T, T, air, fuel);
      } else {
        const { T, M } = right;
        const air = right.air / M;
        const fuel = right.fuel / M;
        right.lose(mass * T, T);
        if (left) left.gain(mass * T, T, air, fuel);
        else this.fog?.out(mass, air, fuel);
      }
    }
  }
}
