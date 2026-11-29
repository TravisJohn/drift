/**
 * AscentRun - the rules of one Hadal ascent: climb from the sea floor to
 * the surface.
 *
 * Falling never kills. Passing a checkpoint marks progress, and if the
 * robot falls more than `tetherCatchTiles` below the last checkpoint the
 * ship's tether catches it and winches it back there, so a fall costs at
 * most the climb since that checkpoint. `recall()` does the same on
 * request: the way out if the player is ever stuck.
 *
 * The fight: enemies patrol (ascent/enemies.ts) and the robot's energy
 * extractor (ascent/extractor.ts) fires while aiming. A hit destroys the
 * enemy and refills every stroke.
 *
 * Pure TypeScript: `step(dt, input)` advances one fixed step and returns
 * what happened, so the overlay, sounds and ship AI can react without the
 * rules knowing about them (the VesperRun pattern).
 */
import { gameConfig } from '../config/gameConfig';
import { hadalLevelRows } from '../content/hadalLevel';
import { type AscentLevel, type Checkpoint, parseAscentLevel, standingSpot } from './ascentLevel';
import {
  type AscentTuning,
  type RobotEvent,
  type RobotInput,
  RobotController,
} from './robotController';
import { type EnemyEvent, EnemyField } from './enemies';
import { Extractor, type ExtractorEvent, aimDirection } from './extractor';
import { coveredCells } from './tilePhysics';

export type AscentMode = 'climbing' | 'surfaced';

/** One step of the player's intent: movement, plus aiming and firing. */
export interface AscentInput extends RobotInput {
  /** Where the extractor points, in level coordinates (only while aiming). */
  readonly aim?: { readonly x: number; readonly y: number } | null;
  /** Fire the extractor this step (only acts while aiming). */
  readonly fire?: boolean;
}

export type AscentEvent =
  | RobotEvent
  | EnemyEvent
  | ExtractorEvent
  /** A hit drained an enemy: every stroke is back. */
  | { readonly type: 'extracted'; readonly enemy: number }
  /** A landing far enough below the jump's peak to count as a fall. */
  | { readonly type: 'fell'; readonly tiles: number }
  | { readonly type: 'checkpoint'; readonly index: number }
  /** The tether caught a long fall and winched the robot back. */
  | { readonly type: 'caught'; readonly checkpoint: number }
  /** The player asked to be winched back to the last checkpoint. */
  | { readonly type: 'recalled'; readonly checkpoint: number }
  | { readonly type: 'surfaced'; readonly seconds: number };

let hadalLevel: AscentLevel | null = null;

/** The Hadal climb, parsed once on first use. */
export function getHadalLevel(): AscentLevel {
  hadalLevel ??= parseAscentLevel(hadalLevelRows);
  return hadalLevel;
}

const cellKey = (col: number, row: number): string => `${col},${row}`;

export class AscentRun {
  mode: AscentMode = 'climbing';
  /** Seconds of climbing so far. */
  time = 0;
  /** Highest feet height reached, in tiles. */
  best: number;
  readonly robot: RobotController;
  readonly enemies: EnemyField;
  readonly extractor: Extractor;
  private current: Checkpoint;
  private readonly markers = new Map<string, Checkpoint>();

  constructor(
    readonly level: AscentLevel = getHadalLevel(),
    private readonly cfg: AscentTuning = gameConfig.ascent,
  ) {
    for (const point of level.checkpoints) {
      // Fail at once on a marker over open water, not when it is reached.
      standingSpot(level, point);
      this.markers.set(cellKey(point.col, point.row), point);
    }
    const [first] = level.checkpoints;
    if (!first) throw new Error('AscentRun: the level has no start checkpoint');
    this.current = first;
    const start = standingSpot(level, level.start);
    this.robot = new RobotController(level, start.x, start.y, cfg);
    this.enemies = new EnemyField(level, cfg.fight);
    this.extractor = new Extractor(level, cfg.fight);
    this.best = start.y;
  }

  /** The checkpoint the robot returns to: 0 is the start. */
  get checkpoint(): Checkpoint {
    return this.current;
  }

  /** Tiles from the robot's feet to the surface (the top of the level). */
  get depth(): number {
    return Math.max(0, this.level.height - this.robot.feet);
  }

  /** The extractor's direction while aiming (unit vector), or null. */
  aimFor(input: AscentInput): { x: number; y: number } | null {
    if (!input.aim) return null;
    const { body } = this.robot;
    return aimDirection(body.x, body.y, input.aim.x, input.aim.y);
  }

  step(dt: number, input: AscentInput): AscentEvent[] {
    if (this.mode !== 'climbing') return [];
    this.time += dt;
    const aim = this.aimFor(input);
    const events: AscentEvent[] = this.robot.step(dt, { ...input, aiming: input.aim != null });
    events.push(...this.enemies.step(dt, this.robot));
    if (input.fire && aim) {
      events.push(...this.extractor.fire(this.robot.body.x, this.robot.body.y, aim.x, aim.y));
    }
    for (const event of this.extractor.step(dt, this.enemies)) {
      events.push(event);
      if (event.type === 'hit') {
        this.robot.refillAll();
        events.push({ type: 'extracted', enemy: event.enemy });
      }
    }
    for (const event of [...events]) {
      if (event.type === 'landed' && event.drop >= this.cfg.fallReportTiles) {
        events.push({ type: 'fell', tiles: event.drop });
      }
    }
    this.best = Math.max(this.best, this.robot.feet);

    const cells = coveredCells(this.robot.body);
    if (cells.some(({ col, row }) => this.level.isExit(col, row))) {
      this.mode = 'surfaced';
      events.push({ type: 'surfaced', seconds: this.time });
      return events;
    }
    for (const { col, row } of cells) {
      const marker = this.markers.get(cellKey(col, row));
      // Only forward: brushing an earlier marker after a fall changes nothing.
      if (marker && marker.index > this.current.index) {
        this.current = marker;
        events.push({ type: 'checkpoint', index: marker.index });
      }
    }

    const floor = standingSpot(this.level, this.current).y - this.cfg.tetherCatchTiles;
    if (this.robot.feet < floor) {
      this.returnToCheckpoint();
      events.push({ type: 'caught', checkpoint: this.current.index });
    }
    return events;
  }

  /** Winch the robot back to the last checkpoint (the player asked). */
  recall(): AscentEvent[] {
    if (this.mode !== 'climbing') return [];
    this.returnToCheckpoint();
    return [{ type: 'recalled', checkpoint: this.current.index }];
  }

  private returnToCheckpoint(): void {
    const spot = standingSpot(this.level, this.current);
    this.robot.placeAt(spot.x, spot.y);
    this.extractor.cancel();
  }
}
