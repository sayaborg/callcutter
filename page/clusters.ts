// Each vehicle's whole cluster around its tachometer: the speedometer, which stays at 0 since nothing moves off, the
// water and fuel gauges, the warning lamps and what holds them; and what moves and lights in it. Units are the
// tachometer's own, whose needle turns at (CX, CY). The photographs it is drawn after are in dials.md.
import { DIALS, NEEDLES, suzuki } from './dials.js';
import { CX, CY, DEFS, Pen, drawDial, n, type Degrees, type Dial, type Lettering } from './pen.js';

/** What the page tells the cluster each time it draws. */
export interface Shown {
  /** Whether the key is on. */
  readonly key: boolean;
  readonly running: boolean;
  readonly rpm: number;
  /** The engine's temperature. */
  readonly kelvin: number;
  /** 0 in neutral. */
  readonly gear: number;
}

type Say = Shown & { /** Seconds since the key went on. */ readonly on: number };

/** When each lamp burns, the key being on. A lamp that never does here (turn, high beam, speed, low fuel) has no entry. */
const LIT = {
  neutral: ({ gear }: Say) => gear === 0,
  /** Oil pressure and charging: there is none until the engine turns. */
  pressure: ({ running }: Say) => !running,
  /** Yamaha's oil level on a two-stroke: tries its bulb whenever in neutral. */
  level: ({ gear }: Say) => gear === 0,
  /** Lit until the wheels turn, which they never do. */
  standing: () => true,
  /** Bulbs tried for a while after the key. */
  two: ({ on }: Say) => on < 2,
  six: ({ on }: Say) => on < 6,
} satisfies Record<string, (say: Say) => boolean>;
type Lamp = keyof typeof LIT;

/** A small needle: where it turns, how far it reaches and where it points. */
interface Gauge {
  readonly x: number;
  readonly y: number;
  readonly long: number;
  readonly wide: number;
  readonly fill: string;
  /** Without current; left where it was if none is given. */
  readonly rest?: Degrees;
  readonly low: Degrees;
  readonly high: Degrees;
  /** What it is seen through, as a path. */
  readonly window?: string;
}

interface Cluster {
  /** x, y, width and height shown. */
  readonly view: readonly [number, number, number, number];
  readonly speed?: { readonly x: number; readonly y: number; readonly dial: Dial; readonly needle: (d: Pen) => string };
  /** Beneath both dials, and over them. */
  readonly body: string;
  readonly front: string;
  readonly water?: Gauge;
  readonly fuel?: Gauge;
  /** Anything else that says something, by the element it changes. */
  readonly say?: (say: Say) => Readonly<Record<string, string>>;
}

/** What a water gauge's C and H stand for; no maker's figure was found. */
const COLD = 313;
const HOT = 393;
/** How full the tank is taken to be. */
const TANK = 0.6;

// ---- What the clusters are drawn with.

const NARROW: Lettering = { font: 'narrow' };
const WHITE = '#e6e8e8';
const DARK = '#121314';
const words = (x: number, y: number, high: number, text: string, lettering: Lettering = NARROW, fill = WHITE): string => {
  const plain = new Pen({ radius: 1 } as Dial, x, y);
  return plain.text(0, 0, high, text, lettering, fill);
};
/** Japanese, in the phone's own lettering. */
const kanji = (x: number, y: number, high: number, text: string, fill = WHITE): string =>
  `<text x="${n(x)}" y="${n(y + high * 0.42)}" font-family="sans-serif" font-size="${n(high)}" font-weight="700" fill="${fill}">${text}</text>`;
const path = (d: string, fill: string, more = ''): string => `<path d="${d}" fill="${fill}" ${more}/>`;
const line = (d: string, stroke: string, width: number, more = ''): string => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${more}/>`;
const box = (x: number, y: number, w: number, h: number, fill: string, round = 2, more = ''): string =>
  `<rect x="${n(x - w / 2)}" y="${n(y - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${round}" fill="${fill}" ${more}/>`;
const disc = (x: number, y: number, r: number, fill: string, more = ''): string => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${more}/>`;
const poly = (points: readonly (readonly [number, number])[], fill: string, more = ''): string => path(`M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`, fill, more);
const HULL = 'fill="#1b1c1e" stroke="#3b3d40" stroke-width="2" stroke-linejoin="round"';
const hull = (d: string): string => `<path d="${d}" ${HULL}/>`;

/** Its glass as seen unlit, and over it as seen lit. */
const lamp = (kind: Lamp | undefined, off: string, on: string): string => off + (kind ? `<g class="lamp" data-lamp="${kind}">${on}</g>` : '');
type Colour = 'red' | 'amber' | 'green' | 'blue';
const OFF: Readonly<Record<Colour, string>> = { red: '#4a1015', amber: '#6b3e0c', green: '#10312a', blue: '#142a63' };
const ON: Readonly<Record<Colour, string>> = { red: '#ff2d23', amber: '#ffae1a', green: '#2dff9b', blue: '#3f8cff' };
const lens = (x: number, y: number, r: number, colour: Colour, kind?: Lamp, more = ''): string =>
  lamp(kind, disc(x, y, r, OFF[colour], more) + disc(x - r * 0.3, y - r * 0.35, r * 0.28, 'rgb(255 255 255/.16)'), disc(x, y, r * 1.9, `url(#glow-${colour})`) + disc(x, y, r, ON[colour]));
const plate = (x: number, y: number, w: number, h: number, colour: Colour, kind?: Lamp, off = OFF[colour]): string =>
  lamp(kind, box(x, y, w, h, off), box(x, y, w * 1.7, h * 2, `url(#glow-${colour})`) + box(x, y, w, h, ON[colour]));
const GLOWS = `<defs>${(Object.keys(ON) as Colour[]).map((colour) => `<radialGradient id="glow-${colour}"><stop offset=".35" stop-color="${ON[colour]}" stop-opacity=".55"/><stop offset="1" stop-color="${ON[colour]}" stop-opacity="0"/></radialGradient>`).join('')}</defs>`;

/** A drum counter, `dark` drums and one light, all at 0: how far each has gone nobody knows. */
const counter = (x: number, y: number, drums: number, high: number, last: 'white' | 'cream' | 'none' = 'white'): string => {
  const pitch = high * 0.86;
  let out = box(x, y, pitch * drums + 3, high * 1.35, '#060607', 1);
  for (let i = 0; i < drums; i++) {
    const at = x + (i - (drums - 1) / 2) * pitch;
    const light = i === drums - 1 && last !== 'none';
    if (light) out += box(at, y, pitch, high * 1.3, last === 'cream' ? '#e6cf96' : '#dcdcd6', 0.5);
    out += words(at, y, high * 0.78, '0', { font: 'medium' }, light ? '#141414' : '#eceeee');
  }
  return out;
};
/** A round dial's needle root and the gauge's own small dial. */
const gaugeNeedle = (id: string, { x, y, long, wide, fill, window }: Gauge): string => {
  const needle = `<path id="${id}" d="M${n(x - wide)} ${n(y + long * 0.12)}L${n(x - wide * 0.55)} ${n(y - long)}H${n(x + wide * 0.55)}L${n(x + wide)} ${n(y + long * 0.12)}Z" fill="${fill}" style="transform-origin:${n(x)}px ${n(y)}px;transition:transform .9s"/>`;
  return window ? `<clipPath id="${id}-window"><path d="${window}"/></clipPath><g clip-path="url(#${id}-window)">${needle}</g>` : needle;
};
/** A point on a circle, clockwise from the top. */
const polar = (x: number, y: number, a: Degrees, r: number): string => `${n(x + r * Math.sin((a * Math.PI) / 180))} ${n(y - r * Math.cos((a * Math.PI) / 180))}`;
const arc = (x: number, y: number, r: number, from: Degrees, to: Degrees): string => `M${polar(x, y, from, r)}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${polar(x, y, to, r)}`;
const ray = (x: number, y: number, a: Degrees, from: number, to: number): string => `M${polar(x, y, a, from)}L${polar(x, y, a, to)}`;
const hood = (x: number, y: number, r: number): string => disc(x, y, r, 'url(#plastic)', 'stroke="#3b3d40" stroke-width="1.5"') + disc(x, y, r - 6, '#0a0a0b');
const bolt = (x: number, y: number, r = 5): string => disc(x, y, r, '#0d0e0f', 'stroke="#55585b" stroke-width="1.2"');
const keyhole = (x: number, y: number, r: number): string => disc(x, y, r, '#9a9da0', 'stroke="#2a2b2d" stroke-width="2"') + disc(x, y, r * 0.66, '#c7cacc') + box(x, y, r * 0.2, r * 0.8, '#1a1b1c', 1);

/** What the lamps' pictures are of, on a 24 square. */
const ICONS = {
  oil: 'M2 9H6V12L15 10L22 8L15 17H5V12M8 9V7M6 7H11M22 12V14',
  turn: 'M3 12L9 6V10H15V6L21 12L15 18V14H9V18Z',
  left: 'M4 12L12 5V9H20V15H12V19Z',
  right: 'M20 12L12 5V9H4V15H12V19Z',
  beam: 'M10 6Q2 6 2 12Q2 18 10 18ZM13 7H22M13 10.5H22M13 14H22M13 17H22',
  neutral: 'M7 19V5L17 19V5',
  charge: 'M3 8H21V18H3ZM6 8V5H9V8M15 8V5H18V8M6 13H10M14 13H18M16 11V15',
  engine: 'M6 9H9V7H15V9H18L20 11V17H11L8 15H6ZM3 10V14M3 12H6M20 13H22',
  brake: 'M12 6A6 6 0 1 1 12 18A6 6 0 1 1 12 6M12 8V13M12 15V16M4 7Q1 12 4 17M20 7Q23 12 20 17',
  belt: 'M12 4A2 2 0 1 1 12 8A2 2 0 1 1 12 4M8 20V11Q12 8 16 11V20M16 11L8 18',
  door: 'M9 3H15L16 9V20H8V9ZM8 11L3 14M16 11L21 14',
  trunk: 'M3 15V12L8 11L11 8H15L20 12V15ZM15 8L20 4',
  fuel: 'M5 20V5H13V20ZM5 10H13M13 12H16V17H19V9L16 6',
  water: 'M12 3V14M12 5H16M12 9H16M3 16Q6 14 9 16T15 16T21 16M3 20Q6 18 9 20T15 20T21 20',
  warning: 'M12 4L22 20H2ZM12 10V15M12 17V18',
} as const;
const icon = (x: number, y: number, size: number, name: keyof typeof ICONS, stroke: string, width = 1.8): string => {
  const s = size / 24;
  return `<path transform="translate(${n(x - 12 * s)} ${n(y - 12 * s)}) scale(${n(s)})" d="${ICONS[name]}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
};

/** A speedometer that repeats much of its tachometer. */
const speedometer = (id: string, more: Partial<Dial> & Pick<Dial, 'scale' | 'marks' | 'numbers' | 'over'>): Dial => {
  const plain = { redFrom: undefined, redMarks: undefined, redNumbers: undefined, skip: undefined, extra: undefined, short: undefined, marksTo: undefined };
  return { ...DIALS[id]!, ...plain, under: () => '', ...more };
};
/** Counters above and below the hub. */
const counters = (d: Pen, up: number, down: number, high: number, trip = 4, last: 'white' | 'cream' = 'white', total = 6): string =>
  counter(d.cx, d.cy - up * d.dial.radius, total, high, last) + counter(d.cx, d.cy + down * d.dial.radius, trip, high, last);

const between = (distance: number): number => CX - distance / 2;

// ---- The clusters.

const CBX = between(342);
const XJR = between(342);
const JADE = between(248);
const BALIUS = between(272);
const HAWK = between(295);
const GS = between(316);
const VT = CX - 145;
const GT = between(289);
const KH = between(329);
const RZ = between(382);
const APE = CX + 183;
const EK_SPEED = { x: CX + 240, y: CY - 24 };
const EK_SMALL = { x: CX + 479, y: CY + 2 };

const jadeWater = { x: CX - 0.82 * 97, y: CY + 0.73 * 97 };
const vtWindow = `M${VT - 23} ${CY + 33}H${VT + 23}L${VT + 38} ${CY + 68}H${VT - 38}Z`;

const CLUSTERS: Readonly<Record<string, Cluster>> = {
  CBX400F_1981: {
    view: [CBX - 292, 0, 584, 336],
    speed: {
      x: CBX - 171, y: CY,
      dial: speedometer('CBX400F_1981', {
        scale: [[0, -118], [18, 124]],
        marks: [{ every: 1, to: 0.9, width: 1.3 }, { every: 2, to: 0.84, width: 2.8 }],
        numbers: { font: 'narrow', wide: 0.95, bold: 0.03, every: 2, times: 10, at: 0.7, high: 0.125 },
        under: (d) => d.band(8, 18, 1, 0.965, d.dial.red),
        over: (d) => d.screws(0.3) + counters(d, 0.33, 0.33, 12) + d.text(0, 0.62, 0.13, 'km/h', { font: 'helvetica' }) + d.maker('NIPPON SEIKI JAPAN', 0.95, 0.042),
      }),
      needle: NEEDLES['CBX400F_1981']!,
    },
    body: hull(`M${CBX - 90} ${CY - 50}Q${CBX - 60} ${CY - 12} ${CBX - 40} ${CY - 10}H${CBX + 40}Q${CBX + 60} ${CY - 12} ${CBX + 90} ${CY - 50}L${CBX + 240} ${CY + 80}L${CBX + 214} ${CY + 154}L${CBX + 166} ${CY + 172}L${CBX + 52} ${CY + 212}Q${CBX + 42} ${CY + 212} ${CBX + 38} ${CY + 196}Q${CBX} ${CY + 146} ${CBX - 38} ${CY + 196}Q${CBX - 42} ${CY + 212} ${CBX - 52} ${CY + 212}L${CBX - 166} ${CY + 172}L${CBX - 214} ${CY + 154}L${CBX - 240} ${CY + 80}Z`),
    front: disc(CBX, CY + 85, 65, 'url(#plastic)', 'stroke="#3b3d40" stroke-width="1.5"') + disc(CBX, CY + 85, 54, '#131313')
      + line(arc(CBX, CY + 103, 52, -42, -30), '#ee9434', 11) + [-20, -8, 4, 16, 28].map((a) => line(arc(CBX, CY + 103, 56, a - 4, a + 4), '#ee9434', 4)).join('') + line(ray(CBX, CY + 103, 40, 48, 58), '#ee9434', 3)
      + words(CBX - 28, CY + 85, 10, 'RES', { font: 'narrow', bold: 0.03 }, '#ee9434') + words(CBX + 33, CY + 82, 10, 'F', { font: 'narrow', bold: 0.03 }, '#ee9434') + words(CBX + 2, CY + 91, 6.5, 'FUEL', { font: 'helvetica' }, '#ee9434')
      + [-1, 1].map((side) => {
        const p = (x: number, y: number): readonly [number, number] => [CBX + side * x, CY + y];
        const [turn, top, low] = side < 0 ? (['L TURN', 'OIL', ''] as const) : (['R TURN', 'NEUTRAL', 'HIGH BEAM'] as const);
        const upper = [p(100, 131), p(66, 117), p(58, 154), p(100, 160)] as const;
        const lower = [p(100, 163), p(57, 158), p(48, 199), p(100, 183)] as const;
        return poly([p(150, 152), p(66, 114), p(46, 203), p(146, 172)], '#08080a', 'stroke="#4a4c4f" stroke-width="3" stroke-linejoin="round"')
          + poly([p(147, 153), p(103, 133), p(103, 182), p(143, 170)], '#3a240e') + words(CBX + side * 122, CY + 158, 6.6, turn)
          + (side < 0
            ? lamp('pressure', poly(upper, '#2a1013'), poly(upper, ON.red)) + poly(lower, '#2a1013') + kanji(CBX - 76, CY + 176, 9, '速度警告燈')
            : lamp('neutral', poly(upper, '#10201c'), poly(upper, ON.green)) + poly(lower, '#152250') + words(CBX + 76, CY + 176, 6.6, low, { font: 'narrow', wide: 0.85 }))
          + words(CBX + side * 80, CY + 141, 7, top, { font: 'narrow', wide: 0.95 });
      }).join(''),
    fuel: { x: CBX, y: CY + 103, long: 46, wide: 3.4, fill: '#ee4327', rest: -57, low: -36, high: 40 },
  },
  XJR400_1993: {
    view: [XJR - 292, 0, 584, 344],
    speed: {
      x: XJR - 171, y: CY,
      dial: speedometer('XJR400_1993', {
        scale: [[0, -116], [2, -92], [18, 116]],
        marks: [{ every: 1, to: 0.93, width: 1.5 }, { every: 2, to: 0.87, width: 2.8 }],
        numbers: { font: 'square', wide: 0.68, bold: 0.1, every: 2, times: 10, at: 0.7, high: 0.105 },
        over: (d) => d.screws(0.42) + counters(d, 0.33, 0.36, 12) + d.text(0, 0.72, 0.085, 'km/h', { font: 'square', wide: 0.7, bold: 0.08 }) + d.circle(0, 0, 0.16, '#383736'),
      }),
      needle: NEEDLES['XJR400_1993']!,
    },
    body: path(`M${XJR - 80} 100H${XJR + 80}V${CY + 110}L${XJR + 200} ${CY + 130}V${CY + 180}L${XJR + 92} ${CY + 216}H${XJR + 74}Q${XJR} ${CY + 112} ${XJR - 74} ${CY + 216}H${XJR - 92}L${XJR - 200} ${CY + 180}V${CY + 130}L${XJR - 80} ${CY + 110}Z`, '#141516', 'stroke="#303234" stroke-width="2"'),
    front: path(`M${XJR - 46} ${CY + 40}H${XJR + 46}L${XJR + 78} ${CY + 114}Q${XJR} ${CY + 126} ${XJR - 78} ${CY + 114}Z`, '#27282a', 'stroke="#3d3f41" stroke-width="1.5" stroke-linejoin="round"')
      + path(`M${XJR - 38} ${CY + 48}H${XJR + 38}L${XJR + 62} ${CY + 108}H${XJR - 62}Z`, '#0c0c0d')
      + words(XJR + 26, CY + 73, 8, 'FUEL', { font: 'square', wide: 0.7, bold: 0.08 }) + words(XJR - 44, CY + 98, 10, 'E', { font: 'square', wide: 0.8 }) + words(XJR + 44, CY + 98, 10, 'F', { font: 'square', wide: 0.8 })
      + poly([[XJR - 30, CY + 104], [XJR - 17, CY + 90], [XJR - 9, CY + 90], [XJR - 13, CY + 104]], '#cb2330')
      + [-7, 5, 17].map((x) => poly([[XJR + x, CY + 104], [XJR + x + 1, CY + 90], [XJR + x + 9, CY + 90], [XJR + x + 10, CY + 104]], WHITE)).join('')
      + ([[-1, 'TURN', 'amber', 'OIL', 'red'], [1, 'NEUTRAL', 'green', 'HIGH BEAM', 'blue']] as const).map(([side, outer, one, inner, two]) =>
        poly([[XJR + side * 254, CY + 160], [XJR + side * 112, CY + 136], [XJR + side * 88, CY + 222], [XJR + side * 214, CY + 222]], '#b9bbbb', 'stroke="#1a1b1c" stroke-width="4" stroke-linejoin="round"')
        + bolt(XJR + side * 233, CY + 170) + bolt(XJR + side * 104, CY + 206)
        + ([[195, 182, one, outer], [138, 172, two, inner]] as const).map(([x, y, colour, text]) =>
          disc(XJR + side * x, CY + y, 22, 'url(#chrome)') + lens(XJR + side * x, CY + y, 17, colour, colour === 'green' ? 'neutral' : undefined) + words(XJR + side * x, CY + y + 31, 8, text, { font: 'narrow', wide: 0.85 }, DARK)).join('')).join(''),
    fuel: { x: XJR, y: CY + 62, long: 40, wide: 2.6, fill: '#f1ebd2', rest: 226, low: 217, high: 137, window: `M${XJR - 38} ${CY + 48}H${XJR + 38}L${XJR + 62} ${CY + 108}H${XJR - 62}Z` },
  },
  JADE_1991: {
    view: [JADE - 244, 0, 488, 316],
    speed: {
      x: JADE - 124, y: CY,
      dial: speedometer('JADE_1991', {
        scale: [[0, -92], [2, -72], [18, 126]],
        marks: [{ every: 0.5, to: 0.86, width: 1 }, { every: 1, to: 0.84, width: 1.6 }, { every: 2, to: 0.81, width: 2.2 }],
        skip: [0.5],
        numbers: { font: 'square', wide: 0.72, bold: 0.07, every: 2, times: 10, at: 0.65, high: 0.105 },
        over: (d) => d.screws(0.38) + counter(d.cx, d.cy - 24, 6, 12) + counter(d.cx + 8, d.cy + 34, 4, 12) + d.text(-0.42, 0.2, 0.09, 'km/h', { font: 'square', wide: 0.85, bold: 0.05 })
          + d.text(0, 0.56, 0.055, 'SIDE', { font: 'square' }) + d.text(0, 0.64, 0.055, 'STAND', { font: 'square' }) + d.circle(0, 0.79, 0.075, '#5a4a17', 'stroke="#111" stroke-width="1.5"') + d.circle(0, 0, 0.17, '#222'),
      }),
      needle: NEEDLES['JADE_1991']!,
    },
    body: hull(`M${JADE - 60} ${CY - 78}Q${JADE} ${CY - 40} ${JADE + 60} ${CY - 78}L${JADE + 190} ${CY + 128}L${JADE + 170} ${CY + 190}H${JADE + 50}Q${JADE} ${CY + 110} ${JADE - 50} ${CY + 190}H${JADE - 170}L${JADE - 190} ${CY + 128}Z`),
    front: path(`M${JADE - 178} ${CY + 124}L${JADE - 40} ${CY + 118}Q${JADE - 24} ${CY + 98} ${JADE - 22} ${CY + 70}H${JADE + 22}Q${JADE + 24} ${CY + 98} ${JADE + 40} ${CY + 118}L${JADE + 178} ${CY + 124}L${JADE + 158} ${CY + 192}H${JADE + 44}Q${JADE + 42} ${CY + 144} ${JADE} ${CY + 144}Q${JADE - 42} ${CY + 144} ${JADE - 44} ${CY + 192}H${JADE - 158}Z`, '#a9abad', 'stroke="#2c2d2f" stroke-width="2" stroke-linejoin="round"')
      + box(JADE, CY + 97, 32, 26, '#8f9194', 2, 'stroke="#6b6d70"')
      + ([[-128, 'red', 'OIL', ''], [-77, 'amber', 'TURN', ''], [77, 'green', 'NEU-', 'TRAL'], [128, 'blue', 'HIGH', 'BEAM']] as const).map(([x, colour, one, two]) =>
        disc(JADE + x, CY + 152, 19, '#1b1c1e') + lens(JADE + x, CY + 152, 16, colour, colour === 'red' ? 'pressure' : colour === 'green' ? 'neutral' : undefined)
        + words(JADE + x, CY + (two ? 148 : 152), 6, one, { font: 'square', wide: 0.8 }, '#d9dcdc') + (two ? words(JADE + x, CY + 157, 6, two, { font: 'square', wide: 0.8 }, '#d9dcdc') : '')).join(''),
    water: { ...jadeWater, long: 40, wide: 2.2, fill: '#f6f3e8', rest: 95, low: 78.5, high: 7, window: `M${CX - 101} ${CY}A101 101 0 0 0 ${CX} ${CY + 101}V${CY}Z` },
  },
  BALIUS_1991: {
    view: [BALIUS - 256, 0, 512, 356],
    speed: {
      x: BALIUS - 136, y: CY,
      dial: speedometer('BALIUS_1991', {
        scale: [[0, -179], [2, -163], [18, 59.5]],
        marks: [{ every: 0.5, to: 0.93, width: 1 }, { every: 1, to: 0.89, width: 1.4 }, { every: 2, to: 0.855, width: 2.4 }],
        skip: [0.5, 1.5],
        numbers: { font: 'roboto', wide: 0.9, every: 2, times: 10, at: 0.7, high: 0.12, zeroAt: -180 },
        over: (d) => d.screws(0.3) + counter(d.cx, d.cy - 27, 6, 12) + counter(d.cx, d.cy + 32, 4, 12) + d.text(0.56, 0.38, 0.1, 'km/h', { font: 'roboto', wide: 0.86 }),
      }),
      needle: NEEDLES['BALIUS_1991']!,
    },
    body: path(`M${BALIUS - 46} ${CY + 20}H${BALIUS + 46}L${BALIUS + 90} ${CY + 160}H${BALIUS - 90}Z`, '#1d1e20'),
    front: path(`M${BALIUS - 140} ${CY + 150}Q${BALIUS} ${CY + 128} ${BALIUS + 140} ${CY + 150}Q${BALIUS + 156} ${CY + 152} ${BALIUS + 152} ${CY + 190}Q${BALIUS + 148} ${CY + 208} ${BALIUS + 100} ${CY + 212}Q${BALIUS} ${CY + 244} ${BALIUS - 100} ${CY + 212}Q${BALIUS - 148} ${CY + 208} ${BALIUS - 152} ${CY + 190}Q${BALIUS - 156} ${CY + 152} ${BALIUS - 140} ${CY + 150}Z`, '#26272a', 'stroke="#45474a" stroke-width="2"')
      + disc(BALIUS, CY + 181, 38, '#3b3d40') + keyhole(BALIUS, CY + 181, 30)
      + [-1, 1].map((side) => box(BALIUS + side * 99, CY + 180, 88, 48, '#1a1b1d', 8, 'stroke="#4a4c4f"')).join('')
      + ([[-121, 'red', 'oil', 'pressure'], [-77, 'amber', 'turn', undefined], [77, 'green', 'neutral', 'neutral'], [121, 'blue', 'beam', undefined]] as const).map(([x, colour, name, kind]) =>
        lamp(kind, box(BALIUS + x, CY + 180, 25, 36, OFF[colour], 9), box(BALIUS + x, CY + 180, 46, 64, `url(#glow-${colour})`) + box(BALIUS + x, CY + 180, 25, 36, ON[colour], 9)) + icon(BALIUS + x, CY + 180, 18, name, colour === 'amber' ? '#f3d9a4' : '#d7dadb')).join(''),
  },
  ZX25R_2020: {
    view: [CX - 212, -16, 506, 268],
    body: (() => {
      const outer: readonly (readonly [number, number])[] = [[-66, -116], [-128, -112], [-192, -44], [-200, 14], [-168, 96], [-102, 126], [-66, 112], [62, 114], [112, 128], [232, 98], [272, 62], [286, 0], [272, -92], [232, -126], [92, -146], [62, -116]];
      const at = (k: number) => outer.map(([x, y]) => [CX + x * k + (1 - k) * 40, CY + y * k] as const);
      return poly(at(1), '#0d0e0f', 'stroke="#2e3032" stroke-width="3" stroke-linejoin="round"') + poly(at(0.95), '#3f4245', 'stroke="#64686b" stroke-width="1.5"') + poly(at(0.89), '#1a1b1d', 'stroke="#0b0b0c" stroke-width="2"') + poly(at(0.87), '#46494c') + disc(CX, CY, 113, '#1a1b1d', 'stroke="#5b5f62" stroke-width="2"');
    })(),
    front: (() => {
      const cell = (x: number, y: number, name: keyof typeof ICONS | 'KTRC' | 'ABS' | '', colour: Colour, kind?: Lamp): string => {
        const draw = (ink: string): string => name === 'KTRC' || name === 'ABS' ? words(CX + x, CY + y, 5.6, name, { font: 'tech', wide: name === 'KTRC' ? 0.75 : 0.95 }, ink) : name ? icon(CX + x, CY + y, 14, name, ink, 2.2) : '';
        return lamp(kind, box(CX + x, CY + y, 21, 15, '#101112', 2, 'stroke="#5c6063" stroke-width=".8"') + draw('#3c3f42'), draw(ON[colour]));
      };
      const ink = '#101116';
      const small = (x: number, y: number, high: number, text: string, more: Partial<Lettering> = {}): string => words(CX + x, CY + y, high, text, { font: 'tech', ...more }, ink);
      const fuel = [0, 1, 2, 3, 4, 5].map((i) => line(arc(CX, CY, 128, 58 + i * 4.7, 61.8 + i * 4.7), ink, 12, i / 6 < 1 - TANK ? 'opacity=".12"' : '')).join('');
      const water = [0, 1, 2, 3, 4, 5].map((i) => line(arc(CX, CY, 125, 121 - i * 5, 116.8 - i * 5), ink, 5, `data-water="${i}"`)).join('');
      const screen = `M${CX + 100} ${CY - 70}L${CX + 226} ${CY - 62}L${CX + 236} ${CY + 2}L${CX + 226} ${CY + 66}L${CX + 100} ${CY + 70}Q${CX + 132} ${CY} ${CX + 100} ${CY - 70}Z`;
      return cell(-139, -58, 'KTRC', 'amber') + cell(-149, -38, 'engine', 'amber', 'pressure') + cell(-126, -26, 'warning', 'amber') + cell(-154, -17, 'beam', 'blue') + cell(-143, 4, 'neutral', 'green', 'neutral') + cell(-152, 25, 'ABS', 'amber', 'standing') + cell(-120, 8, '', 'amber') + cell(-142, 46, '', 'amber') + cell(-130, 66, '', 'amber')
        + cell(-116, -82, 'left', 'green') + cell(112, -96, 'right', 'green') 
        + lamp('pressure', poly([[CX + 108, CY + 84], [CX + 142, CY + 80], [CX + 134, CY + 98], [CX + 106, CY + 102]], '#3d1014', 'stroke="#111" stroke-width="2"'), disc(CX + 122, CY + 91, 30, 'url(#glow-red)') + poly([[CX + 108, CY + 84], [CX + 142, CY + 80], [CX + 134, CY + 98], [CX + 106, CY + 102]], ON.red))
        + path(screen, '#8b8e96') + `<g id="screen"><path d="M${CX + 0.42 * 73} ${CY - 7.3}L${CX + 46.7} ${CY - 36.5}L${CX + 84} ${CY - 40.2}L${CX + 89.8} ${CY - 26.3}L${CX + 92} ${CY}L${CX + 88.3} ${CY + 26.3}L${CX + 79.6} ${CY + 48.2}L${CX + 49.6} ${CY + 55.5}L${CX + 35.8} ${CY + 36.5}Z" fill="#dfe2ee"/><path d="${screen}" fill="#dfe2ee"/>`
        + small(64, -30, 6.2, 'GEAR', { bold: 0.04 }) + words(CX + 63, CY - 9, 23, '1', { font: 'tech', wide: 1.1, slant: 6, bold: 0.12 }, '#0b0b0d').replace('<text', '<text id="gear"')
        + line(`M${CX + 38} ${CY + 14}H${CX + 74}L${CX + 80} ${CY + 7}H${CX + 91}`, ink, 1) + small(51, 21, 4, 'CLOCK') + words(CX + 66, CY + 35, 12.4, '', { font: 'tech', bold: 0.06 }, '#0b0b0d').replace('<text', '<text id="clock"')
        + fuel + water + small(125, -63, 5.5, 'F') + icon(CX + 135, CY - 62, 9, 'fuel', ink, 2) + small(141, -13, 5.5, 'E') + small(136, -3, 5.5, 'H') + small(122, 58, 5.5, 'C') + icon(CX + 131, CY + 47, 10, 'water', ink, 2)
        + `<g class="lamp" data-lamp="pressure">${icon(CX + 136, CY + 60, 11, 'oil', ink, 2)}</g>`
        + small(168, -49, 5, 'TRIP A') + small(205, -52, 11, '0.0', { slant: 6 }) + small(217, -41, 4, 'km') + line(`M${CX + 146} ${CY - 41}H${CX + 184}L${CX + 188} ${CY - 37}H${CX + 224}`, ink, 1)
        + words(CX + 206, CY - 16, 31, '0', { font: 'tech', wide: 0.95, slant: 6, bold: 0.12 }, '#0b0b0d') + small(218, 9, 5, 'km/h')
        + line(`M${CX + 140} ${CY + 5}H${CX + 194}L${CX + 199} ${CY + 15}H${CX + 234}`, ink, 1) + small(153, 12, 3.8, 'POWER') + small(174, 12, 3.8, 'KTRC') + small(191, 12, 3.8, 'KQS')
        + small(154, 28, 14, 'F', { bold: 0.08, slant: 6 }) + small(173, 29, 11, '1', { slant: 6 }) + small(188, 25, 4.6, 'AV') + small(210, 33, 9, '--.-') + small(217, 47, 4.4, 'km/L') + '</g>'
        + [-56, 58].map((y) => disc(CX - 112, CY + y, 10, '#17181a', 'stroke="#5c6063" stroke-width="1.5"')).join('');
    })(),
    say: ({ key, kelvin, gear }) => ({ screen: key ? 'on' : 'off', gear: gear ? String(gear) : 'N', water: String(Math.max(1, Math.min(6, Math.ceil((6 * (kelvin - COLD)) / (HOT - COLD))))) }),
  },
  CB400T_1977: {
    view: [HAWK - 272, -10, 544, 288],
    speed: {
      x: HAWK - 147.5, y: CY,
      dial: speedometer('CB400T_1977', {
        scale: [[0, -117.5], [18, 130]],
        marks: [{ every: 0.2, to: 0.9, width: 1.1 }, { every: 2, to: 0.85, width: 2.3 }],
        skip: [0.2, 0.4],
        numbers: { font: 'narrow', wide: 0.84, bold: 0.03, every: 2, times: 10, at: 0.7, high: 0.125 },
        over: (d) => d.screws(0.33) + counters(d, 0.4, 0.38, 11, 4) + d.text(0, 0.66, 0.1, 'km/h', { font: 'helvetica', wide: 1.05 }) + d.maker('NIPPON SEIKI', 0.93, 0.045),
      }),
      needle: NEEDLES['CB400T_1977']!,
    },
    body: hull(`M${HAWK - 147} -4Q${HAWK} -22 ${HAWK + 147} -4L${HAWK + 180} ${CY + 112}L${HAWK + 60} ${CY + 122}Q${HAWK + 40} ${CY + 130} ${HAWK + 38} ${CY + 140}H${HAWK - 38}Q${HAWK - 40} ${CY + 130} ${HAWK - 60} ${CY + 122}L${HAWK - 180} ${CY + 112}Z`)
      + hood(HAWK - 147.5, CY, 121) + hood(CX, CY, 121),
    front: disc(HAWK, CY + 126, 34, '#1b1c1e', 'stroke="#3b3d40" stroke-width="2"') + keyhole(HAWK, CY + 126, 25) + bolt(HAWK - 60, CY - 114, 8) + bolt(HAWK + 60, CY - 114, 8)
      + box(HAWK, CY - 2, 54, 172, '#26272a', 4, 'stroke="#46484b" stroke-width="1.5"')
      + ([[-66, 'TURN', 'amber', undefined], [-26, 'OIL', 'red', 'pressure'], [14, 'NEUTRAL', 'green', 'neutral'], [54, 'HIGH BEAM', 'blue', undefined]] as const).map(([y, text, colour, kind]) =>
        plate(HAWK, CY + y, 38, 21, colour, kind, colour === 'amber' ? '#8a5210' : OFF[colour]) + words(HAWK, CY + y, 7, text, { font: 'narrow', wide: text.length > 6 ? 0.72 : 0.9 }) + box(HAWK, CY + y + 18, 40, 5, '#1a1b1d')).join(''),
  },
  GS400_1976: {
    view: [GS - 282, 0, 564, 340],
    speed: {
      x: GS - 158, y: CY,
      dial: speedometer('GS400_1976', {
        scale: [[0, -119.5], [18, 127]],
        marks: [{ every: 0.5, to: 0.9, width: 1.2 }, { every: 1, to: 0.86, width: 1.8 }, { every: 2, to: 0.83, width: 3 }],
        redMarks: 8,
        numbers: { font: 'narrow', wide: 0.88, bold: 0.02, every: 2, times: 10, at: 0.68, high: 0.13 },
        under: (d) => d.band(8, 18, 1, 0.975, d.dial.red),
        over: (d) => d.screws(0.3) + counters(d, 0.37, 0.4, 12) + d.text(0, -0.17, 0.09, 'km/h', { font: 'narrow' }) + suzuki(d, 0.68, 0.13, d.dial.ink) + d.maker('NIPPON SEIKI JAPAN', 0.9, 0.045),
      }),
      needle: NEEDLES['GS400_1976']!,
    },
    body: hull(`M${GS - 60} ${CY - 78}Q${GS} ${CY - 116} ${GS + 60} ${CY - 78}L${GS + 70} ${CY + 60}L${GS + 122} ${CY + 108}V${CY + 150}L${GS + 98} ${CY + 166}L${GS + 88} ${CY + 218}H${GS - 88}L${GS - 98} ${CY + 166}L${GS - 122} ${CY + 150}V${CY + 108}L${GS - 70} ${CY + 60}Z`),
    front: box(GS, CY + 6, 50, 188, '#0b0b0d', 4, 'stroke="#cfd2d2" stroke-width="2"')
      + ([[-68, 'HIGH BEAM', 'blue', undefined], [-24, 'TURN', 'amber', undefined], [16, 'NEUTRAL', 'green', 'neutral']] as const).map(([y, text, colour, kind]) =>
        plate(GS, CY + y, 34, 17, colour, kind, colour === 'amber' ? '#2c1a0c' : '#0e1418') + words(GS, CY + y + 17, 6.4, text, { font: 'narrow', wide: 0.9 })).join('')
      + words(GS, CY + 62, 20, '8', { font: 'tech', wide: 0.85, slant: 6 }, '#1d1011') + `<g class="lamp" data-lamp="gear">${words(GS, CY + 62, 20, '', { font: 'tech', wide: 0.85, slant: 6, bold: 0.06 }, ON.red).replace('<text', '<text id="gear"')}</g>`
      + words(GS, CY + 81, 5.6, 'GEAR') + words(GS, CY + 90, 5.6, 'POSITION')
      + disc(GS - 53, CY + 164, 31, 'url(#chrome)') + lens(GS - 53, CY + 164, 24, 'red') + kanji(GS - 53, CY + 127, 11, '速度警告灯') + keyhole(GS + 38, CY + 160, 30),
    say: ({ gear }) => ({ gear: gear ? String(gear) : '' }),
  },
  VT250F_1982: {
    view: [CX - 436, -14, 588, 276],
    speed: {
      x: CX - 286, y: CY,
      dial: speedometer('VT250F_1982', {
        scale: [[0, -92], [2, -72], [16, 129], [17, 142]],
        marks: [{ every: 0.5, to: 0.92, width: 1.2 }, { every: 1, to: 0.88, width: 1.7 }, { every: 2, to: 0.85, width: 2.6 }],
        skip: [0.5, 1.5], redMarks: 7.9,
        numbers: { font: 'narrow', wide: 0.86, bold: 0.03, every: 2, times: 10, at: 0.7, high: 0.118, to: 16 },
        under: (d) => {
          const lines: string[] = [];
          for (let k = -2; k <= 2; k++) lines.push(`M${d.cx + 33 * k} 14V222`);
          for (let k = -5; k <= 5; k++) lines.push(`M${d.cx - 104} ${d.cy + 19 * k}H${d.cx + 104}`);
          return `<clipPath id="speed-face"><circle cx="${d.cx}" cy="${d.cy}" r="102"/></clipPath><path d="${lines.join('')}" stroke="#8d8d86" stroke-width=".5" opacity=".7" clip-path="url(#speed-face)"/>`;
        },
        over: (d) => d.screws(0.32) + counter(d.cx, d.cy - 27, 6, 11) + counter(d.cx, d.cy + 40, 4, 11) + d.text(-0.68, 0.36, 0.085, 'km/h', { font: 'narrow', wide: 1.05 }) + d.text(0, 0.95, 0.045, 'NIPPON SEIKI', { font: 'medium' }),
      }),
      needle: NEEDLES['VT250F_1982']!,
    },
    body: `<path d="M${CX - 388} -2H${CX + 6}A126 126 0 0 1 ${CX + 40} ${CY + 122}Q${CX} ${CY + 138} ${CX - 40} ${CY + 126}Q${CX - 62} ${CY + 116} ${CX - 80} ${CY + 116}H${CX - 190}Q${CX - 200} ${CY + 100} ${CX - 214} ${CY + 100}T${CX - 238} ${CY + 124}H${CX - 416}Q${CX - 428} ${CY + 124} ${CX - 427} ${CY + 108}L${CX - 414} 24Q${CX - 410} -2 ${CX - 388} -2Z" fill="#1c1d1f" stroke="#b7bcbe" stroke-width="4" stroke-linejoin="round"/>`,
    front: path(`M${VT - 40} ${CY - 100}H${VT + 40}L${VT + 33} ${CY - 62}V${CY + 4}L${VT + 60} ${CY + 74}H${VT - 60}L${VT - 33} ${CY + 4}V${CY - 62}Z`, '#26272a', 'stroke="#0c0c0d" stroke-width="2"')
      + box(VT, CY - 48, 62, 96, '#0e0e10', 2)
      + ([[-78, 'OIL', 'red', 'pressure'], [-48, 'HIGH BEAM', 'blue', undefined], [-17, 'NEUTRAL', 'green', 'neutral']] as const).map(([y, text, colour, kind]) =>
        plate(VT, CY + y, 56, 22, colour, kind, '#17181b') + words(VT, CY + y, 7.6, text, { font: 'narrow', wide: 0.95 })).join('')
      + words(VT, CY + 23, 10, 'TEMP', { font: 'narrow', bold: 0.04 }) + path(vtWindow, '#09090a', 'stroke="#3d3f42" stroke-width="1.5"')
      + poly([[VT - 22, CY + 56], [VT - 17, CY + 56], [VT - 20, CY + 65], [VT - 26, CY + 65]], '#2f62b5') + poly([[VT - 16, CY + 58], [VT - 6, CY + 58], [VT - 6, CY + 55], [VT + 14, CY + 55], [VT + 17, CY + 65], [VT - 19, CY + 65]], '#23805a') + poly([[VT + 15, CY + 55], [VT + 21, CY + 55], [VT + 26, CY + 65], [VT + 19, CY + 65]], '#ea4a30')
      + words(VT - 23, CY + 48, 8, 'C') + words(VT + 21, CY + 48, 8, 'H'),
    water: { x: VT, y: CY + 12, long: 45, wide: 2.8, fill: '#f0453f', rest: 214, low: 205, high: 154, window: vtWindow },
  },
  GT380_1972: {
    view: [GT - 268, -4, 536, 256],
    speed: {
      x: GT - 144.5, y: CY,
      dial: speedometer('GT380_1972', {
        scale: [[0, -127], [20, 120]],
        marks: [{ every: 0.2, to: 0.92, width: 0.8 }, { every: 1, to: 0.88, width: 1.5 }, { every: 2, to: 0.86, width: 2 }],
        redMarks: 8,
        numbers: { font: 'medium', wide: 0.9, bold: 0.02, every: 2, times: 10, at: 0.7, high: 0.115 },
        over: (d) => d.screws(0.3) + counters(d, 0.34, 0.68, 11) + suzuki(d, 0.24, 0.12, d.dial.ink) + d.text(0, 0.45, 0.09, 'KM/H', { font: 'medium' }) + d.maker('NIPPON SEIKI JAPAN', 0.97, 0.045),
      }),
      needle: NEEDLES['GT380_1972']!,
    },
    body: hull(`M${GT - 60} ${CY - 74}H${GT + 60}L${GT + 80} ${CY + 60}L${GT + 130} ${CY + 112}L${GT + 34} ${CY + 122}Q${GT} ${CY + 138} ${GT - 34} ${CY + 122}L${GT - 130} ${CY + 112}L${GT - 80} ${CY + 60}Z`) + hood(GT - 144.5, CY, 118) + hood(CX, CY, 118),
    front: disc(GT, CY - 47, 25, 'url(#chrome)') + lens(GT, CY - 47, 19, 'red') + kanji(GT, CY - 14, 9, '速度警告灯', '#c9ccca') + disc(GT, CY + 11, 13, '#0c0c0d') + lens(GT, CY + 11, 10, 'amber') + keyhole(GT, CY + 88, 27)
      // Its neutral lamp is in the tachometer.
      + lens(CX - 0.38 * 92, CY + 0.58 * 92, 0.115 * 92, 'green', 'neutral', 'stroke="#05080a" stroke-width="1"'),
  },
  KH250_1976: {
    view: [KH - 292, -8, 584, 362],
    speed: {
      x: KH - 164.5, y: CY,
      dial: speedometer('KH250_1976', {
        scale: [[0, -119.5], [18, 125]],
        marks: [{ every: 0.5, to: 0.9, width: 1.2 }, { every: 1, to: 0.88, width: 2 }, { every: 2, to: 0.86, width: 3.2 }],
        numbers: { font: 'helvetica', wide: 0.8, every: 2, times: 10, at: 0.69, high: 0.13 },
        under: (d) => d.band(8, 18, 1, 0.915, d.dial.red),
        over: (d) => d.screws(0.34) + counters(d, 0.37, 0.66, 12, 4) + d.text(0, 0.43, 0.09, 'KM/H', { font: 'narrow', wide: 0.9 }) + d.maker('NIPPON SEIKI JAPAN', 0.96, 0.045),
      }),
      needle: NEEDLES['KH250_1976']!,
    },
    body: hull(`M${KH - 92} ${CY - 112}H${KH + 92}L${KH + 100} ${CY + 60}L${KH + 156} ${CY + 126}L${KH + 116} ${CY + 172}L${KH + 100} ${CY + 230}H${KH - 100}L${KH - 116} ${CY + 172}L${KH - 156} ${CY + 126}L${KH - 100} ${CY + 60}Z`) + hood(KH - 164.5, CY, 122) + hood(CX, CY, 122),
    front: disc(KH, CY - 82, 25, 'url(#chrome)') + lens(KH, CY - 82, 21, 'red') + kanji(KH, CY - 49, 9.5, '速度警告灯')
      + ([[-26, 'TURN', 'amber', undefined], [22, 'HIGH BEAM', 'blue', undefined], [70, 'NEUTRAL', 'green', 'neutral']] as const).map(([y, text, colour, kind]) =>
        disc(KH, CY + y, 16, '#5d6063') + disc(KH, CY + y, 14, '#0d0e0f') + lens(KH, CY + y, 12.5, colour, kind) + words(KH, CY + y + 23, 7.5, text, { font: 'narrow', wide: 0.95 })).join('')
      + words(KH - 26, CY + 112, 7, 'OFF') + disc(KH, CY + 150, 35, '#7c7f82', 'stroke="#2a2b2d" stroke-width="2" stroke-dasharray="2 1.5"') + keyhole(KH, CY + 150, 26) + words(KH, CY + 196, 9, 'IGNITION', { font: 'helvetica', wide: 0.9 }, '#c79a3c'),
  },
  RZ250_1980: {
    view: [RZ - 330, -74, 660, 334],
    speed: {
      x: RZ - 191, y: CY,
      dial: speedometer('RZ250_1980', {
        scale: [[0, -117], [16, 118]],
        marks: [{ every: 0.5, to: 0.91, width: 1.3 }, { every: 1, to: 0.88, width: 1.8 }, { every: 2, to: 0.845, width: 3 }],
        numbers: { font: 'roboto', wide: 0.86, every: 2, times: 10, at: 1.15, high: 0.145 },
        under: (d) => d.band(8, 16, 1, 0.91, d.dial.red),
        over: (d) => d.screws(0.4) + counter(d.cx, d.cy - 32, 6, 11, 'cream') + counter(d.cx, d.cy + 32, 4, 11, 'cream') + d.text(0, 1.02, 0.1, 'km/h', { font: 'roboto', slant: 8 }),
      }),
      needle: NEEDLES['RZ250_1980']!,
    },
    body: hull(`M${RZ - 100} ${CY - 60}H${RZ + 100}V${CY + 84}Q${RZ} ${CY + 100} ${RZ - 100} ${CY + 84}Z`) + hood(RZ - 191, CY, 132) + hood(CX, CY, 132),
    front: path(`M${RZ - 134} ${CY - 142}L${RZ - 106} ${CY - 182}Q${RZ} ${CY - 164} ${RZ + 106} ${CY - 182}L${RZ + 134} ${CY - 142}L${RZ + 42} ${CY - 82}V${CY + 84}H${RZ - 42}V${CY - 82}Z`, '#2b2c2e', 'stroke="#4b4d50" stroke-width="2" stroke-linejoin="round"')
      + path(`M${RZ - 120} ${CY - 142}L${RZ - 99} ${CY - 170}Q${RZ} ${CY - 153} ${RZ + 99} ${CY - 170}L${RZ + 120} ${CY - 142}L${RZ + 33} ${CY - 86}V${CY + 76}H${RZ - 33}V${CY - 86}Z`, '#0c0d10')
      + words(RZ, CY - 144, 8.5, 'TURN', { font: 'narrow', bold: 0.02 }) + words(RZ - 44, CY - 146, 8, 'L') + words(RZ + 44, CY - 146, 8, 'R') + line(`M${RZ - 37} ${CY - 145}H${RZ - 18}M${RZ + 18} ${CY - 145}H${RZ + 37}`, WHITE, 1)
      + [-1, 1].map((side) => poly([[RZ + side * 98, CY - 141], [RZ + side * 66, CY - 150], [RZ + side * 60, CY - 122], [RZ + side * 74, CY - 118]], '#331013')).join('')
      + ([[-115, 'HIGH BEAM', 'blue', undefined], [-61, 'OIL/BRAKE.TAIL', 'red', 'level'], [-6, 'NEUTRAL', 'green', 'neutral']] as const).map(([y, text, colour, kind]) =>
        plate(RZ, CY + y, 40, 24, colour, kind, '#12141c') + words(RZ, CY + y + 21, 7, text, { font: 'narrow', wide: text.length > 10 ? 0.78 : 0.95 })).join('')
      + box(RZ, CY + 40, 40, 24, '#170d10') + kanji(RZ, CY + 64, 10, '速度警告灯'),
    water: { x: CX, y: CY + 31, long: 57, wide: 2, fill: '#e4e6e4', rest: 215.5, low: 215.5, high: 149, window: 'M101 183H199V204L178 211H122L101 204Z' },
  },
  APE50_2001: {
    view: [CX - 118, 0, 602, 300],
    speed: {
      x: CX + 366, y: CY,
      dial: speedometer('APE50_2001', {
        scale: [[0, -112.5], [13, 112.5]],
        marks: [{ every: 1, to: 0.86, width: 3.4 }],
        numbers: { font: 'medium', every: 2, times: 10, to: 12, at: 0.72, high: 0.105 },
        over: (d) => [-0.46, 0.46].map((x) => d.circle(x, 0, 0.09, '#141516')).join('') + d.text(0, 0.21, 0.11, 'km/h', { font: 'medium' }) + counter(d.cx, d.cy + 42, 5, 13, 'none') + d.text(0, 0.79, 0.1, 'KITACO', { font: 'helvetica', wide: 1.1 })
          + ([[-18, 'green', 'neutral'], [0, 'blue', undefined], [18, 'amber', undefined]] as const).map(([x, colour, kind]) => lens(d.cx + x, d.cy - 45, 6.5, colour, kind, 'stroke="#6b6e70" stroke-width="1.5"')).join('')
          + d.text(-0.19, -0.27, 0.075, 'N', { font: 'medium' }) + icon(d.cx, d.cy - 26, 10, 'beam', d.dial.ink, 2) + icon(d.cx + 18, d.cy - 26, 11, 'turn', d.dial.ink, 2),
      }),
      needle: NEEDLES['APE50_2001']!,
    },
    body: hull(`M${APE - 90} ${CY + 20}H${APE + 90}L${APE + 80} ${CY + 90}L${APE + 140} ${CY + 140}Q${APE + 146} ${CY + 172} ${APE + 110} ${CY + 170}L${APE + 50} ${CY + 130}H${APE - 50}L${APE - 110} ${CY + 170}Q${APE - 146} ${CY + 172} ${APE - 140} ${CY + 140}L${APE - 80} ${CY + 90}Z`)
      + disc(APE, CY + 75, 40, '#0b0b0c', 'stroke="#3b3d40" stroke-width="2"') + disc(APE - 122, CY + 152, 11, '#0b0b0c') + disc(APE + 122, CY + 152, 11, '#0b0b0c'),
    front: '',
  },
  CIVIC_TYPE_R_1997: {
    view: [CX - 138, CY - 166, 748, 298],
    speed: {
      ...EK_SPEED,
      dial: speedometer('CIVIC_TYPE_R_1997', {
        scale: [[0, -120], [19, 135]],
        radius: 114,
        marks: [{ every: 0.2, to: 0.955, width: 0.9 }, { every: 1, to: 0.925, width: 1.7 }, { every: 2, to: 0.89, width: 2.8 }],
        numbers: { font: 'square', wide: 0.92, bold: 0.17, every: 2, times: 10, at: 0.74, high: 0.09 },
        over: (d) => d.screws(0.3) + d.text(0, -0.47, 0.075, 'km/h', { font: 'square', bold: 0.12 }) + counter(d.cx, d.cy - 28, 6, 12, 'none') + counter(d.cx, d.cy + 34, 4, 11, 'cream')
          + d.text(-0.06, 0.78, 0.045, 'CIVIC', { font: 'square', wide: 1.3, bold: 0.1 }) + d.text(-0.04, 0.85, 0.04, 'TYPE', { font: 'square', wide: 1.2, bold: 0.1 }) + d.text(0.17, 0.81, 0.1, 'R', { font: 'square', wide: 1.1, bold: 0.2, slant: 10 }, '#e23a34') + d.circle(0, 0, 0.14, '#242425'),
      }),
      needle: (d) => d.pointer(1, 0.24, 0.03, 0.014, d.dial.needle),
    },
    body: hull(`M${CX - 134} ${CY + 60}Q${CX - 140} ${CY - 70} ${CX + 20} ${CY - 126}Q${CX + 240} ${CY - 196} ${CX + 460} ${CY - 126}Q${CX + 612} ${CY - 70} ${CX + 606} ${CY + 60}Q${CX + 596} ${CY + 122} ${CX + 530} ${CY + 126}H${CX - 58}Q${CX - 124} ${CY + 122} ${CX - 134} ${CY + 60}Z`)
      + path(`M${CX - 116} ${CY + 20}Q${CX - 116} ${CY - 88} ${CX + 30} ${CY - 118}Q${CX + 240} ${CY - 164} ${CX + 450} ${CY - 118}Q${CX + 592} ${CY - 88} ${CX + 592} ${CY + 20}Q${CX + 588} ${CY + 104} ${CX + 500} ${CY + 112}H${CX - 30}Q${CX - 112} ${CY + 104} ${CX - 116} ${CY + 20}Z`, 'url(#weave)')
      + disc(EK_SPEED.x, EK_SPEED.y, 124, '#0b0b0c') + disc(EK_SPEED.x, EK_SPEED.y, 120, '#1d1d1e') + disc(EK_SMALL.x, EK_SMALL.y, 97, '#0b0b0c') + disc(EK_SMALL.x, EK_SMALL.y, 93, '#1d1d1e'),
    front: (() => {
      const oval = (x: number, y: number, name: keyof typeof ICONS | 'SRS' | 'ABS' | '', colour: Colour, kind?: Lamp): string => {
        const shape = (fill: string): string => `<ellipse cx="${CX + x}" cy="${CY + y}" rx="14.5" ry="11.5" fill="${fill}" stroke="#141415" stroke-width="1.5"/>`;
        const sign = (stroke: string): string => name === 'SRS' || name === 'ABS' ? words(CX + x, CY + y, 7, name, { font: 'helvetica', wide: 0.85 }, stroke) : name ? icon(CX + x, CY + y, 15, name, stroke, 2) : '';
        return lamp(kind, shape('#2e3032') + sign('#1e1f20'), shape(ON[colour]) + sign('#2a0a08'));
      };
      const { x, y } = EK_SMALL;
      const fuel = { x: CX + 408, y: CY + 4 };
      const water = { x: CX + 552, y: CY + 4 };
      let marks = '';
      for (let i = 0; i <= 14; i++) {
        const long = i % 7 === 0;
        const red = (at: boolean): string => (at ? '#e8432f' : '#f4f2ee');
        marks += line(ray(fuel.x, fuel.y, 40 + i * 5.5, 47, long ? 56 : 53), red(i > 12), long ? 3 : 1.2) + line(ray(water.x, water.y, -40 - i * 5.6, 47, i === 0 || i === 14 ? 56 : 53), red(i === 0), i === 0 || i === 14 ? 3 : 1.2);
      }
      return oval(29, -113, '', 'red') + oval(64, -119, 'oil', 'red', 'pressure') + oval(98, -119, 'charge', 'red', 'pressure') + oval(132, -119, '', 'red') + oval(80, -86, 'engine', 'amber', 'two') + oval(113, -86, 'beam', 'blue') + oval(105, -53, 'left', 'green')
        + oval(350, -117, 'door', 'red') + oval(385, -117, 'trunk', 'red') + oval(419, -116, '', 'red') + oval(453, -109, 'fuel', 'amber') + oval(368, -83, 'brake', 'red', 'standing') + oval(401, -83, 'belt', 'red') + oval(376, -51, 'right', 'green')
        + oval(0, 55, 'SRS', 'red', 'six') + `<ellipse cx="${CX + 100}" cy="${CY + 67}" rx="14" ry="10" fill="none" stroke="#2b2d2f" stroke-width="1.5"/>` + oval(377, 68, 'ABS', 'amber', 'two') + box(CX + 339, CY + 72, 9, 20, '#111', 4)
        + marks + words(fuel.x + 14, CY - 34, 11, 'F', { font: 'square', bold: 0.17 }) + words(fuel.x + 26, CY + 41, 11, 'E', { font: 'square', bold: 0.17 }) + words(water.x - 16, CY - 34, 11, 'H', { font: 'square', bold: 0.17 }) + words(water.x - 26, CY + 41, 11, 'C', { font: 'square', bold: 0.17 })
        + icon(fuel.x + 27, fuel.y - 6, 13, 'fuel', '#f4f2ee', 2) + icon(water.x - 31, water.y - 2, 14, 'water', '#f4f2ee', 2)
        + [[-71, -32], [-71, 34], [71, -32], [71, 34]].map(([a, b]) => disc(x + a!, y + b!, 4.5, '#141415', 'stroke="#47484a"')).join('') + disc(fuel.x, fuel.y, 12, '#242425') + disc(water.x, water.y, 12, '#242425');
    })(),
    water: { x: CX + 552, y: CY + 4, long: 46, wide: 2.4, fill: '#f5e11d', rest: -127, low: -118.4, high: -40 },
    fuel: { x: CX + 408, y: CY + 4, long: 46, wide: 2.4, fill: '#f5e11d', low: 117, high: 40 },
  },
};

const STYLE = '<style>.lamp{opacity:0}.lamp.lit{opacity:1}#screen{transition:opacity .2s}#screen.off{opacity:.05}</style>';

export interface DrawnDial {
  /** What the SVG holds, and its viewBox. */
  readonly svg: string;
  readonly viewBox: string;
  /** Which real cluster this is. */
  readonly model: string;
  /** Moves the needles and lights the lamps in the SVG element that holds `svg`. */
  show(root: SVGElement, shown: Shown): void;
  /** Where the tachometer's needle points. */
  turn(rpm: number): Degrees;
  /** Where the water gauge's needle points, on a vehicle that has one. */
  readonly water?: (kelvin: number, key: boolean) => Degrees;
}

/** Between a gauge's ends, and resting without current. */
const pointed = ({ low, high, rest }: Gauge, share: number, key: boolean): Degrees => (!key && rest !== undefined ? rest : low + Math.min(1.05, Math.max(-0.12, share)) * (high - low));

/** Which lamps burn. */
export function lit(say: Say): ReadonlySet<string> {
  const burning = Object.entries(LIT).filter(([, when]) => say.key && when(say)).map(([kind]) => kind);
  return new Set(say.key ? [...burning, 'gear'] : []);
}

/** One vehicle's cluster. */
export function dialOf(id: string): DrawnDial {
  const dial = DIALS[id];
  const cluster = CLUSTERS[id];
  if (!dial || !cluster) throw new Error(`No dial for ${id}`);
  const { view, speed, body, front, water, fuel, say } = cluster;
  const d = new Pen(dial);
  const end = dial.scale.at(-1)!;
  // Past the last mark the needle rests on its stop, a little beyond.
  const turn = (rpm: number): Degrees => Math.min(d.angle(Math.max(0, rpm) / 1000), end[1] + 4);
  const waterAt = water && ((kelvin: number, key: boolean): Degrees => pointed(water, (kelvin - COLD) / (HOT - COLD), key));
  const SHADOW = 'style="filter:drop-shadow(1px 2px 1.5px rgb(0 0 0/.55))"';
  let still = '';
  if (speed) {
    const s = new Pen(speed.dial, speed.x, speed.y);
    still = `${drawDial(s)}<g transform="rotate(${n(s.angle(0))} ${n(speed.x)} ${speed.y})" ${SHADOW}>${speed.needle(s)}</g>`;
  }
  let since: number | null = null;
  return {
    model: dial.model,
    viewBox: view.map(n).join(' '),
    svg: `${STYLE}${DEFS}${GLOWS}${body}${still}${drawDial(d)}${front}${water ? gaugeNeedle('water-needle', water) : ''}${fuel ? gaugeNeedle('fuel-needle', fuel) : ''}<g id="needle" ${SHADOW}>${NEEDLES[id]!(d)}</g>`,
    turn,
    ...(waterAt && { water: waterAt }),
    show(root, shown) {
      const now = performance.now() / 1000;
      since = shown.key ? (since ?? now) : null;
      const told: Say = { ...shown, on: now - (since ?? now) };
      const at = (name: string): SVGElement | null => root.querySelector<SVGElement>(`#${name}`);
      at('needle')!.setAttribute('transform', `rotate(${turn(shown.key ? shown.rpm : 0).toFixed(1)} ${CX} ${CY})`);
      if (waterAt) at('water-needle')!.style.transform = `rotate(${waterAt(shown.kelvin, shown.key).toFixed(1)}deg)`;
      if (fuel && (shown.key || fuel.rest !== undefined)) at('fuel-needle')!.style.transform = `rotate(${pointed(fuel, TANK, shown.key).toFixed(1)}deg)`;
      const burning = lit(told);
      for (const one of root.querySelectorAll<SVGElement>('[data-lamp]')) one.classList.toggle('lit', burning.has(one.dataset['lamp']!));
      if (!say) return;
      const { gear, screen, water: segments } = say(told);
      if (gear !== undefined) at('gear')!.textContent = gear;
      if (screen) at('screen')!.setAttribute('class', screen);
      if (segments) root.querySelectorAll('[data-water]').forEach((one, i) => one.setAttribute('opacity', i < +segments ? '1' : '.12'));
      const clock = at('clock');
      if (clock) clock.textContent = new Date().toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).slice(0, -3);
    },
  };
}
