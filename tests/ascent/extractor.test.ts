import { describe, expect, it } from 'vitest';
import { parseAscentLevel } from '../../src/ascent/ascentLevel';
import { EnemyField } from '../../src/ascent/enemies';
import { Extractor, type ExtractorEvent, aimDirection } from '../../src/ascent/extractor';
import { RobotController } from '../../src/ascent/robotController';
import { gameConfig } from '../../src/config/gameConfig';

const bolt = gameConfig.ascent.fight.bolt;
const DT = 1 / 60;

// An enemy at (12.5, 5.5), a rock wall at column 6 rows 2-3, a platform at row 8.
const level = parseAscentLevel([
  'E...................', // 9
  '..........====......', // 8
  '....................', // 7
  '....................', // 6
  '............R.......', // 5
  '....................', // 4
  '......#.............', // 3
  '......#.............', // 2
  '.S..................', // 1
  '####################', // 0
]);

/** Enemies that stand still, so a test can aim exactly. */
function stillEnemies(): EnemyField {
  return new EnemyField(level, {
    ...gameConfig.ascent.fight,
    enemy: { ...gameConfig.ascent.fight.enemy, speed: 0 },
  });
}

function flyUntilDone(ex: Extractor, enemies: EnemyField, steps = 120): ExtractorEvent[] {
  const events: ExtractorEvent[] = [];
  for (let i = 0; i < steps && ex.bolt; i += 1) events.push(...ex.step(DT, enemies));
  return events;
}

describe('aimDirection', () => {
  it('gives a unit vector toward the target, or null on top of it', () => {
    const d = aimDirection(0, 0, 3, 4);
    expect(d?.x).toBeCloseTo(0.6, 9);
    expect(d?.y).toBeCloseTo(0.8, 9);
    expect(aimDirection(1, 1, 1, 1)).toBeNull();
  });
});

describe('Extractor', () => {
  it('fires a bolt that travels at bolt speed, not instantly', () => {
    const ex = new Extractor(level);
    expect(ex.fire(2, 5.5, 1, 0)).toEqual([{ type: 'fired' }]);
    const startX = ex.bolt?.x ?? 0;
    ex.step(DT, stillEnemies());
    expect((ex.bolt?.x ?? 0) - startX).toBeCloseTo(bolt.speed * DT, 6);
  });

  it('flies one bolt at a time, then waits out the cooldown', () => {
    const ex = new Extractor(level);
    const enemies = stillEnemies();
    ex.fire(2, 7, 1, 0);
    expect(ex.fire(2, 7, 1, 0)).toEqual([]);
    flyUntilDone(ex, enemies);
    expect(ex.bolt).toBeNull();
    // The bolt is gone; once the cooldown passes a new shot goes.
    for (let i = 0; i < 60; i += 1) ex.step(DT, enemies);
    expect(ex.ready).toBe(true);
  });

  it('destroys the enemy it reaches and reports the hit', () => {
    const ex = new Extractor(level);
    const enemies = stillEnemies();
    ex.fire(6.5, 5.5, 1, 0);
    const events = flyUntilDone(ex, enemies);
    expect(events).toContainEqual(expect.objectContaining({ type: 'hit', enemy: 0 }));
    expect(enemies.enemies[0]?.alive).toBe(false);
  });

  it('is stopped by rock', () => {
    const ex = new Extractor(level);
    ex.fire(3.5, 2.5, 1, 0);
    const events = flyUntilDone(ex, stillEnemies());
    expect(events).toContainEqual(expect.objectContaining({ type: 'blocked' }));
    const blocked = events.find((e) => e.type === 'blocked');
    expect(blocked?.type === 'blocked' && blocked.x).toBeGreaterThanOrEqual(6);
    expect(blocked?.type === 'blocked' && blocked.x).toBeLessThan(6.2);
  });

  it('stops at a platform, as at rock (no shooting through solid tiles)', () => {
    const ex = new Extractor(level);
    ex.fire(11.5, 6.5, 0, 1);
    const events = flyUntilDone(ex, stillEnemies());
    const blocked = events.find((e) => e.type === 'blocked');
    expect(blocked?.type === 'blocked' && blocked.y).toBeGreaterThanOrEqual(8);
    expect(blocked?.type === 'blocked' && blocked.y).toBeLessThan(8.2);
  });

  it('fades out at its range, short of a target too far away', () => {
    const ex = new Extractor(level);
    const enemies = stillEnemies();
    ex.fire(12.5 - bolt.range - 1.5, 5.5, 1, 0);
    const events = flyUntilDone(ex, enemies);
    expect(events).toEqual([{ type: 'faded' }]);
    expect(enemies.enemies[0]?.alive).toBe(true);
  });

  it('misses a moving enemy when aimed straight at it from afar: a shot must lead', () => {
    const moving = new EnemyField(level);
    const enemy = moving.enemies[0];
    if (!enemy) throw new Error('fixture has no enemy');
    const ex = new Extractor(level);
    // Aim at where it is now, from 8 tiles below-left; it moves on meanwhile.
    const from = { x: enemy.x - 5, y: enemy.y - 6 };
    const dir = aimDirection(from.x, from.y, enemy.x, enemy.y);
    if (!dir) throw new Error('no direction');
    ex.fire(from.x, from.y, dir.x, dir.y);
    const bystander = new RobotController(level, 1.5, 1); // far from every enemy
    const events: ExtractorEvent[] = [];
    for (let i = 0; i < 120 && ex.bolt; i += 1) {
      moving.step(DT, bystander);
      events.push(...ex.step(DT, moving));
    }
    expect(events.some((e) => e.type === 'hit')).toBe(false);
  });

  it('drops a bolt in flight when cancelled', () => {
    const ex = new Extractor(level);
    ex.fire(2, 7, 1, 0);
    ex.cancel();
    expect(ex.bolt).toBeNull();
  });
});
