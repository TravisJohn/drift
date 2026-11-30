import { describe, expect, it } from 'vitest';
import { parseAscentLevel, standingSpot } from '../../src/ascent/ascentLevel';

const SMALL = [
  '..E..', // row 4 (top)
  '.==..', // row 3
  '...C.', // row 2
  '.S.##', // row 1
  '#####', // row 0 (bottom)
];

describe('parseAscentLevel', () => {
  it('flips text rows so row 0 is the bottom of the level', () => {
    const level = parseAscentLevel(SMALL);
    expect(level.width).toBe(5);
    expect(level.height).toBe(5);
    expect(level.tileAt(0, 0)).toBe('rock');
    expect(level.tileAt(1, 3)).toBe('platform');
    expect(level.tileAt(0, 4)).toBe('empty');
  });

  it('finds the start, exits and checkpoints, with the start as checkpoint 0', () => {
    const level = parseAscentLevel(SMALL);
    expect(level.start).toEqual({ col: 1, row: 1 });
    expect(level.exits).toEqual([{ col: 2, row: 4 }]);
    expect(level.checkpoints).toEqual([
      { col: 1, row: 1, index: 0 },
      { col: 3, row: 2, index: 1 },
    ]);
    expect(level.isExit(2, 4)).toBe(true);
    expect(level.isExit(1, 4)).toBe(false);
  });

  it('numbers checkpoints from the bottom up whatever order they are written in', () => {
    const level = parseAscentLevel(['C..E', '###.', '..C.', '.S..', '####']);
    // Not all standable as written, but numbering does not depend on that.
    expect(level.checkpoints.map((c) => c.row)).toEqual([1, 2, 4]);
    expect(level.checkpoints.map((c) => c.index)).toEqual([0, 1, 2]);
  });

  it('treats the sides and the floor outside the grid as rock, and above the top as water', () => {
    const level = parseAscentLevel(SMALL);
    expect(level.tileAt(-1, 2)).toBe('rock');
    expect(level.tileAt(5, 2)).toBe('rock');
    expect(level.tileAt(2, -1)).toBe('rock');
    expect(level.tileAt(2, 5)).toBe('empty');
    expect(level.isExit(2, 5)).toBe(false);
  });

  it('rejects ragged rows, unknown tiles, a missing or doubled start, and no exit', () => {
    expect(() => parseAscentLevel(['..E', '.S', '###'])).toThrow(/row 1 is 2 wide/);
    expect(() => parseAscentLevel(['.E.', '.Sx', '###'])).toThrow(/unknown tile 'x'/);
    expect(() => parseAscentLevel(['.E.', '...', '###'])).toThrow(/exactly one start/);
    expect(() => parseAscentLevel(['.E.', 'SS.', '###'])).toThrow(/exactly one start/);
    expect(() => parseAscentLevel(['...', '.S.', '###'])).toThrow(/at least one exit/);
    expect(() => parseAscentLevel([])).toThrow(/no rows/);
  });
});

describe('standingSpot', () => {
  it('puts the feet on the top of the tile under the marker, centred in its cell', () => {
    const level = parseAscentLevel(SMALL);
    expect(standingSpot(level, level.start)).toEqual({ x: 1.5, y: 1 });
    const [, marker] = level.checkpoints;
    if (!marker) throw new Error('fixture has no checkpoint 1');
    expect(standingSpot(level, marker)).toEqual({ x: 3.5, y: 2 });
  });

  it('refuses a marker over open water, which would spawn the robot mid-fall', () => {
    const level = parseAscentLevel(['.E.', '.C.', '...', '.S.', '###']);
    const [, marker] = level.checkpoints;
    if (!marker) throw new Error('fixture has no checkpoint 1');
    expect(() => standingSpot(level, marker)).toThrow(/nothing to stand on/);
  });
});
