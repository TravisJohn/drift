/**
 * Extractor - the diving robot's energy extractor (the fight, PRD 11).
 * Pure TypeScript; `step` is one fixed step.
 *
 * A shot is a travelling bolt: it leaves the robot toward the aim point at
 * a fixed speed and flies straight until it hits an enemy, meets rock, or
 * runs out of range. Only one bolt flies at a time, with a short cooldown
 * between shots. The bolt does not inherit the robot's motion, so while
 * the robot sinks and the enemy patrols, a good shot leads both.
 *
 * Ledges do not stop a bolt (they are thin and one-way); rock does.
 */
import { gameConfig } from '../config/gameConfig';
import type { AscentLevel } from './ascentLevel';
import type { EnemyField } from './enemies';
import type { AscentTuning } from './robotController';

export interface Bolt {
  x: number;
  y: number;
  readonly dirX: number;
  readonly dirY: number;
  /** Tiles flown so far. */
  travelled: number;
}

export type ExtractorEvent =
  | { readonly type: 'fired' }
  | { readonly type: 'hit'; readonly enemy: number; readonly x: number; readonly y: number }
  | { readonly type: 'blocked'; readonly x: number; readonly y: number }
  | { readonly type: 'faded' };

type FightTuning = AscentTuning['fight'];

/** Largest distance a bolt moves between hit tests, in tiles. */
const SUBSTEP = 0.1;
/** The bolt leaves from this far out along the aim, not the robot's centre. */
const MUZZLE = 0.4;

/** Unit vector from one point toward another, or null when they coincide. */
export function aimDirection(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): { x: number; y: number } | null {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const length = Math.hypot(dx, dy);
  return length < 1e-6 ? null : { x: dx / length, y: dy / length };
}

export class Extractor {
  bolt: Bolt | null = null;
  private cooldownLeft = 0;

  constructor(
    private readonly level: AscentLevel,
    private readonly cfg: FightTuning = gameConfig.ascent.fight,
  ) {}

  /** Can a shot go now (no bolt in flight, cooldown over)? */
  get ready(): boolean {
    return this.bolt === null && this.cooldownLeft <= 0;
  }

  /** Fire from (x, y) along a unit direction, if ready. */
  fire(x: number, y: number, dirX: number, dirY: number): ExtractorEvent[] {
    if (!this.ready) return [];
    this.bolt = {
      x: x + dirX * MUZZLE,
      y: y + dirY * MUZZLE,
      dirX,
      dirY,
      travelled: 0,
    };
    this.cooldownLeft = this.cfg.bolt.cooldown;
    return [{ type: 'fired' }];
  }

  step(dt: number, enemies: EnemyField): ExtractorEvent[] {
    this.cooldownLeft = Math.max(0, this.cooldownLeft - dt);
    const bolt = this.bolt;
    if (!bolt) return [];
    const { speed, range } = this.cfg.bolt;
    const distance = speed * dt;
    const pieces = Math.max(1, Math.ceil(distance / SUBSTEP));
    const piece = distance / pieces;
    for (let i = 0; i < pieces; i += 1) {
      bolt.x += bolt.dirX * piece;
      bolt.y += bolt.dirY * piece;
      bolt.travelled += piece;
      const hit = this.enemyAt(bolt.x, bolt.y, enemies);
      if (hit !== null) {
        enemies.destroy(hit);
        this.bolt = null;
        return [{ type: 'hit', enemy: hit, x: bolt.x, y: bolt.y }];
      }
      if (this.level.tileAt(Math.floor(bolt.x), Math.floor(bolt.y)) === 'rock') {
        this.bolt = null;
        return [{ type: 'blocked', x: bolt.x, y: bolt.y }];
      }
      if (bolt.travelled >= range) {
        this.bolt = null;
        return [{ type: 'faded' }];
      }
    }
    return [];
  }

  /** Drop any bolt in flight (the robot was winched back). */
  cancel(): void {
    this.bolt = null;
  }

  private enemyAt(x: number, y: number, enemies: EnemyField): number | null {
    const r = this.cfg.enemy.radius;
    for (const enemy of enemies.enemies) {
      if (enemy.alive && (enemy.x - x) ** 2 + (enemy.y - y) ** 2 <= r * r) return enemy.id;
    }
    return null;
  }
}
