import { describe, expect, it } from 'vitest';
import { parseAscentLevel } from '../../src/ascent/ascentLevel';
import { type Body, moveBody } from '../../src/ascent/tilePhysics';

// Row 0 is rock, a rock pillar at column 4 (rows 1-2), a platform at row 3
// over columns 1-2, and a rock ceiling at row 5 over columns 6-7.
const level = parseAscentLevel([
  '..E.....', // 6
  '......##', // 5
  '........', // 4
  '.==.....', // 3
  '....#...', // 2
  '.S..#...', // 1
  '########', // 0
]);

function body(x: number, feet: number): Body {
  return { x, y: feet + 0.4, halfWidth: 0.3, halfHeight: 0.4 };
}

const feet = (b: Body): number => b.y - b.halfHeight;

describe('moveBody - floors', () => {
  it('lands a falling box on rock with its feet exactly on the surface', () => {
    const b = body(1.5, 1.2);
    const result = moveBody(level, b, 0, -0.5);
    expect(result.landed).toBe(true);
    expect(feet(b)).toBeCloseTo(1, 10);
  });

  it('keeps reporting a landing while the box rests and gravity pulls a little each step', () => {
    const b = body(1.5, 1);
    for (let i = 0; i < 5; i += 1) {
      expect(moveBody(level, b, 0, -0.01).landed).toBe(true);
      expect(feet(b)).toBeCloseTo(1, 10);
    }
  });

  it('never lets the box below the bottom of the level', () => {
    const b = body(1.5, 1);
    moveBody(level, b, 0, -0.9);
    expect(feet(b)).toBeCloseTo(1, 10);
  });
});

describe('moveBody - platforms are solid from every side (the robot never passes through one)', () => {
  it('stops a rising box under a platform, head flush with its underside', () => {
    const b = body(1.5, 2); // head at 2.8, the platform's underside at 3
    const result = moveBody(level, b, 0, 0.5);
    expect(result.hitCeiling).toBe(true);
    expect(b.y + b.halfHeight).toBeCloseTo(3, 10);
  });

  it('holds a box that comes down onto the platform from above', () => {
    const b = body(1.5, 4.1);
    const result = moveBody(level, b, 0, -0.3);
    expect(result.landed).toBe(true);
    expect(feet(b)).toBeCloseTo(4, 10);
  });

  it('stops a box swimming sideways into the platform flush with its end', () => {
    const b = body(0.5, 3.2); // level with the platform row, left of it
    const result = moveBody(level, b, 0.5, 0);
    expect(result.hitWall).toBe(true);
    expect(b.x + b.halfWidth).toBeCloseTo(1, 10);
  });

  it('never lets a box rising at full speed pop out above the platform', () => {
    const b = body(1.5, 2);
    for (let i = 0; i < 30; i += 1) moveBody(level, b, 0, 0.9);
    expect(b.y + b.halfHeight).toBeCloseTo(3, 10);
  });
});

describe('moveBody - walls and ceilings', () => {
  it('stops a box walking into a rock pillar flush with its face', () => {
    const b = body(3.5, 1);
    const result = moveBody(level, b, 0.5, 0);
    expect(result.hitWall).toBe(true);
    expect(b.x + b.halfWidth).toBeCloseTo(4, 10);
  });

  it('stops a box moving left into the pillar from the other side', () => {
    const b = body(5.5, 1);
    const result = moveBody(level, b, -0.5, 0);
    expect(result.hitWall).toBe(true);
    expect(b.x - b.halfWidth).toBeCloseTo(5, 10);
  });

  it('treats the level edges as walls', () => {
    const b = body(0.4, 1);
    expect(moveBody(level, b, -0.3, 0).hitWall).toBe(true);
    expect(b.x - b.halfWidth).toBeCloseTo(0, 10);
  });

  it('bumps a rising box on rock above and holds its head under it', () => {
    const b = body(6.5, 4.0);
    const result = moveBody(level, b, 0, 0.5);
    expect(result.hitCeiling).toBe(true);
    expect(b.y + b.halfHeight).toBeCloseTo(5, 10);
  });

  it('slides along a wall: blocked sideways, still free to fall', () => {
    const b = body(3.6, 3.5); // beside the pillar's top, in open water
    const result = moveBody(level, b, 0.3, -0.2);
    expect(result.hitWall).toBe(false); // the pillar ends at row 2; row 3 is open
    const low = body(3.6, 1.5);
    const sliding = moveBody(level, low, 0.3, -0.2);
    expect(sliding.hitWall).toBe(true);
    expect(sliding.landed).toBe(false);
    expect(feet(low)).toBeCloseTo(1.3, 10);
  });

  it('refuses a move of a whole tile or more, which could tunnel through rock', () => {
    expect(() => moveBody(level, body(1.5, 1), 1, 0)).toThrow(/under one tile/);
  });
});
