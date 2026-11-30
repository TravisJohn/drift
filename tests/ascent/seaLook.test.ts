import { describe, expect, it } from 'vitest';
import { parseAscentLevel } from '../../src/ascent/ascentLevel';
import {
  MarineSnow,
  ambientLevel,
  depthT,
  exposedTops,
  hash2,
  tileTint,
  waterColor,
  wrapAround,
} from '../../src/ascent/seaLook';
import { gameConfig } from '../../src/config/gameConfig';

const look = gameConfig.ascent.look;
const brightness = (c: { r: number; g: number; b: number }): number => c.r + c.g + c.b;

describe('depth colour and light', () => {
  it('measures depth from 0 at the floor to 1 at the top, clamped outside', () => {
    expect(depthT(0, 220)).toBe(0);
    expect(depthT(110, 220)).toBe(0.5);
    expect(depthT(500, 220)).toBe(1);
    expect(depthT(-3, 220)).toBe(0);
  });

  it('brightens the water steadily from near-black at the floor to the surface', () => {
    let last = -Infinity;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const now = brightness(waterColor(t));
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
    expect(brightness(waterColor(0))).toBeLessThan(0.1); // dark enough that the headlamp matters
    expect(waterColor(1).b).toBeCloseTo((look.water.shallow & 255) / 255, 10);
  });

  it('keeps daylight low for most of the climb and full only at the surface', () => {
    expect(ambientLevel(0)).toBeCloseTo(look.ambientDeep, 10);
    expect(ambientLevel(1)).toBeCloseTo(look.ambientShallow, 10);
    expect(ambientLevel(0.5)).toBeLessThan(0.4);
    expect(ambientLevel(0.9)).toBeGreaterThan(ambientLevel(0.8));
  });
});

describe('rock shading', () => {
  it('gives each tile the same shade every run, spread across a range', () => {
    expect(hash2(3, 7)).toBe(hash2(3, 7));
    const shades = Array.from({ length: 400 }, (_, i) => tileTint(i % 20, Math.floor(i / 20)));
    expect(Math.min(...shades)).toBeGreaterThanOrEqual(0.78);
    expect(Math.max(...shades)).toBeLessThan(1.12);
    expect(new Set(shades.map((s) => s.toFixed(2))).size).toBeGreaterThan(15);
  });

  it('finds the solid tiles with open water above, rock and platform alike', () => {
    const level = parseAscentLevel([
      'E....', // 3
      '.==..', // 2
      '.S.#.', // 1
      '#####', // 0
    ]);
    expect(exposedTops(level)).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 4, row: 0 },
      { col: 3, row: 1 },
      { col: 1, row: 2 },
      { col: 2, row: 2 },
    ]);
  });
});

describe('MarineSnow', () => {
  const box = look.snowBox;

  it('wraps a value into the window around a centre', () => {
    expect(wrapAround(5, 0, 10)).toBe(-5);
    expect(wrapAround(-6, 0, 10)).toBe(4);
    expect(wrapAround(103, 100, 10)).toBe(103);
  });

  it('drifts every flake downward over time', () => {
    const snow = new MarineSnow(look.snow, { ...box, height: 1000 });
    const before = Array.from({ length: snow.count }, (_, i) => snow.positions[i * 3 + 1] ?? 0);
    for (let i = 0; i < 60; i += 1) snow.update(1 / 60, 0, 0);
    for (let i = 0; i < snow.count; i += 1) {
      const fell = (before[i] ?? 0) - (snow.positions[i * 3 + 1] ?? 0);
      expect(fell).toBeGreaterThanOrEqual(look.snow.fallMin - 1e-4);
      expect(fell).toBeLessThanOrEqual(look.snow.fallMax + 1e-4);
    }
  });

  it('keeps the box around the camera full however far the camera moves', () => {
    const snow = new MarineSnow();
    snow.update(1 / 60, 500, 180);
    for (let i = 0; i < snow.count; i += 1) {
      const x = snow.positions[i * 3] ?? 0;
      const y = snow.positions[i * 3 + 1] ?? 0;
      expect(Math.abs(x - 500)).toBeLessThanOrEqual(box.width / 2);
      expect(Math.abs(y - 180)).toBeLessThanOrEqual(box.height / 2);
    }
  });

  it('keeps every flake between the near and far planes', () => {
    const snow = new MarineSnow();
    for (let i = 0; i < snow.count; i += 1) {
      const z = snow.positions[i * 3 + 2] ?? 0;
      expect(z).toBeGreaterThanOrEqual(box.far);
      expect(z).toBeLessThanOrEqual(box.near);
    }
  });
});
