// The tachometers, each drawn after photographs of the real one: where its marks stand, its lettering, its needle and its
// red zone. The photographs and what was read off them are in dials.md.

/** Degrees clockwise from straight up. */
type Degrees = number;
type Font = 'narrow' | 'roboto' | 'helvetica' | 'medium' | 'square' | 'tech';

interface Lettering {
  readonly font: Font;
  /** Width over the font's own. */
  readonly wide?: number;
  /** Thickness added to the strokes, over the letters' height. */
  readonly bold?: number;
  readonly slant?: Degrees;
}

interface Mark {
  /** Every so many thousands of rpm. */
  readonly every: number;
  /** From the marks' outer edge (1) in to this. */
  readonly to: number;
  readonly width: number;
  /** Where it starts, if not at the outer edge. */
  readonly from?: number;
}

interface Dial {
  /** Which real dial this is. */
  readonly model: string;
  /** Thousands of rpm and where the needle points at them; straight between. */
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
  readonly numbers: Lettering & { readonly every: number; readonly at: number; readonly high: number; readonly zeroAt?: Degrees; readonly not?: readonly number[] };
  readonly ink: string;
  readonly red: string;
  /** Where the red zone begins; the engine's file has its own, and tests/dials.test.mjs holds the two together. */
  readonly redFrom: number;
  /** Marks from here on are red. */
  readonly redMarks?: number;
  readonly redNumbers?: number;
  readonly face: string;
  readonly rim: 'black' | 'chrome' | 'hood' | 'panel' | 'weave';
  /** Beneath the marks and above them. */
  readonly under: (d: Pen) => string;
  readonly over: (d: Pen) => string;
  readonly needle: string;
}

const CX = 150;
const CY = 118;
const n = (value: number): string => String(Math.round(value * 100) / 100);

/** Draws on one dial, in shares of its marks' radius. */
class Pen {
  constructor(readonly dial: Dial) {}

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
    return [CX + r * this.dial.radius * Math.sin(a), CY - r * this.dial.radius * Math.cos(a)];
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
    return `<text transform="translate(${n(CX + x * r)} ${n(CY + (y + high / 2) * r)}) skewX(${-slant}) scale(${wide} 1)" font-family="dial-${font}" font-size="${n(size)}" fill="${fill}"${thick}>${words}</text>`;
  }

  /** Small words along the bottom of the face. */
  maker(words: string, r: number, high: number, fill = this.dial.ink): string {
    const radius = r * this.dial.radius;
    return `<path id="maker" d="M${n(CX - radius)} ${CY}A${n(radius)} ${n(radius)} 0 0 0 ${n(CX + radius)} ${CY}" fill="none"/><text font-family="dial-medium" font-size="${n((high * this.dial.radius) / 0.72)}" fill="${fill}" letter-spacing=".6" word-spacing="4"><textPath href="#maker" startOffset="50%">${words}</textPath></text>`;
  }

  circle(x: number, y: number, r: number, fill: string, more = ''): string {
    const s = this.dial.radius;
    return `<circle cx="${n(CX + x * s)}" cy="${n(CY + y * s)}" r="${n(r * s)}" fill="${fill}" ${more}/>`;
  }

  /** The two screws that hold the plate. */
  screws(x: number, y = 0): string {
    return [-x, x].map((at) => this.circle(at, y, 0.035, '#17181a', 'stroke="#4a4c50" stroke-width=".6"')).join('');
  }

  /** A needle pointing up, from a tail behind the hub: half-widths at its tail and tip. */
  pointer(tip: number, tail: number, wide: number, narrow: number, fill: string): string {
    const r = this.dial.radius;
    const point = (x: number, y: number): string => `${n(CX + x * r)} ${n(CY - y * r)}`;
    return `<path d="M${point(-wide, -tail)}L${point(-narrow, tip)}L${point(narrow, tip)}L${point(wide, -tail)}Z" fill="${fill}"/>`;
  }
}

/** Each font's capitals over its size. */
const CAPITALS: Readonly<Record<Font, number>> = { narrow: 0.686, roboto: 0.711, helvetica: 0.716, medium: 0.716, square: 0.72, tech: 0.7 };

/** Honda's of the time: "x1000" narrow, "rpm" wide. */
const hondaUnit = (d: Pen, y: number, high: number): string =>
  d.text(-0.13, y, high, '×1000', { font: 'narrow', wide: 1.02 }) + d.text(0.21, y, high, 'rpm', { font: 'helvetica', wide: 1.1 });
/** Suzuki's S. */
const suzuki = (d: Pen, y: number, size: number, fill: string): string => {
  const s = (size * d.dial.radius) / 10;
  return `<path transform="translate(${CX} ${n(CY + y * d.dial.radius)}) scale(${n(1.25 * s)} ${n(s)})" d="M1-5L5-2.2L3.2-1L1-2.6L-1.2-1L5 .8L-1 5L-5 2.2L-3.2 1L-1 2.6L1.2 1L-5-.8Z" fill="${fill}"/>`;
};
/** A silver knob over the needle's root. */
const knob = (d: Pen, r: number): string => d.circle(0, 0, r, 'url(#knob)', 'stroke="#2a2a2a" stroke-width=".8"');

export const DIALS: Readonly<Record<string, Dial>> = {
  CBX400F_1981: {
    model: 'CBX400F（1型）',
    scale: [[0, -115], [1, -100], [12, 120], [12.4, 128]],
    radius: 96,
    marks: [{ every: 0.5, to: 0.893, width: 1.3 }, { every: 1, to: 0.83, width: 2.8 }],
    numbers: { font: 'narrow', wide: 0.95, bold: 0.03, every: 1, at: 0.74, high: 0.13, zeroAt: -121 },
    ink: '#ee9434', red: '#e5301f', redFrom: 11.5, face: '#131313', rim: 'black',
    under: (d) => d.band(11.5, 12.33, 1, 0.893, d.dial.red) + d.band(11.5, 12.33, 0.655, 0.12, d.dial.red),
    over: (d) => d.screws(0.3) + hondaUnit(d, 0.63, 0.11) + d.maker('NIPPON SEIKI JAPAN', 0.95, 0.042),
    needle: '#ee4327',
  },
  XJR400_1993: {
    model: 'XJR400（4HM）',
    scale: [[0, -126], [1, -116.5], [14, 126]],
    radius: 87,
    marks: [{ every: 0.5, to: 0.93, width: 1.5 }, { every: 1, to: 0.86, width: 2.8 }],
    skip: [0.5],
    numbers: { font: 'square', wide: 0.68, bold: 0.1, every: 1, at: 0.735, high: 0.11, zeroAt: -134 },
    ink: '#ece9e4', red: '#cb2350', redFrom: 12, redMarks: 12, face: '#2b2a29', rim: 'chrome',
    under: (d) => [12, 12.5, 13, 13.5].map((k) => d.band(k + 0.06, k + 0.44, 1, 0.93, d.dial.red)).join(''),
    over: (d) => d.screws(0.42) + d.text(0, 0.7, 0.085, 'x1000r/min', { font: 'square', wide: 0.7, bold: 0.08 }) + d.circle(0, 0, 0.16, '#383736'),
    needle: '#f1ebd2',
  },
  JADE_1991: {
    model: 'JADE（初期型 18,000回転まで）',
    scale: [[0, -85], [1, -79.4], [18, 148.4]],
    radius: 97,
    marks: [{ every: 0.5, to: 0.85, width: 1 }, { every: 1, to: 0.81, width: 2.1 }],
    skip: [0.5],
    numbers: { font: 'square', wide: 0.72, bold: 0.07, every: 2, at: 0.69, high: 0.115, zeroAt: -92 },
    ink: '#f5eef1', red: '#e4291f', redFrom: 16, face: '#141414', rim: 'black',
    under: (d) => [16, 16.5, 17, 17.5].map((k) => d.band(k + 0.1, k + 0.42, 1, 0.81, d.dial.red)).join(''),
    over: (d) => {
      const arc = (from: number, to: number): string => {
        const [x, y] = [CX - 0.82 * 97, CY + 0.73 * 97];
        const p = (a: number): string => `${n(x + 44 * Math.cos((a * Math.PI) / 180))} ${n(y - 44 * Math.sin((a * Math.PI) / 180))}`;
        return `M${p(from)}A44 44 0 0 1 ${p(to)}`;
      };
      return d.screws(0.42, 0.02) + d.text(0.02, -0.37, 0.062, 'x1000rpm', { font: 'square', wide: 0.95, bold: 0.05 }) + d.text(-0.13, 0.42, 0.078, 'TEMP', { font: 'square', wide: 0.95, bold: 0.06 })
        + `<path d="${arc(72, 22)}" fill="none" stroke="${d.dial.ink}" stroke-width="4"/>`
        + `<path d="${arc(90, 76)}" fill="none" stroke="${d.dial.red}" stroke-width="11"/><path d="${arc(18, 5)}" fill="none" stroke="${d.dial.ink}" stroke-width="11"/>`
        + d.text(-0.757, 0.285, 0.06, 'H', { font: 'square', wide: 0.8 }, '#141414') + d.text(-0.377, 0.645, 0.06, 'C', { font: 'square', wide: 0.8 }, '#141414') + d.circle(0, 0, 0.17, '#222');
    },
    needle: '#f6f3e8',
  },
  BALIUS_1991: {
    model: 'BALIUS（ZR250A）',
    scale: [[0, -177], [1, -173.6], [21, 74.4]],
    radius: 89,
    marks: [{ every: 1, to: 0.89, width: 1.4 }, { every: 2, to: 0.855, width: 2.4 }],
    extra: [21],
    numbers: { font: 'roboto', wide: 0.9, every: 2, at: 0.74, high: 0.127, zeroAt: -181 },
    ink: '#eceef0', red: '#e5482c', redFrom: 19, face: '#26272a', rim: 'chrome',
    under: (d) => [19, 19.5, 20, 20.5].map((k) => d.band(k + 0.06, k + 0.44, 1, 0.855, d.dial.red)).join(''),
    over: (d) => d.screws(0.38) + d.text(0.46, 0.2, 0.105, 'x1000r/min', { font: 'roboto', wide: 0.82 }) + d.text(0.46, 0.46, 0.085, 'TEMP', { font: 'roboto', wide: 0.86 }) + d.circle(0.46, 0.63, 0.06, '#5a5730', 'stroke="#111" stroke-width="1.5"'),
    needle: '#f4f4f0',
  },
  ZX25R_2020: {
    model: 'Ninja ZX-25R（2020年）',
    scale: [[0, -186], [4, -159.6], [20, 35.6]],
    radius: 73,
    marks: [{ every: 1, to: 0.76, from: 0.95, width: 1.1 }, { every: 2, to: 0.75, width: 2.3 }],
    short: [2],
    numbers: { font: 'tech', wide: 0.98, slant: 9, bold: 0.03, every: 2, at: 1.16, high: 0.15, not: [2] },
    ink: '#f2f2f2', red: '#df5140', redFrom: 17, redMarks: 17, redNumbers: 18, face: '#303133', rim: 'black',
    under: (d) => d.band(17, 20, 1.36, 1.315, d.dial.red) + [17, 18, 19, 20].map((k) => d.mark(k, 1.34, 1.29, 1.4, d.dial.red)).join('')
      + [4, 6, 8, 10, 12, 14, 16].map((k) => d.mark(k, 1.36, 1.33, 1.2, d.dial.ink)).join(''),
    // The display's gear is the call's: first, held out by the clutch. `clock` is set by the page.
    over: (d) => {
      const shape = (points: readonly (readonly [number, number])[], fill: string): string => `<path d="M${points.map(([x, y]) => `${n(CX + 73 * x)} ${n(CY + 73 * y)}`).join('L')}Z" fill="${fill}"/>`;
      return '<g clip-path="url(#face)">' + shape([[0.31, -0.14], [0.6, -0.62], [0.74, -0.68], [1.02, -0.98], [1.2, -0.72], [1.36, -0.42], [1.4, 0], [1.36, 0.42], [1.2, 0.78], [0.94, 1.08], [0.42, 0.56]], '#85888b') + '</g>'
        + shape([[0.78, -0.62], [1.01, -0.87], [1.12, -0.7], [1.16, -0.62]], '#2b2c2e')
        + shape([[0.42, -0.1], [0.64, -0.5], [1.15, -0.55], [1.23, -0.36], [1.26, 0], [1.21, 0.36], [1.09, 0.66], [0.68, 0.76], [0.49, 0.5]], '#dfe2ee')
        + d.text(0.88, -0.41, 0.085, 'GEAR', { font: 'tech', bold: 0.04 }, '#15161a') + d.text(0.86, -0.12, 0.32, '1', { font: 'tech', wide: 1.1, slant: 6, bold: 0.12 }, '#0b0b0d')
        + `<path d="M${CX + 38} ${CY + 14}H${CX + 74}L${CX + 80} ${CY + 7}H${CX + 91}" fill="none" stroke="#15161a" stroke-width="1"/>` + d.text(0.7, 0.29, 0.055, 'CLOCK', { font: 'tech' }, '#15161a')
        + d.text(0.9, 0.48, 0.17, '', { font: 'tech', bold: 0.06 }, '#0b0b0d').replace('<text', '<text id="clock"')
        + d.text(-0.22, -0.45, 0.062, 'x1000', { font: 'tech', wide: 1.8, slant: 9 }) + d.text(0.06, -0.34, 0.075, 'r/min', { font: 'tech', wide: 1.05, slant: 9 });
    },
    needle: '#f0626c',
  },
  CB400T_1977: {
    model: 'HAWK II（CB400T）',
    scale: [[0, -118], [0.6, -114.6], [1, -108], [12, 129.6]],
    radius: 90,
    marks: [{ every: 0.2, to: 0.9, width: 1.1 }, { every: 1, to: 0.86, width: 2.3 }],
    skip: [0.2, 0.4],
    numbers: { font: 'narrow', wide: 0.84, bold: 0.03, every: 1, at: 0.74, high: 0.13, zeroAt: -123 },
    ink: '#eef1f2', red: '#e8301e', redFrom: 10, face: '#22384b', rim: 'hood',
    under: (d) => d.band(10, 11, 1, 0.1, d.dial.red),
    over: (d) => d.screws(0.33) + hondaUnit(d, 0.42, 0.1) + d.maker('NIPPON SEIKI', 0.93, 0.045),
    needle: '#f3f4f1',
  },
  GS400_1976: {
    model: 'GS400',
    scale: [[0, -119.5], [1, -107], [12, 127]],
    radius: 91,
    marks: [{ every: 0.5, to: 0.86, width: 1.5 }, { every: 1, to: 0.83, width: 3 }],
    numbers: { font: 'narrow', wide: 0.88, bold: 0.02, every: 1, at: 0.72, high: 0.14, zeroAt: -127 },
    ink: '#e8ece6', red: '#f0a100', redFrom: 9, face: '#2b2523', rim: 'chrome',
    under: (d) => d.band(9, 12, 1, 0.935, d.dial.red),
    over: (d) => d.screws(0.3) + d.text(0, -0.24, 0.1, 'x1000 r/min', { font: 'narrow', wide: 0.8 }) + suzuki(d, 0.52, 0.13, d.dial.ink) + d.maker('NIPPON SEIKI JAPAN', 0.9, 0.045),
    needle: '#e9efec',
  },
  VT250F_1982: {
    model: 'VT250F（MC08 初期型 FC）',
    scale: [[0, -90], [1, -82.5], [15, 138]],
    radius: 95,
    marks: [{ every: 0.5, to: 0.905, width: 1.4 }, { every: 1, to: 0.85, width: 2.6 }],
    skip: [0.5, 12.5, 13, 13.5, 14, 14.5, 15],
    numbers: { font: 'narrow', wide: 0.86, bold: 0.03, every: 1, at: 0.75, high: 0.118, zeroAt: -96, not: [14, 15] },
    ink: '#eceeee', red: '#df1c1e', redFrom: 12.5, face: '#131314', rim: 'panel',
    under: (d) => {
      const lines: string[] = [];
      for (let k = -2; k <= 2; k++) lines.push(`M${CX + 33 * k} 14V222`);
      for (let k = -5; k <= 5; k++) lines.push(`M46 ${CY + 19 * k}H254`);
      return `<path d="${lines.join('')}" stroke="#8d8d86" stroke-width=".5" opacity=".7" clip-path="url(#face)"/>`
        + d.band(12.5, 13.3, 1, 0.895, d.dial.red) + d.mark(13, 0.9, 0.86, 1.6, d.dial.red) + d.band(12.5, 13.3, 0.63, 0.12, d.dial.red)
        + d.mark(13.5, 1, 0.94, 1.2, d.dial.red) + d.mark(14, 1, 0.88, 1.6, d.dial.red) + d.mark(14.5, 1, 0.92, 1.2, d.dial.red) + d.mark(15, 1, 0.88, 1.6, d.dial.red);
    },
    over: (d) => d.screws(0.32) + d.text(-0.64, 0.33, 0.078, 'x1000 rpm', { font: 'narrow', wide: 1.05 }) + d.circle(0, 0.76, 0.1, '#5c1114', 'stroke="#301" stroke-width="1"')
      + `<text x="150" y="211.5" font-family="sans-serif" font-size="8.5" font-weight="700" fill="${d.dial.ink}">速度警告燈</text>` + d.text(0, 1.035, 0.035, 'NIPPON SEIKI', { font: 'medium' }),
    needle: '#f4683a',
  },
  GT380_1972: {
    model: 'GT380（初期型）',
    scale: [[0, -128.5], [1, -114.75], [10, 114.75]],
    radius: 92,
    marks: [{ every: 0.1, to: 0.92, width: 0.8 }, { every: 0.5, to: 0.88, width: 1.6 }, { every: 1, to: 0.86, width: 2 }],
    skip: [0.1, 0.3, 0.5, 0.7, 0.9],
    numbers: { font: 'medium', wide: 0.94, bold: 0.02, every: 1, at: 0.735, high: 0.125, zeroAt: -132 },
    ink: '#c9cb92', red: '#b3222c', redFrom: 8, redMarks: 8, face: '#0e1318', rim: 'hood',
    under: () => '',
    over: (d) => d.screws(0.3) + suzuki(d, 0.24, 0.12, d.dial.ink) + d.text(0, 0.42, 0.1, 'RPMx1000', { font: 'narrow', wide: 1 })
      + d.circle(-0.38, 0.58, 0.115, '#18221d', 'stroke="#05080a" stroke-width="1"') + d.circle(0.5, 0.53, 0.125, '#4d1219', 'stroke="#1c0508" stroke-width="1"')
      + d.text(-0.2, 0.58, 0.07, 'N', { font: 'medium' }) + d.text(0.32, 0.55, 0.07, 'B', { font: 'medium' }) + d.maker('NIPPON SEIKI JAPAN', 0.96, 0.055),
    needle: '#f1f0ec',
  },
  KH250_1976: {
    model: 'KH250',
    scale: [[0, -119.5], [1, -107], [12, 127]],
    radius: 95,
    marks: [{ every: 0.5, to: 0.9, width: 1.2 }, { every: 1, to: 0.875, width: 3.4 }],
    numbers: { font: 'helvetica', wide: 0.82, every: 1, at: 0.745, high: 0.145, zeroAt: -124 },
    ink: '#e9efef', red: '#f55a2b', redFrom: 8.5, face: '#0f1114', rim: 'chrome',
    under: (d) => d.band(8.5, 12, 1, 0.915, d.dial.red),
    over: (d) => d.screws(0.34) + d.text(0, 0.35, 0.085, 'RPM x 1000', { font: 'narrow', wide: 0.72 }) + d.maker('NIPPON SEIKI JAPAN', 0.93, 0.048),
    needle: '#f5492a',
  },
  RZ250_1980: {
    model: 'RZ250（4L3）',
    scale: [[0, -112.8], [1, -100], [12, 121]],
    radius: 77,
    marks: [{ every: 0.5, to: 0.91, width: 1.3 }, { every: 1, to: 0.845, width: 3 }],
    numbers: { font: 'roboto', wide: 0.86, every: 1, at: 1.13, high: 0.15, zeroAt: -115 },
    ink: '#eef0f0', red: '#dc2c69', redFrom: 9.5, face: '#1a1b1d', rim: 'black',
    under: (d) => d.band(9.5, 12, 1, 0.91, d.dial.red),
    over: (d) => d.screws(0.4) + d.text(0, -0.38, 0.105, 'x1000r/min', { font: 'roboto', wide: 0.78 }) + d.text(0, 0.7, 0.095, 'TEMP', { font: 'helvetica', wide: 1.1 })
      + '<path d="M101 183H199V204L178 211H122L101 204Z" fill="#0a0a0b"/><path d="M101 183V204L122 211H178L199 204V183" fill="none" stroke="#cfd2d2" stroke-width="1"/>'
      + '<path d="M122 197Q146 208 170 200" fill="none" stroke="#2f8a5c" stroke-width="6"/><path d="M170 200L178 196" stroke="#c8342c" stroke-width="7"/><path d="M116 197L126 183" stroke="#e4e6e4" stroke-width="2.2"/>'
      + d.text(-0.5, 1, 0.12, 'C', { font: 'roboto', wide: 0.8 }) + d.text(0.5, 1, 0.12, 'H', { font: 'roboto', wide: 0.8 }),
    needle: '#e98a38',
  },
  CIVIC_TYPE_R_1997: {
    model: 'シビック タイプR（EK9）',
    scale: [[0, -126.5], [10, 126.5]],
    radius: 90,
    marks: [{ every: 0.1, to: 0.955, width: 0.9 }, { every: 0.5, to: 0.925, width: 1.7 }, { every: 1, to: 0.905, width: 2.8 }],
    marksTo: 8.4,
    numbers: { font: 'square', wide: 0.98, bold: 0.17, every: 1, at: 0.785, high: 0.12, zeroAt: -130 },
    ink: '#f4f2ee', red: '#f0704c', redFrom: 8.4, redMarks: 8.4, redNumbers: 9, face: '#1d1d1e', rim: 'weave',
    under: (d) => {
      const hatch: string[] = [];
      for (let k = -2; k < 11; k++) hatch.push(`M${CX + 30} ${CY + 14 + 7.4 * k}L${CX + 72} ${CY - 8 + 7.4 * k}`);
      const corner = (a: Degrees, r: number): string => d.at(a, r).map(n).join(' ');
      return d.band(8.4, 10, 1.03, 0.955, d.dial.red)
        + `<clipPath id="hatch"><path d="M${corner(88, 0.4)}L${corner(88, 0.62)}Q${corner(106, 0.64)} ${corner(124, 0.64)}L${corner(116, 0.42)}Z"/></clipPath><path clip-path="url(#hatch)" d="${hatch.join('')}" stroke="${d.dial.red}" stroke-width="3.6"/>`;
    },
    over: (d) => [8.5, 9, 9.5].map((k) => d.mark(k, 1.04, 0.95, 1, d.dial.face)).join('') + d.screws(0.38) + d.text(-0.02, -0.44, 0.065, 'X1000r/min', { font: 'square', wide: 0.9, bold: 0.12 }) + d.circle(0, 0, 0.18, '#242425'),
    needle: '#f5e11d',
  },
};

/** What turns with the needle, pointing straight up. */
const NEEDLES: Readonly<Record<string, (d: Pen) => string>> = {
  CBX400F_1981: (d) => d.pointer(0.8, 0, 0.045, 0.012, d.dial.needle) + d.circle(0, 0, 0.17, '#242628', 'stroke="#0c0c0c" stroke-width="1"'),
  XJR400_1993: (d) => d.pointer(0.87, 0.24, 0.045, 0.017, d.dial.needle),
  JADE_1991: (d) => d.pointer(0.8, 0.22, 0.026, 0.014, d.dial.needle),
  BALIUS_1991: (d) => d.pointer(0.8, 0, 0.032, 0.02, d.dial.needle) + knob(d, 0.13),
  ZX25R_2020: (d) => d.pointer(1.2, 0, 0.055, 0.02, d.dial.needle)
    + `<path d="M150 99L165 108V128L150 139L135 128V108Z" fill="#3b3d40" stroke="#17181a" stroke-width="1"/><path d="M150 99V139M135 108L150 118L165 108" fill="none" stroke="#54575b" stroke-width=".8"/>`,
  CB400T_1977: (d) => d.pointer(0.72, 0.38, 0.026, 0.014, d.dial.needle) + d.pointer(0.72, -0.6, 0.016, 0.013, d.dial.red) + d.circle(0, 0, 0.13, d.dial.needle),
  GS400_1976: (d) => d.pointer(0.86, 0, 0.026, 0.012, d.dial.needle) + d.pointer(0.86, -0.77, 0.016, 0.011, '#e0a31a') + d.pointer(0, 0.22, 0.02, 0.07, d.dial.needle) + d.circle(0, 0, 0.13, d.dial.needle),
  VT250F_1982: (d) => d.pointer(0.8, 0.3, 0.042, 0.03, d.dial.needle) + `<path d="M${n(CX - 2.85)} ${n(CY - 75.9)}H${n(CX + 2.85)}L${CX} ${n(CY - 83)}Z" fill="${d.dial.needle}"/>`,
  GT380_1972: (d) => d.pointer(0.86, 0, 0.034, 0.013, d.dial.needle) + d.pointer(0, 0.38, 0.018, 0.034, d.dial.needle) + d.pointer(0.88, -0.8, 0.018, 0.014, '#e8372a') + knob(d, 0.12),
  KH250_1976: (d) => d.pointer(0.86, 0, 0.048, 0.008, d.dial.needle) + knob(d, 0.16),
  RZ250_1980: (d) => d.pointer(0.9, 0.24, 0.045, 0.02, d.dial.needle),
  CIVIC_TYPE_R_1997: (d) => d.pointer(1, 0.24, 0.036, 0.016, d.dial.needle),
};

const DEFS = '<defs><linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f7"/><stop offset=".3" stop-color="#8d9296"/><stop offset=".5" stop-color="#e6e9ea"/><stop offset=".72" stop-color="#5e6367"/><stop offset="1" stop-color="#d3d7d9"/></linearGradient>'
  + '<linearGradient id="plastic" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3b3d"/><stop offset=".4" stop-color="#17181a"/><stop offset="1" stop-color="#0c0c0d"/></linearGradient>'
  + '<radialGradient id="knob" cx=".4" cy=".35"><stop offset="0" stop-color="#f3f4f5"/><stop offset=".6" stop-color="#a9adb0"/><stop offset="1" stop-color="#55595c"/></radialGradient>'
  + '<pattern id="weave" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0H6V6H0Z" fill="#55585c"/><path d="M0 0H3V3H0ZM3 3H6V6H3Z" fill="#74787c"/></pattern>'
  + '<clipPath id="face"><circle cx="150" cy="118" r="103"/></clipPath></defs>';

const rim = ({ rim, face }: Dial): string => {
  const ring = (r: number, fill: string, more = ''): string => `<circle cx="${CX}" cy="${CY}" r="${r}" fill="${fill}" ${more}/>`;
  if (rim === 'panel') return `<path d="M40 8H150A110 110 0 0 1 150 228H40Q30 228 30 218V18Q30 8 40 8Z" fill="#1d1e20" stroke="#8b8f92" stroke-width="1.5"/>${ring(103, face)}`;
  if (rim === 'weave') return `<rect x="26" y="6" width="248" height="224" rx="40" fill="url(#weave)"/>${ring(106, '#0b0b0c')}${ring(101.5, face)}`;
  if (rim === 'chrome') return ring(112, 'url(#chrome)') + ring(103, '#0d0d0e') + ring(101, face);
  if (rim === 'hood') return ring(112, 'url(#plastic)') + ring(98, '#050506') + ring(94, face);
  return ring(112, 'url(#plastic)') + ring(106, '#08080a') + ring(101, face);
};

const same = (list: readonly number[] | undefined, value: number): boolean => !!list && list.some((one) => Math.abs(one - value) < 1e-6);

/** One vehicle's dial, for an SVG that shows 300 by 228 from (0, 4), and where its needle turns to. */
export function dialOf(id: string): { readonly svg: string; readonly model: string; turn(rpm: number): Degrees } {
  const dial = DIALS[id];
  if (!dial) throw new Error(`No dial for ${id}`);
  const d = new Pen(dial);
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
  const { every, at: r, high, not, zeroAt, ...lettering } = dial.numbers;
  let numbers = '';
  for (let k = 0; k <= end[0]; k += every) {
    if (same(not, k)) continue;
    const [x, y] = d.at(k === 0 && zeroAt !== undefined ? zeroAt : d.angle(k), r).map((value, i) => (value - (i ? CY : CX)) / dial.radius) as [number, number];
    numbers += d.text(x, y, high, String(k), lettering, ink(k, dial.redNumbers));
  }
  return {
    model: dial.model,
    svg: `${DEFS}${rim(dial)}${dial.under(d)}${marks}${numbers}${dial.over(d)}<g id="needle" style="filter:drop-shadow(1px 2px 1.5px rgb(0 0 0/.55))">${NEEDLES[id]!(d)}</g>`,
    // Past the last mark the needle rests on its stop, a little beyond.
    turn: (rpm) => Math.min(d.angle(Math.max(0, rpm) / 1000), end[1] + 4),
  };
}
