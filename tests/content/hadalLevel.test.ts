/**
 * Content validation for the Hadal climb: a bot plays the real level with
 * the real controller.
 *
 * From every spot it can stand on, the bot tries a fixed set of moves:
 * jump or walk off, swim 0 to 5 strokes (tapping at the top of each rise
 * or at a steady quick rhythm), steering left or right from a few
 * different moments, for a short push or the whole way. It records where
 * each lands. A breadth-first search over those landings answers: can the
 * surface be reached, is every checkpoint on the way, and does the climb
 * really ask for the strokes?
 *
 * The bot is not exhaustive: a pass proves a route exists, a fail means
 * the bot found none (check the layout by hand before loosening a rule).
 */
import { describe, expect, it } from 'vitest';
import { standingSpot } from '../../src/ascent/ascentLevel';
import { patrolSpan } from '../../src/ascent/enemies';
import { getHadalLevel } from '../../src/ascent/ascentRun';
import { type AscentTuning, RobotController } from '../../src/ascent/robotController';
import { coveredCells } from '../../src/ascent/tilePhysics';
import { gameConfig } from '../../src/config/gameConfig';

const level = getHadalLevel();
const DT = 1 / 60;
const MAX_STEPS = 1500;
/** Step the sideways push starts, and how long it lasts (Infinity: to the end). */
const DELAYS = [0, 45, 100];
const PUSHES = [20, Infinity];
const STROKE_COUNTS = [0, 2, 3, 5];
/** Steps between taps for the quick rhythm. */
const QUICK = 14;

interface Spot {
  readonly col: number;
  readonly row: number;
}

type Landing = Spot | 'surface';

interface Move {
  readonly jump: boolean;
  readonly dir: number;
  readonly delay: number;
  readonly push: number;
  readonly strokes: number;
  readonly rhythm: 'apex' | 'quick';
}

const key = (s: Spot): string => `${s.col},${s.row}`;

function moves(): Move[] {
  const list: Move[] = [];
  for (const strokes of STROKE_COUNTS) {
    for (const rhythm of ['apex', 'quick'] as const) {
      list.push({ jump: true, dir: 0, delay: 0, push: 0, strokes, rhythm });
      for (const dir of [-1, 1]) {
        list.push({ jump: false, dir, delay: 0, push: Infinity, strokes, rhythm });
        for (const delay of DELAYS) {
          for (const push of PUSHES) list.push({ jump: true, dir, delay, push, strokes, rhythm });
        }
      }
    }
  }
  return list;
}

const MOVES = moves();

function simulate(from: Spot, move: Move, cfg: AscentTuning): Landing | null {
  const robot = new RobotController(level, from.col + 0.5, from.row, cfg);
  let used = 0;
  let lastTap = -1000;
  let airborne = false;
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const steering = step >= move.delay && step < move.delay + move.push;
    let tap = false;
    if (step === 0) {
      tap = move.jump;
    } else if (airborne && used < move.strokes && robot.strokes > 0) {
      tap = move.rhythm === 'apex' ? robot.vy <= 0 && step - lastTap > 2 : step - lastTap >= QUICK;
      if (tap) used += 1;
    }
    if (tap) lastTap = step;
    robot.step(DT, { move: steering ? move.dir : 0, jump: tap });
    if (coveredCells(robot.body).some(({ col, row }) => level.isExit(col, row))) return 'surface';
    if (!robot.grounded) airborne = true;
    if (airborne && robot.grounded) {
      return { col: Math.floor(robot.body.x), row: Math.round(robot.feet) };
    }
  }
  return null;
}

function explore(cfg: AscentTuning): { reached: Set<string>; surfaced: boolean } {
  const start = standingSpot(level, level.start);
  const first: Spot = { col: Math.floor(start.x), row: start.y };
  const reached = new Set([key(first)]);
  const queue: Spot[] = [first];
  let surfaced = false;
  while (queue.length > 0 && !surfaced) {
    const spot = queue.shift() as Spot;
    for (const move of MOVES) {
      const landing = simulate(spot, move, cfg);
      if (landing === null) continue;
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

/** The highest standing spot in a set of reached keys, as "col,row" (for failure messages). */
function highest(reached: Set<string>): string {
  const rowOf = (spot: string): number => Number(spot.split(',')[1]);
  return [...reached].reduce((best, spot) => (rowOf(spot) > rowOf(best) ? spot : best));
}

function withStrokes(strokes: number): AscentTuning {
  return { ...gameConfig.ascent, swim: { ...gameConfig.ascent.swim, strokes } };
}

describe('Hadal climb (content/hadalLevel.ts)', () => {
  it('has a standable start and checkpoints, and checkpoints climb upward', () => {
    for (const point of level.checkpoints) expect(() => standingSpot(level, point)).not.toThrow();
    const rows = level.checkpoints.map((c) => c.row);
    expect([...rows].sort((a, b) => a - b)).toEqual(rows);
  });

  it('can be swum from the sea floor to the surface, passing every checkpoint', () => {
    const { reached, surfaced } = explore(gameConfig.ascent);
    expect(surfaced, `stuck: the highest spot reached is ${highest(reached)}`).toBe(true);
    for (const point of level.checkpoints) {
      expect(reached.has(key(point)), `checkpoint ${point.index} not reached`).toBe(true);
    }
  }, 120_000);

  it('cannot be finished on two strokes a charge: the platforms must be found', () => {
    const { surfaced, reached } = explore(withStrokes(2));
    expect(surfaced).toBe(false);
    // Short charges still get the robot off the sea floor, onto the first block.
    expect([...reached].some((spot) => spot.endsWith(',7'))).toBe(true);
  }, 120_000);
});

describe('Hadal climb enemies', () => {
  const { radius, patrolTiles } = gameConfig.ascent.fight.enemy;

  it('has the planned eight enemy robots', () => {
    expect(level.enemies).toHaveLength(8);
  });

  it('gives every enemy room to patrol, in open water', () => {
    for (const home of level.enemies) {
      const { minX, maxX } = patrolSpan(level, home, patrolTiles, radius);
      expect(maxX - minX, `enemy at row ${home.row}`).toBeGreaterThanOrEqual(2);
      for (let x = Math.floor(minX - radius); x <= Math.floor(maxX + radius - 1e-9); x += 1) {
        expect(level.tileAt(x, home.row), `enemy at row ${home.row}, col ${x}`).not.toBe('rock');
      }
    }
  });

  it('keeps enemies away from checkpoints, so arriving at one is never a bump', () => {
    for (const home of level.enemies) {
      for (const point of level.checkpoints) {
        const distance = Math.hypot(home.col - point.col, home.row - point.row);
        expect(
          distance,
          `enemy ${home.row},${home.col} near checkpoint ${point.index}`,
        ).toBeGreaterThan(4);
      }
    }
  });
});
