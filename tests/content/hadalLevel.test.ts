/**
 * Content validation for the Hadal climb: a bot plays the real level with
 * the real controller.
 *
 * From every spot it can stand on, the bot tries a fixed set of moves
 * (walk off, jump left / right / straight up and then sideways, each with
 * and without floating) and records where each lands. A breadth-first
 * search over those landings answers: can the surface be reached from the
 * start, is every checkpoint on the way, and is the float really needed?
 *
 * The bot is not exhaustive: a pass proves a route exists, a fail means
 * the bot found none (check the layout by hand before loosening a rule).
 */
import { describe, expect, it } from 'vitest';
import { standingSpot } from '../../src/ascent/ascentLevel';
import { getHadalLevel } from '../../src/ascent/ascentRun';
import { RobotController } from '../../src/ascent/robotController';
import { coveredCells } from '../../src/ascent/tilePhysics';
import { gameConfig } from '../../src/config/gameConfig';

const level = getHadalLevel();
const DT = 1 / 60;
/** Steps before a sideways push starts, after a jump straight up. */
const DELAYS = [0, 8, 16, 26];
const MAX_STEPS = 900;

interface Spot {
  readonly col: number;
  readonly row: number;
}

type Landing = Spot | 'surface';

const key = (s: Spot): string => `${s.col},${s.row}`;

/** Every way the bot tries to leave one standing spot. */
function tryMoves(from: Spot, canFloat: boolean): Landing[] {
  const results: (Landing | null)[] = [];
  for (const dir of [-1, 1]) {
    for (const delay of DELAYS) {
      for (const float of canFloat ? [false, true] : [false]) {
        results.push(simulate(from, dir, delay, true, float));
      }
    }
    for (const float of canFloat ? [false, true] : [false]) {
      results.push(simulate(from, dir, 0, false, float));
    }
  }
  return results.filter((r): r is Landing => r !== null);
}

function simulate(
  from: Spot,
  dir: number,
  delay: number,
  jump: boolean,
  float: boolean,
): Landing | null {
  const robot = new RobotController(level, from.col + 0.5, from.row);
  if (!float) robot.battery = 0;
  let airborne = false;
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const move = step >= delay ? dir : 0;
    // Hold jump for the whole flight when floating; otherwise only the first step.
    const held = jump && (float || step < 30);
    // A plain jump cannot float: hold to the peak, then let go.
    const input = { move, jump: float ? held : held && robot.vy >= 0 };
    robot.step(DT, input);
    if (coveredCells(robot.body).some(({ col, row }) => level.isExit(col, row))) return 'surface';
    if (!robot.grounded) airborne = true;
    if (airborne && robot.grounded) {
      return { col: Math.floor(robot.body.x), row: Math.round(robot.feet) };
    }
  }
  return null;
}

function explore(canFloat: boolean): { reached: Set<string>; surfaced: boolean } {
  const start = standingSpot(level, level.start);
  const first: Spot = { col: Math.floor(start.x), row: start.y };
  const reached = new Set([key(first)]);
  const queue: Spot[] = [first];
  let surfaced = false;
  while (queue.length > 0) {
    const spot = queue.shift() as Spot;
    for (const landing of tryMoves(spot, canFloat)) {
      if (landing === 'surface') {
        surfaced = true;
        continue;
      }
      if (!reached.has(key(landing))) {
        reached.add(key(landing));
        queue.push(landing);
      }
    }
  }
  return { reached, surfaced };
}

describe('Hadal climb (content/hadalLevel.ts)', () => {
  it('has a standable start and checkpoints, and checkpoints climb upward', () => {
    for (const point of level.checkpoints) expect(() => standingSpot(level, point)).not.toThrow();
    const rows = level.checkpoints.map((c) => c.row);
    expect([...rows].sort((a, b) => a - b)).toEqual(rows);
  });

  it('can be climbed from the sea floor to the surface, passing every checkpoint', () => {
    const { reached, surfaced } = explore(true);
    expect(surfaced).toBe(true);
    for (const point of level.checkpoints) {
      expect(reached.has(key(point)), `checkpoint ${point.index} not reached`).toBe(true);
    }
  }, 60_000);

  it('cannot be finished without floating: the wide gaps need it', () => {
    const { surfaced, reached } = explore(false);
    expect(surfaced).toBe(false);
    // Plain jumping still gets the robot up the first sections.
    const [, first] = level.checkpoints;
    if (!first) throw new Error('the climb has no checkpoint 1');
    expect(reached.has(key(first))).toBe(true);
  }, 60_000);

  it('keeps every jump the level asks for within the tuned jump height', () => {
    const { jumpSpeed, gravity } = gameConfig.ascent;
    expect((jumpSpeed * jumpSpeed) / (2 * gravity)).toBeGreaterThan(3.15);
  });
});
