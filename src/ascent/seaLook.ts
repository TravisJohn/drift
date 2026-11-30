/**
 * Sea look - the rules behind the Hadal climb's dark-sea picture (B4),
 * kept apart from Three.js so they can be tested: how the water's colour
 * and the daylight change with depth, how each rock tile is shaded, which
 * tiles show a lit top, and how the marine snow drifts.
 *
 * Depth is measured as `t`: 0 at the sea floor, 1 at the surface.
 */
import { gameConfig } from '../config/gameConfig';
import type { Widen } from '../config/widen';
import { type AscentLevel, isSolid } from './ascentLevel';

export type LookTuning = Widen<typeof gameConfig.ascent.look>;

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** How far up the climb a height is: 0 at the floor, 1 at the top. */
export function depthT(y: number, height: number): number {
  return clamp01(y / Math.max(1, height));
}

function rgb(hex: number): Rgb {
  return { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 };
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

/**
 * The water's colour at depth `t`: near-black at the floor, deep blue
 * halfway, sea-green blue near the surface. The light stays low for most
 * of the climb and opens up near the top.
 */
export function waterColor(t: number, look: LookTuning = gameConfig.ascent.look): Rgb {
  const deep = rgb(look.water.deep);
  const mid = rgb(look.water.mid);
  const shallow = rgb(look.water.shallow);
  const u = clamp01(t);
  return u < 0.5 ? mixRgb(deep, mid, u / 0.5) : mixRgb(mid, shallow, ((u - 0.5) / 0.5) ** 1.5);
}

/** Daylight from above at depth `t`, as a share of full. */
export function ambientLevel(t: number, look: LookTuning = gameConfig.ascent.look): number {
  return look.ambientDeep + (look.ambientShallow - look.ambientDeep) * clamp01(t) ** 1.8;
}

/** A steady pseudo-random number in [0, 1) for a tile, the same every run. */
export function hash2(col: number, row: number): number {
  let h = Math.imul(col | 0, 0x27d4eb2d) ^ Math.imul(row | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** A tile's brightness multiplier, so rock reads as stone, not as one flat block. */
export function tileTint(col: number, row: number): number {
  return 0.78 + 0.34 * hash2(col, row);
}

/** Solid tiles with open water above: their tops catch the light (sediment). */
export function exposedTops(level: AscentLevel): { col: number; row: number }[] {
  const tops: { col: number; row: number }[] = [];
  for (let row = 0; row < level.height; row += 1) {
    for (let col = 0; col < level.width; col += 1) {
      if (isSolid(level.tileAt(col, row)) && !isSolid(level.tileAt(col, row + 1))) {
        tops.push({ col, row });
      }
    }
  }
  return tops;
}

/** Wrap `value` into the window of `span` centred on `centre`. */
export function wrapAround(value: number, centre: number, span: number): number {
  const low = centre - span / 2;
  return low + ((((value - low) % span) + span) % span);
}

type SnowTuning = LookTuning['snow'];
type SnowBox = LookTuning['snowBox'];

/**
 * Marine snow: flakes drifting slowly down and swaying, filling a box of
 * water around the camera. A flake that leaves the box comes back in on
 * the other side, so the box is always full however far the camera moves.
 * `positions` is x, y, z per flake, ready to hand to a buffer.
 */
export class MarineSnow {
  readonly positions: Float32Array;
  private readonly fall: Float32Array;
  private readonly phase: Float32Array;
  private time = 0;

  constructor(
    private readonly snow: SnowTuning = gameConfig.ascent.look.snow,
    private readonly box: SnowBox = gameConfig.ascent.look.snowBox,
    seed = 1,
  ) {
    let s = seed >>> 0;
    const random = (): number => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
    const n = snow.count;
    this.positions = new Float32Array(n * 3);
    this.fall = new Float32Array(n);
    this.phase = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      this.positions[i * 3] = (random() - 0.5) * box.width;
      this.positions[i * 3 + 1] = (random() - 0.5) * box.height;
      this.positions[i * 3 + 2] = box.far + random() * (box.near - box.far);
      this.fall[i] = snow.fallMin + random() * (snow.fallMax - snow.fallMin);
      this.phase[i] = random() * Math.PI * 2;
    }
  }

  get count(): number {
    return this.fall.length;
  }

  /** Drift every flake for `dt` seconds, keeping them around (`cx`, `cy`). */
  update(dt: number, cx: number, cy: number): void {
    this.time += dt;
    const { width, height } = this.box;
    for (let i = 0; i < this.fall.length; i += 1) {
      const phase = this.phase[i] ?? 0;
      const sway = Math.sin(this.time * 0.7 + phase) * this.snow.sway;
      const x = (this.positions[i * 3] ?? 0) + sway * dt;
      const y = (this.positions[i * 3 + 1] ?? 0) - (this.fall[i] ?? 0) * dt;
      this.positions[i * 3] = wrapAround(x, cx, width);
      this.positions[i * 3 + 1] = wrapAround(y, cy, height);
    }
  }
}
