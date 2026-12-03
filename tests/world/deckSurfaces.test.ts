import { describe, expect, it } from 'vitest';
import { shipLayout } from '../../src/content/shipLayout';
import { disjointDeckBoxes, type WorldBox } from '../../src/world/ship/boxesGeometry';
import { buildShipBoxes } from '../../src/world/ship/shipBuilder';

const contains = (box: WorldBox, x: number, z: number): boolean =>
  Math.abs(x - box.center.x) < box.size.x / 2 && Math.abs(z - box.center.z) < box.size.z / 2;

describe('deck surfaces without overlapping room slabs', () => {
  it('covers every original floor and ceiling region exactly once, including hull padding', () => {
    const ship = buildShipBoxes(shipLayout);
    for (const role of ['floor', 'ceiling']) {
      const original = ship.filter((box) => box.role === role);
      const deck = disjointDeckBoxes(original);
      // All coverage changes occur at a rectangle edge. Check the interior
      // of every cell in that arrangement, including doorways and T joints.
      const edges = (axis: 'x' | 'z'): number[] =>
        [
          ...new Set(
            original.flatMap((b) => [
              b.center[axis] - b.size[axis] / 2,
              b.center[axis] + b.size[axis] / 2,
            ]),
          ),
        ].sort((a, b) => a - b);
      const xs = edges('x'),
        zs = edges('z');
      for (let i = 1; i < xs.length; i++) {
        for (let j = 1; j < zs.length; j++) {
          const x = (xs[i - 1]! + xs[i]!) / 2;
          const z = (zs[j - 1]! + zs[j]!) / 2;
          const expected = original.some((box) => contains(box, x, z)) ? 1 : 0;
          expect(
            deck.filter((box) => contains(box, x, z)),
            `${role} at ${x}, ${z}`,
          ).toHaveLength(expected);
        }
      }
      for (const box of deck) {
        expect(box.size.x).toBeGreaterThan(0);
        expect(box.size.z).toBeGreaterThan(0);
        expect(box.center.y).toBe(original[0]!.center.y);
        expect(box.size.y).toBe(original[0]!.size.y);
      }
    }
  });

  it('handles a fully duplicated slab without changing its source or leaving slivers', () => {
    const box: WorldBox = { center: { x: 0, y: -0.15, z: 0 }, size: { x: 4, y: 0.3, z: 4 } };
    const before = structuredClone(box);
    expect(disjointDeckBoxes([box, box])).toEqual([box]);
    expect(box).toEqual(before);
    expect(disjointDeckBoxes([])).toEqual([]);
  });
});
