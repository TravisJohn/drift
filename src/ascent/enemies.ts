/**
 * Enemies - the hostile robots of the Hadal climb (the fight, PRD 11).
 * Pure TypeScript; `step` is one fixed step.
 *
 * Each enemy patrols left and right of its home cell (an R in the level),
 * turning at the end of its reach or at a solid tile. Touching one knocks the
 * diving robot away and costs it a stroke, then the robot is safe from
 * bumps for a moment (it blinks). An enemy hit by the extractor is
 * destroyed; it returns home after a while, but only once the robot is
 * well away, so it never pops back into view.
 */
import { gameConfig } from '../config/gameConfig';
import { type AscentLevel, type TilePoint, isSolid } from './ascentLevel';
import type { AscentTuning, RobotController } from './robotController';
import type { Body } from './tilePhysics';

export interface Enemy {
  readonly id: number;
  x: number;
  readonly y: number;
  /** Patrol limits for the enemy's centre. */
  readonly minX: number;
  readonly maxX: number;
  readonly homeX: number;
  dir: 1 | -1;
  alive: boolean;
  /** Seconds since it was destroyed (0 while alive). */
  downFor: number;
}

export type EnemyEvent =
  | { readonly type: 'bumped'; readonly enemy: number }
  | { readonly type: 'respawned'; readonly enemy: number };

type FightTuning = AscentTuning['fight'];

/**
 * How far an enemy at `home` may patrol: up to `reach` tiles each side of
 * its cell centre, stopping its body short of any solid tile.
 */
export function patrolSpan(
  level: AscentLevel,
  home: TilePoint,
  reach: number,
  radius: number,
): { minX: number; maxX: number } {
  const centre = home.col + 0.5;
  const scan = Math.ceil(reach) + 1;
  // Nearest solid face on each side within reach (outside the level is rock).
  let leftFace = -Infinity;
  for (let col = home.col - 1; col >= home.col - scan; col -= 1) {
    if (isSolid(level.tileAt(col, home.row))) {
      leftFace = col + 1;
      break;
    }
  }
  let rightFace = Infinity;
  for (let col = home.col + 1; col <= home.col + scan; col += 1) {
    if (isSolid(level.tileAt(col, home.row))) {
      rightFace = col;
      break;
    }
  }
  return {
    minX: Math.max(centre - reach, leftFace + radius),
    maxX: Math.min(centre + reach, rightFace - radius),
  };
}

/** Does a circle touch an axis-aligned box? */
export function circleTouchesBody(cx: number, cy: number, radius: number, body: Body): boolean {
  const nearX = Math.max(body.x - body.halfWidth, Math.min(cx, body.x + body.halfWidth));
  const nearY = Math.max(body.y - body.halfHeight, Math.min(cy, body.y + body.halfHeight));
  return (cx - nearX) ** 2 + (cy - nearY) ** 2 < radius * radius;
}

export class EnemyField {
  readonly enemies: Enemy[];
  /** Seconds the robot is still safe from bumps. */
  private safeLeft = 0;

  constructor(
    level: AscentLevel,
    private readonly cfg: FightTuning = gameConfig.ascent.fight,
  ) {
    const { radius, patrolTiles } = cfg.enemy;
    this.enemies = level.enemies.map((home, id) => {
      const span = patrolSpan(level, home, patrolTiles, radius);
      return {
        id,
        x: home.col + 0.5,
        y: home.row + 0.5,
        ...span,
        homeX: home.col + 0.5,
        dir: id % 2 === 0 ? 1 : -1,
        alive: true,
        downFor: 0,
      };
    });
  }

  /** Is the robot in its moment of safety after a bump (it blinks)? */
  get safe(): boolean {
    return this.safeLeft > 0;
  }

  step(dt: number, robot: RobotController): EnemyEvent[] {
    const events: EnemyEvent[] = [];
    this.safeLeft = Math.max(0, this.safeLeft - dt);
    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        this.tryRespawn(enemy, dt, robot, events);
        continue;
      }
      this.patrol(enemy, dt);
      if (!this.safe && circleTouchesBody(enemy.x, enemy.y, this.cfg.enemy.radius, robot.body)) {
        this.bump(enemy, robot);
        events.push({ type: 'bumped', enemy: enemy.id });
      }
    }
    return events;
  }

  /** The extractor hit this enemy. */
  destroy(id: number): void {
    const enemy = this.enemies[id];
    if (!enemy?.alive) return;
    enemy.alive = false;
    enemy.downFor = 0;
  }

  private patrol(enemy: Enemy, dt: number): void {
    enemy.x += enemy.dir * this.cfg.enemy.speed * dt;
    if (enemy.x >= enemy.maxX) {
      enemy.x = enemy.maxX;
      enemy.dir = -1;
    } else if (enemy.x <= enemy.minX) {
      enemy.x = enemy.minX;
      enemy.dir = 1;
    }
  }

  private bump(enemy: Enemy, robot: RobotController): void {
    const { knockSpeed, knockLift, safeSeconds } = this.cfg.bump;
    const away = robot.body.x >= enemy.x ? 1 : -1;
    robot.knock(away * knockSpeed, knockLift);
    robot.spendStroke();
    this.safeLeft = safeSeconds;
  }

  private tryRespawn(enemy: Enemy, dt: number, robot: RobotController, events: EnemyEvent[]): void {
    const { respawnSeconds, respawnDistance } = this.cfg.enemy;
    enemy.downFor += dt;
    if (enemy.downFor < respawnSeconds) return;
    const distance = Math.hypot(robot.body.x - enemy.homeX, robot.body.y - enemy.y);
    if (distance < respawnDistance) return;
    enemy.alive = true;
    enemy.downFor = 0;
    enemy.x = enemy.homeX;
    events.push({ type: 'respawned', enemy: enemy.id });
  }
}
