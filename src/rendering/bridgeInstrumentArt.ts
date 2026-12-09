/** Crisp, authored blue CRT artwork. Generated once; animation happens on the GPU. */
import * as THREE from 'three';
import type { BridgeInstrument } from '../content/shipLayout';
import { shipLayout } from '../content/shipLayout';
import { gameConfig } from '../config/gameConfig';
import { hullBounds, planHull } from '../world/space/exterior/hullPlan';

export const BRIDGE_SCREEN_WIDTH = 768;
export const BRIDGE_SCREEN_HEIGHT = 256;
const FONT: Record<string, string> = {
  A: '010101111101101',
  B: '110101110101110',
  C: '111100100100111',
  D: '110101101101110',
  E: '111100110100111',
  F: '111100110100100',
  G: '111100101101111',
  H: '101101111101101',
  I: '111010010010111',
  J: '001001001101111',
  K: '101101110101101',
  L: '100100100100111',
  M: '101111111101101',
  N: '101111111111101',
  O: '111101101101111',
  P: '110101110100100',
  Q: '111101101111001',
  R: '110101110101101',
  S: '111100111001111',
  T: '111010010010010',
  U: '101101101101111',
  V: '101101101101010',
  W: '101101111111101',
  X: '101101010101101',
  Y: '101101010010010',
  Z: '111001010100111',
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '110001111100111',
  '3': '110001111001110',
  '4': '101101111001001',
  '5': '111100110001110',
  '6': '111100111101111',
  '7': '111001010010010',
  '8': '111101111101111',
  '9': '111101111001111',
  '.': '000000000000010',
  ':': '000010000010000',
  '-': '000000111000000',
  '/': '001001010100100',
  '+': '000010111010000',
  '>': '100010001010100',
  _: '000000000000111',
  '[': '110100100100110',
  ']': '011001001001011',
  '%': '101001010100101',
  '=': '000111000111000',
};
const COLORS = {
  bg: [4, 15, 25],
  dim: [39, 84, 110],
  grid: [21, 52, 73],
  blue: [106, 202, 243],
  light: [184, 230, 249],
  amber: [221, 173, 91],
} as const;
type Ink = keyof typeof COLORS;

export function bridgeInstrumentPixels(instrument: BridgeInstrument): Uint8Array {
  const width = BRIDGE_SCREEN_WIDTH,
    height = BRIDGE_SCREEN_HEIGHT;
  const data = new Uint8Array(width * height * 4);
  const pixel = (x: number, y: number, ink: Ink): void => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = ((height - 1 - y) * width + x) * 4;
    const color = COLORS[ink];
    const scan = y % 3 === 0 ? 0.9 : 1;
    data[i] = color[0] * scan;
    data[i + 1] = color[1] * scan;
    data[i + 2] = color[2] * scan;
    data[i + 3] = 255;
  };
  const rect = (x: number, y: number, w: number, h: number, ink: Ink): void => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixel(i, j, ink);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, ink: Ink): void => {
    const steps = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)));
    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 0 : i / steps;
      pixel(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, ink);
    }
  };
  const box = (x: number, y: number, w: number, h: number, ink: Ink): void => {
    line(x, y, x + w, y, ink);
    line(x + w, y, x + w, y + h, ink);
    line(x + w, y + h, x, y + h, ink);
    line(x, y + h, x, y, ink);
  };
  const text = (value: string, x: number, y: number, scale = 2, ink: Ink = 'blue'): void => {
    for (const char of value.toUpperCase()) {
      const glyph = FONT[char];
      if (glyph)
        for (let j = 0; j < 5; j++)
          for (let i = 0; i < 3; i++)
            if (glyph[j * 3 + i] === '1') rect(x + i * scale, y + j * scale, scale, scale, ink);
      x += 4 * scale;
    }
  };
  rect(0, 0, width, height, 'bg');
  box(6, 6, width - 13, height - 13, 'dim');
  const title =
    instrument === 'helm'
      ? 'COMMAND DECK'
      : instrument === 'power'
        ? 'REACTOR / POWER'
        : 'NAV SURVEY / RELAY';
  text(title, 18, 15, 4, 'light');
  text('RV DRIFT / 01', 596, 20, 2);
  line(18, 43, 750, 43, 'dim');
  // Fine vector grid, not a luminous solid screen.
  for (let x = 18; x < 751; x += 24) line(x, 52, x, 185, 'grid');
  for (let y = 52; y < 186; y += 18) line(18, y, 750, y, 'grid');
  if (instrument === 'helm') {
    text('SYSTEMS', 20, 55, 2, 'light');
    for (const [i, label] of [
      'NAVIGATION',
      'PROPULSION',
      'POWER',
      'LIFE SUPPORT',
      'COMMS',
      'MAINTENANCE',
    ].entries()) {
      box(21, 76 + i * 17, 5, 5, i === 2 ? 'amber' : 'blue');
      text(label, 36, 75 + i * 17, 2, i === 2 ? 'amber' : 'blue');
    }
    const plan = planHull(shipLayout, gameConfig.exterior.hullSeed);
    const bounds = hullBounds(plan);
    const point = (x: number, z: number): [number, number] => [
      240 + ((z - bounds.min.z) / (bounds.max.z - bounds.min.z)) * 300,
      70 + ((x - bounds.min.x) / (bounds.max.x - bounds.min.x)) * 100,
    ];
    const contour = [
      ...plan.spine.map((s) => point(-s.halfWidth, s.z)),
      ...plan.spine.map((s) => point(s.halfWidth, s.z)).reverse(),
    ];
    for (let i = 0; i < contour.length; i++) {
      const a = contour[i]!,
        b = contour[(i + 1) % contour.length]!;
      line(a[0], a[1], b[0], b[1], 'blue');
    }
    for (const block of plan.blocks) {
      const a = point(block.center.x - block.size.x / 2, block.center.z - block.size.z / 2),
        b = point(block.center.x + block.size.x / 2, block.center.z + block.size.z / 2);
      box(a[0], a[1], b[0] - a[0], b[1] - a[1], 'light');
      line(a[0] + 3, a[1] + 3, b[0] - 3, a[1] + 3, 'dim');
    }
    for (const engine of plan.engines) {
      const p = point(engine.position.x, engine.position.z);
      box(p[0], p[1] - 4, 15, 8, 'amber');
    }
    text('COMPARTMENTS', 590, 55, 2, 'light');
    for (const [i, label] of ['BRIDGE', 'LAB', 'ENGINE', 'REACTOR', 'CARGO', 'CRYO'].entries()) {
      text(label, 591, 75 + i * 17);
      text('OK', 721, 75 + i * 17, 2, i === 3 ? 'amber' : 'blue');
    }
  } else if (instrument === 'power') {
    for (const [i, label] of ['CORE', 'CABIN', 'DRIVE', 'CRYO'].entries()) {
      const y = 62 + i * 27;
      text(label, 21, y + 4);
      for (let n = 0; n < 26; n++)
        rect(93 + n * 10, y, n % 7 === 0 ? 5 : 7, 13, n < 23 - i * 2 ? 'blue' : 'dim');
    }
    for (let x = 405; x < 744; x++) {
      const t = (x - 405) / 338;
      pixel(x, 83 + Math.sin(t * 23) * Math.sin(t * 7) * 21, 'light');
      pixel(x, 137 + Math.sin(t * 47) * 5 + Math.sin(t * 135) * 2, 'blue');
    }
    text('CORE 3274 K', 415, 166, 2, 'amber');
    text('COOLANT / NOMINAL', 575, 166);
  } else {
    const cx = 258,
      cy = 119;
    for (const radius of [27, 49, 67])
      for (let angle = 0; angle < 360; angle++) {
        const a = (angle * Math.PI) / 180;
        pixel(cx + Math.cos(a) * radius * 1.5, cy + Math.sin(a) * radius * 0.78, 'dim');
      }
    line(151, cy, 365, cy, 'dim');
    line(cx, 64, cx, 173, 'dim');
    line(cx - 70, cy + 29, cx + 75, cy - 34, 'amber');
    for (const [x, y] of [
      [-60, 20],
      [23, -17],
      [78, -32],
    ] as const)
      box(cx + x, cy + y, 6, 6, 'blue');
    text('SECTOR 07', 21, 59, 2, 'light');
    text('TRACK 03', 21, 83);
    text('HEADING', 21, 111);
    text('000.0', 21, 129, 3, 'amber');
    for (let x = 410; x < 744; x++)
      pixel(x, 92 + Math.sin(x * 0.09) * Math.sin(x * 0.021) * 23, 'blue');
    for (let i = 0; i < 4; i++) {
      text(
        ['SRC A / 0X7A31', 'SRC B / 0X7A32', 'RX FRAME / ACK', 'RELAY LOCK / OK'][i]!,
        421,
        127 + i * 15,
        2,
        i === 3 ? 'amber' : 'blue',
      );
    }
  }
  line(18, 190, 750, 190, 'dim');
  text('PYTHON >', 20, 202, 2, 'light');
  const process =
    instrument === 'helm'
      ? 'NAV_SYNC.PY'
      : instrument === 'power'
        ? 'CORE_MAINT.PY'
        : 'SURVEY_FIT.PY';
  text(`[01] ${process} / RUN`, 125, 202);
  text('[02] HEALTH_CHECK.PY / QUEUED', 421, 202, 2, 'dim');
  text(
    '> WATCHKEEPER / FRAME SYNC / ARCHIVE BUS A / RX - TX / SIGNAL STABLE /',
    18,
    234,
    2,
    'amber',
  );
  return data;
}

export function bridgeInstrumentTexture(instrument: BridgeInstrument): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    bridgeInstrumentPixels(instrument),
    BRIDGE_SCREEN_WIDTH,
    BRIDGE_SCREEN_HEIGHT,
    THREE.RGBAFormat,
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
