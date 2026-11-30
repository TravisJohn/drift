/**
 * Collision invariants, checked by playing the real Hadal climb with
 * random input (moves, jumps, stroke taps, aiming, firing) while enemies
 * patrol and bump the robot.
 *
 * After every step the robot's box overlaps no solid tile, rock or
 * platform. Moves are under a tile per step, so a box that never overlaps
 * a solid tile has never passed through one: not falling, rising,
 * swimming sideways, nor knocked back by a bump.
 */
import { describe, expect, it } from 'vitest';
import { isSolid } from '../../src/ascent/ascentLevel';
import { type AscentInput, AscentRun, getHadalLevel } from '../../src/ascent/ascentRun';
import { coveredCells } from '../../src/ascent/tilePhysics';

const DT = 1 / 60;
const level = getHadalLevel();

/** A small seeded random generator, so a failure can be replayed. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Cells the box overlaps by more than a hair (touching is not overlapping). */
function overlappedCells(run: AscentRun): { col: number; row: number }[] {
  const { body } = run.robot;
  const shrink = 1e-4;
  return coveredCells({
    x: body.x,
    y: body.y,
    halfWidth: body.halfWidth - shrink,
    halfHeight: body.halfHeight - shrink,
  });
}

interface Violation {
  readonly seed: number;
  readonly step: number;
  readonly kind: string;
  readonly at: string;
}

function play(seed: number, steps: number): Violation[] {
  const random = seeded(seed);
  const run = new AscentRun(level);
  const violations: Violation[] = [];
  let input: AscentInput = { move: 0, jump: false };
  for (let step = 0; step < steps && run.mode === 'climbing'; step += 1) {
    if (step % 8 === 0) {
      const aiming = random() < 0.25;
      input = {
        move: Math.floor(random() * 3) - 1,
        jump: random() < 0.35,
        aim: aiming ? { x: random() * level.width, y: run.robot.body.y + random() * 8 - 4 } : null,
        fire: aiming && random() < 0.5,
      };
    } else if (step % 8 === 1) {
      input = { ...input, jump: false, fire: false };
    }
    run.step(DT, input);
    const { body } = run.robot;
    const at = `x=${body.x.toFixed(3)} feet=${run.robot.feet.toFixed(3)}`;

    for (const { col, row } of overlappedCells(run)) {
      const tile = level.tileAt(col, row);
      if (isSolid(tile)) violations.push({ seed, step, kind: `inside ${tile} ${col},${row}`, at });
    }
  }
  return violations;
}

describe('Hadal climb collision invariants (random play)', () => {
  it('never lets the robot into rock or a platform from any side', () => {
    const violations: Violation[] = [];
    for (let seed = 1; seed <= 24; seed += 1) violations.push(...play(seed, 6000));
    expect(violations.slice(0, 5)).toEqual([]);
  }, 120_000);
});
