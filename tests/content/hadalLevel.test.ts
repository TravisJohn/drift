/**
 * Content validation for the Hadal climb: a bot plays the real level with
 * the real controller.
 *
 * From every spot it can stand on, the bot tries a fixed set of moves:
 * jump or walk off, swim 0 to 5 strokes (tapping at the top of each rise
 * or at a steady quick rhythm), steering left or right from a few
 * different moments, for a short push or the whole way. It records where
 * each lands. A breadth-first search over those landings answers: can the
 * surface be reached, is every checkpoint on the way, does every branch of
 * every fork lead on to the surface, is there no spot the climb can get
 * stuck in, and does the climb really ask for the strokes?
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

interface Exploration {
  /** Every spot the bot stood on. */
  readonly reached: Set<string>;
  readonly surfaced: boolean;
  /** Spots from which the bot found a way on to the surface. */
  readonly finishing: Set<string>;
}

const SURFACE = 'surface';

/** Explore every spot reachable from the start, then walk back from the surface. */
function explore(cfg: AscentTuning): Exploration {
  const start = standingSpot(level, level.start);
  const first: Spot = { col: Math.floor(start.x), row: start.y };
  const reached = new Set([key(first)]);
  // Landings reach a spot from these spots (the graph reversed).
  const from = new Map<string, Set<string>>();
  const link = (source: string, target: string): void => {
    const sources = from.get(target) ?? new Set<string>();
    sources.add(source);
    from.set(target, sources);
  };
  const queue: Spot[] = [first];
  while (queue.length > 0) {
    const spot = queue.shift() as Spot;
    for (const move of MOVES) {
      const landing = simulate(spot, move, cfg);
      if (landing === null) continue;
      const target = landing === 'surface' ? SURFACE : key(landing);
      link(key(spot), target);
      if (landing !== 'surface' && !reached.has(target)) {
        reached.add(target);
        queue.push(landing);
      }
    }
  }
  const finishing = new Set<string>();
  const back = [SURFACE];
  while (back.length > 0) {
    const target = back.pop() as string;
    for (const source of from.get(target) ?? []) {
      if (!finishing.has(source)) {
        finishing.add(source);
        back.push(source);
      }
    }
  }
  return { reached, surfaced: from.has(SURFACE), finishing };
}

/**
 * One branch of a fork, named by a platform only that branch uses: the
 * bot must stand on it and find a way on from it to the surface.
 */
interface Branch {
  readonly name: string;
  readonly row: number;
  readonly cols: readonly [number, number];
}

const BRANCHES: readonly Branch[] = [
  { name: 'floor caverns, safe left climb', row: 12, cols: [6, 10] },
  { name: 'floor caverns, risky right climb', row: 17, cols: [17, 20] },
  { name: 'ridge, short way up the middle', row: 152, cols: [12, 15] },
  { name: 'ridge, long way by the left wall', row: 157, cols: [0, 2] },
];

/**
 * The hop onto each risky branch, from the spot a player takes it from.
 * Risky means it needs the whole charge (or an enemy drained on the way).
 */
const RISKY_HOPS: readonly { readonly from: Spot; readonly to: Branch }[] = [
  { from: { col: 22, row: 6 }, to: BRANCHES[1] as Branch },
  { from: { col: 23, row: 141 }, to: BRANCHES[2] as Branch },
];

/** Does any single move from `from` land on the branch's platform? */
function hopLands(from: Spot, to: Branch, cfg: AscentTuning): boolean {
  return MOVES.some((move) => {
    const landing = simulate(from, move, cfg);
    return landing !== null && landing !== 'surface' && onBranch(key(landing), to);
  });
}

const onBranch = (spot: string, branch: Branch): boolean => {
  const [col, row] = spot.split(',').map(Number) as [number, number];
  return row === branch.row && col >= branch.cols[0] && col <= branch.cols[1];
};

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

  let climb: Exploration | null = null;
  /** The full-charge exploration, shared by the tests below (it is the slow part). */
  const full = (): Exploration => (climb ??= explore(gameConfig.ascent));

  it('can be swum from the sea floor to the surface, passing every checkpoint', () => {
    const { reached, surfaced } = full();
    expect(surfaced, `stuck: the highest spot reached is ${highest(reached)}`).toBe(true);
    for (const point of level.checkpoints) {
      expect(reached.has(key(point)), `checkpoint ${point.index} not reached`).toBe(true);
    }
  }, 240_000);

  it('lets both branches of every fork be climbed, each leading on to the surface', () => {
    const { reached, finishing } = full();
    for (const branch of BRANCHES) {
      const spots = [...reached].filter((spot) => onBranch(spot, branch));
      expect(spots.length, `${branch.name}: never stood on`).toBeGreaterThan(0);
      expect(
        spots.some((spot) => finishing.has(spot)),
        `${branch.name}: no way on to the surface`,
      ).toBe(true);
    }
  }, 240_000);

  it('has no spot the robot can stand on but never climb on from (no traps)', () => {
    const { reached, finishing } = full();
    const traps = [...reached].filter((spot) => !finishing.has(spot));
    expect(traps).toEqual([]);
  }, 240_000);

  it('makes each risky branch a full-charge hop: five strokes make it, four do not', () => {
    for (const { from, to } of RISKY_HOPS) {
      expect(hopLands(from, to, gameConfig.ascent), `${to.name} on five strokes`).toBe(true);
      expect(hopLands(from, to, withStrokes(4)), `${to.name} on four strokes`).toBe(false);
    }
  });

  it('can still be finished on four strokes a charge, by the safe routes', () => {
    const { reached, surfaced } = explore(withStrokes(4));
    expect(surfaced, `stuck: the highest spot reached is ${highest(reached)}`).toBe(true);
  }, 240_000);

  it('cannot be finished on two strokes a charge: the platforms must be found', () => {
    const { surfaced, reached } = explore(withStrokes(2));
    expect(surfaced).toBe(false);
    // Short charges still climb a fair way: past the floor caverns' overhang.
    const rows = [...reached].map((spot) => Number(spot.split(',')[1]));
    expect(Math.max(...rows)).toBeGreaterThan(36);
  }, 240_000);
});

describe('Hadal climb enemies', () => {
  const { radius, patrolTiles } = gameConfig.ascent.fight.enemy;

  it('has the planned seventeen enemy robots', () => {
    expect(level.enemies).toHaveLength(17);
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
