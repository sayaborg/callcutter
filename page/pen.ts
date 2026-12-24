// What a dial is and what draws it: marks, figures and needles, in shares of the radius of its marks.

/** Degrees clockwise from straight up. */
export type Degrees = number;
export type Font = 'narrow' | 'roboto' | 'helvetica' | 'medium' | 'square' | 'tech';

export interface Lettering {
  readonly font: Font;
  /** Width over the font's own. */
  readonly wide?: number;
  /** Thickness added to the strokes, over the letters' height. */
  readonly bold?: number;
  readonly slant?: Degrees;
}

export interface Mark {
  /** Every so many thousands of rpm (on a speedometer, tens of km/h). */
  readonly every: number;
  /** From the marks' outer edge (1) in to this. */
  readonly to: number;
  readonly width: number;
  /** Where it starts, if not at the outer edge. */
  readonly from?: number;
}

export interface Dial {
  /** Which real dial this is. */
  readonly model: string;
  /** Thousands of rpm, or tens of km/h, and where the needle points at them; straight between. */
  readonly scale: readonly (readonly [number, Degrees])[];
  /** The radius of the marks' outer edge, the face's own being 100. */
  readonly radius: number;
  readonly marks: readonly Mark[];
  /** Marks the pattern leaves out, those it has besides as long ones, and long ones that are short. */
  readonly skip?: readonly number[];
  readonly extra?: readonly number[];
  readonly short?: readonly number[];
  /** Where the marks end, if before the scale does. */
  readonly marksTo?: number;
  readonly numbers: Lettering & { readonly every: number; /** What a figure is over its mark's number. */ readonly times?: number; /** The last. */ readonly to?: number; readonly at: number; readonly high: number; readonly zeroAt?: Degrees; readonly not?: readonly number[] };
  readonly ink: string;
  readonly red: string;
  /** Where the red zone begins, if it has one; the engine's file has its own, and tests/dials.test.mjs holds the two together. */
  readonly redFrom?: number;
  /** Marks from here on are red. */
  readonly redMarks?: number;
  readonly redNumbers?: number;
  readonly face: string;
  readonly rim: 'black' | 'chrome' | 'hood' | 'bare';
  /** Beneath the marks and above them. */
  readonly under: (d: Pen) => string;
  readonly over: (d: Pen) => string;
  readonly needle: string;
}

/** Where a tachometer's needle turns; the rest of its cluster lies around it. */
export const CX = 150;
export const CY = 118;
export const n = (value: number): string => String(Math.round(value * 100) / 100);

/** Draws on one dial, in shares of its marks' radius. */
export class Pen {
  constructor(readonly dial: Dial, readonly cx = CX, readonly cy = CY) {}

  angle(thousands: number): Degrees {
    const { scale } = this.dial;
    let i = 1;
    while (i < scale.length - 1 && thousands > scale[i]![0]) i++;
    const [a, from] = scale[i - 1]!;
    const [b, to] = scale[i]!;
    return from + ((thousands - a) / (b - a)) * (to - from);
  }

  at(degrees: Degrees, r: number): [number, number] {
    const a = (degrees * Math.PI) / 180;
    return [this.cx + r * this.dial.radius * Math.sin(a), this.cy - r * this.dial.radius * Math.cos(a)];
  }

  private xy(degrees: Degrees, r: number): string {
    return this.at(degrees, r).map(n).join(' ');
  }

  /** A band of a ring, between two speeds. */
  band(from: number, to: number, outer: number, inner: number, fill: string): string {
    const [a, b] = [this.angle(from), this.angle(to)];
    const arc = (r: number, sweep: number, end: Degrees): string => `A${n(r * this.dial.radius)} ${n(r * this.dial.radius)} 0 0 ${sweep} ${this.xy(end, r)}`;
    return `<path d="M${this.xy(a, outer)}${arc(outer, 1, b)}L${this.xy(b, inner)}${arc(inner, 0, a)}Z" fill="${fill}"/>`;
  }

  mark(thousands: number, outer: number, inner: number, width: number, stroke: string): string {
    const a = this.angle(thousands);
    return `<path d="M${this.xy(a, outer)}L${this.xy(a, inner)}" stroke="${stroke}" stroke-width="${width}"/>`;
  }

  /** Text centred at x, y (shares of the marks' radius from the hub), its capitals `high`. */
  text(x: number, y: number, high: number, words: string, lettering: Lettering, fill = this.dial.ink): string {
    const { font, wide = 1, bold = 0, slant = 0 } = lettering;
    const r = this.dial.radius;
    const size = (high * r) / CAPITALS[font];
    const thick = bold ? ` stroke="${fill}" stroke-width="${n(bold * high * r)}" stroke-linejoin="round"` : '';
    return `<text transform="translate(${n(this.cx + x * r)} ${n(this.cy + (y + high / 2) * r)}) skewX(${-slant}) scale(${wide} 1)" font-family="dial-${font}" font-size="${n(size)}" fill="${fill}"${thick}>${words}</text>`;
  }

  /** Small words along the bottom of the face. */
  maker(words: string, r: number, high: number, fill = this.dial.ink): string {
    const radius = r * this.dial.radius;
    return `<path id="maker${n(this.cx)}" d="M${n(this.cx - radius)} ${this.cy}A${n(radius)} ${n(radius)} 0 0 0 ${n(this.cx + radius)} ${this.cy}" fill="none"/><text font-family="dial-medium" font-size="${n((high * this.dial.radius) / 0.72)}" fill="${fill}" letter-spacing=".6" word-spacing="4"><textPath href="#maker${n(this.cx)}" startOffset="50%">${words}</textPath></text>`;
  }

  circle(x: number, y: number, r: number, fill: string, more = ''): string {
    const s = this.dial.radius;
    return `<circle cx="${n(this.cx + x * s)}" cy="${n(this.cy + y * s)}" r="${n(r * s)}" fill="${fill}" ${more}/>`;
  }

  /** The two screws that hold the plate. */
  screws(x: number, y = 0): string {
    return [-x, x].map((at) => this.circle(at, y, 0.035, '#17181a', 'stroke="#4a4c50" stroke-width=".6"')).join('');
  }

  /** A needle pointing up, from a tail behind the hub: half-widths at its tail and tip. */
  pointer(tip: number, tail: number, wide: number, narrow: number, fill: string): string {
    const r = this.dial.radius;
    const point = (x: number, y: number): string => `${n(this.cx + x * r)} ${n(this.cy - y * r)}`;
    return `<path d="M${point(-wide, -tail)}L${point(-narrow, tip)}L${point(narrow, tip)}L${point(wide, -tail)}Z" fill="${fill}"/>`;
  }
}

/** Each font's capitals over its size. */
const CAPITALS: Readonly<Record<Font, number>> = { narrow: 0.686, roboto: 0.711, helvetica: 0.716, medium: 0.716, square: 0.72, tech: 0.7 };

export const DEFS = '<defs><linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f7"/><stop offset=".3" stop-color="#8d9296"/><stop offset=".5" stop-color="#e6e9ea"/><stop offset=".72" stop-color="#5e6367"/><stop offset="1" stop-color="#d3d7d9"/></linearGradient>'
  + '<linearGradient id="plastic" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3b3d"/><stop offset=".4" stop-color="#17181a"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient>'
  + '<radialGradient id="knob" cx=".4" cy=".35"><stop offset="0" stop-color="#f3f4f5"/><stop offset=".6" stop-color="#a9adb0"/><stop offset="1" stop-color="#55595c"/></radialGradient>'
  + '<pattern id="weave" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0H6V6H0Z" fill="#55585c"/><path d="M0 0H3V3H0ZM3 3H6V6H3Z" fill="#74787c"/></pattern>'
  + '<clipPath id="face"><circle cx="150" cy="118" r="103"/></clipPath></defs>';

export const rim = ({ rim, face }: Dial, cx = CX, cy = CY): string => {
  const ring = (r: number, fill: string, more = ''): string => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${more}/>`;
  if (rim === 'bare') return ring(106, '#0b0b0c') + ring(102, face);
  if (rim === 'chrome') return ring(112, 'url(#chrome)') + ring(103, '#0d0d0e') + ring(101, face);
  if (rim === 'hood') return ring(112, 'url(#plastic)') + ring(98, '#050506') + ring(94, face);
  return ring(112, 'url(#plastic)') + ring(106, '#08080a') + ring(101, face);
};

const same = (list: readonly number[] | undefined, value: number): boolean => !!list && list.some((one) => Math.abs(one - value) < 1e-6);

/** A dial's rim, face, marks and figures, without its needle. */
export function drawDial(d: Pen): string {
  const { dial } = d;
  const end = dial.scale.at(-1)!;
  const longest = dial.marks.at(-1)!;
  const ink = (at: number, from = Infinity): string => (at >= from - 1e-6 ? dial.red : dial.ink);
  const multiple = (at: number, every: number): boolean => Math.abs(at / every - Math.round(at / every)) < 1e-6;
  let marks = (dial.extra ?? []).map((at) => d.mark(at, 1, longest.to, longest.width, dial.ink)).join('');
  const [{ every: step }] = dial.marks as [Mark];
  for (let i = 0; i * step <= (dial.marksTo ?? end[0]) + 1e-6; i++) {
    const at = i * step;
    if (same(dial.skip, at)) continue;
    // The longest that falls here.
    const mark = same(dial.short, at) ? dial.marks[0]! : dial.marks.findLast(({ every }) => multiple(at, every))!;
    marks += d.mark(at, mark.from ?? 1, mark.to, mark.width, ink(at, dial.redMarks));
  }
  const { every, times = 1, to = end[0], at: r, high, not, zeroAt, ...lettering } = dial.numbers;
  let numbers = '';
  for (let k = 0; k <= to; k += every) {
    if (same(not, k)) continue;
    const [x, y] = d.at(k === 0 && zeroAt !== undefined ? zeroAt : d.angle(k), r).map((value, i) => (value - (i ? d.cy : d.cx)) / dial.radius) as [number, number];
    numbers += d.text(x, y, high, String(times * k), lettering, ink(k, dial.redNumbers));
  }
  return rim(dial, d.cx, d.cy) + dial.under(d) + marks + numbers + dial.over(d);
}
