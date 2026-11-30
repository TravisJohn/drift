import { describe, expect, it } from 'vitest';
import { parseAscentLevel } from '../../src/ascent/ascentLevel';
import { EnemyField, circleTouchesBody, patrolSpan } from '../../src/ascent/enemies';
import { RobotController } from '../../src/ascent/robotController';
import { gameConfig } from '../../src/config/gameConfig';

const fight = gameConfig.ascent.fight;
const { radius, patrolTiles } = fight.enemy;
const DT = 1 / 60;

// An enemy in open water (row 6, column 10), one hemmed in by rock
// (row 3, column 3, rock at columns 1 and 5) and one beside a platform
// (row 3, column 14, platform at column 16).
const level = parseAscentLevel([
  'E...................', // 8
  '....................', // 7
  '..........R.........', // 6
  '....................', // 5
  '....................', // 4
  '.#.R.#........R.=...', // 3
  '....................', // 2
  '.S..................', // 1
  '####################', // 0
]);

function robotAt(x: number, feet: number): RobotController {
  const robot = new RobotController(level, x, feet);
  robot.grounded = false;
  return robot;
}

const far = (): RobotController => robotAt(1.5, 1);

function field(): EnemyField {
  return new EnemyField(level);
}

describe('patrolSpan', () => {
  it('reaches the full patrol distance each side in open water', () => {
    const span = patrolSpan(level, { col: 10, row: 6 }, patrolTiles, radius);
    expect(span.minX).toBeCloseTo(10.5 - patrolTiles, 9);
    expect(span.maxX).toBeCloseTo(10.5 + patrolTiles, 9);
  });

  it('stops the body short of rock on either side', () => {
    const span = patrolSpan(level, { col: 3, row: 3 }, patrolTiles, radius);
    expect(span.minX).toBeCloseTo(2 + radius, 9);
    expect(span.maxX).toBeCloseTo(5 - radius, 9);
  });

  it('turns short of a platform, just as at rock', () => {
    const span = patrolSpan(level, { col: 14, row: 3 }, patrolTiles, radius);
    expect(span.maxX).toBeCloseTo(16 - radius, 10);
    expect(span.minX).toBeCloseTo(14.5 - patrolTiles, 10);
  });

  it('treats the level edge as rock', () => {
    const edge = parseAscentLevel(['E...', 'R...', '.S..', '####']);
    const span = patrolSpan(edge, { col: 0, row: 2 }, patrolTiles, radius);
    expect(span.minX).toBeCloseTo(radius, 9);
  });
});

describe('circleTouchesBody', () => {
  const body = { x: 5, y: 5, halfWidth: 0.3, halfHeight: 0.4 };
  it('finds a touch at a side and a corner, and none just beyond', () => {
    expect(circleTouchesBody(5.7, 5, 0.45, body)).toBe(true);
    expect(circleTouchesBody(5.8, 5, 0.45, body)).toBe(false);
    expect(circleTouchesBody(5.5, 5.6, 0.45, body)).toBe(true);
    expect(circleTouchesBody(5.7, 5.8, 0.45, body)).toBe(false);
  });
});

describe('EnemyField', () => {
  it('places one enemy per R, bottom up, at its cell centre', () => {
    const f = field();
    expect(f.enemies.map((e) => [e.x, e.y])).toEqual([
      [3.5, 3.5],
      [14.5, 3.5],
      [10.5, 6.5],
    ]);
    expect(f.enemies.every((e) => e.alive)).toBe(true);
  });

  it('patrols back and forth inside its span', () => {
    const f = field();
    const enemy = f.enemies[1];
    if (!enemy) throw new Error('fixture has no second enemy');
    const robot = far();
    let turned = 0;
    let lastDir = enemy.dir;
    for (let i = 0; i < 60 * 12; i += 1) {
      f.step(DT, robot);
      expect(enemy.x).toBeGreaterThanOrEqual(enemy.minX);
      expect(enemy.x).toBeLessThanOrEqual(enemy.maxX);
      if (enemy.dir !== lastDir) turned += 1;
      lastDir = enemy.dir;
    }
    expect(turned).toBeGreaterThanOrEqual(2);
  });

  it('knocks the robot away and costs a stroke on a bump, then gives a moment of safety', () => {
    const f = field();
    const enemy = f.enemies[1];
    if (!enemy) throw new Error('fixture has no second enemy');
    const robot = robotAt(enemy.x + 0.6, enemy.y - 0.42);
    const events = f.step(DT, robot);
    expect(events).toContainEqual({ type: 'bumped', enemy: 1 });
    expect(robot.vx).toBeCloseTo(fight.bump.knockSpeed, 9);
    expect(robot.vy).toBeCloseTo(fight.bump.knockLift, 9);
    expect(robot.strokes).toBe(gameConfig.ascent.swim.strokes - 1);
    expect(f.safe).toBe(true);
    // Still touching, but safe: no second bump straight away.
    robot.placeAt(enemy.x + 0.6, enemy.y - 0.42);
    expect(f.step(DT, robot).some((e) => e.type === 'bumped')).toBe(false);
    for (let i = 0; i < 60 * fight.bump.safeSeconds; i += 1) f.step(DT, far());
    expect(f.safe).toBe(false);
  });

  it('knocks to the left when the robot is on the left', () => {
    const f = field();
    const enemy = f.enemies[1];
    if (!enemy) throw new Error('fixture has no second enemy');
    const robot = robotAt(enemy.x - 0.6, enemy.y - 0.42);
    f.step(DT, robot);
    expect(robot.vx).toBeLessThan(0);
  });

  it('does not bump once destroyed, and comes back home only after the wait and when the robot is away', () => {
    const f = field();
    const enemy = f.enemies[1];
    if (!enemy) throw new Error('fixture has no second enemy');
    for (let i = 0; i < 30; i += 1) f.step(DT, far()); // moved off home
    f.destroy(1);
    const near = robotAt(enemy.homeX + 1, enemy.y - 0.42);
    expect(f.step(DT, near).some((e) => e.type === 'bumped')).toBe(false);

    // The wait passes, but the robot is close: still gone.
    for (let i = 0; i < 60 * fight.enemy.respawnSeconds + 5; i += 1) f.step(DT, near);
    expect(enemy.alive).toBe(false);

    // Far enough away: it returns, at home.
    const events = f.step(DT, far());
    expect(events).toContainEqual({ type: 'respawned', enemy: 1 });
    expect(enemy.alive).toBe(true);
    expect(enemy.x).toBeCloseTo(enemy.homeX, 1);
  });

  it('ignores destroying an enemy twice or one that does not exist', () => {
    const f = field();
    f.destroy(0);
    f.destroy(0);
    f.destroy(99);
    expect(f.enemies.filter((e) => !e.alive)).toHaveLength(1);
  });
});
