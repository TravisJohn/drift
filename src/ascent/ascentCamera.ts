/**
 * AscentCamera - where the side-on camera looks during the climb.
 * Pure maths, no Three.js: the renderer places a perspective camera at
 * (x, y, distance) looking straight down -z at (x, y, 0).
 *
 * The camera eases after the robot, looks a little ahead of the way it
 * faces, and leans upward because the climb goes up. It never shows past
 * the level's side walls or below the sea floor.
 */
import { gameConfig } from '../config/gameConfig';
import type { AscentTuning } from './robotController';

type CameraTuning = AscentTuning['camera'];

export interface CameraTarget {
  readonly x: number;
  /** Centre height of the robot. */
  readonly y: number;
  readonly facing: number;
}

/** Rock shown below the sea floor's surface at the lowest camera position. */
const FLOOR_MARGIN = 1.5;

export class AscentCamera {
  x: number;
  y: number;
  private ahead = 0;

  constructor(
    private readonly levelWidth: number,
    target: CameraTarget,
    private readonly cfg: CameraTuning = gameConfig.ascent.camera,
  ) {
    this.x = target.x;
    this.y = target.y + cfg.lean;
  }

  /** Half the visible height and width at the play plane, for a viewport aspect. */
  halfView(aspect: number): { halfWidth: number; halfHeight: number } {
    const halfHeight = this.cfg.distance * Math.tan((this.cfg.fov * Math.PI) / 360);
    return { halfWidth: halfHeight * aspect, halfHeight };
  }

  /**
   * The level point under a screen position, given in normalised device
   * coordinates (-1..1, y up). The camera looks straight at the play plane,
   * so this is a plain scale and offset.
   */
  screenToWorld(ndcX: number, ndcY: number, aspect: number): { x: number; y: number } {
    const { halfWidth, halfHeight } = this.halfView(aspect);
    return { x: this.x + ndcX * halfWidth, y: this.y + ndcY * halfHeight };
  }

  /** Jump straight to the target (a new run, or a winch back to a checkpoint). */
  snap(target: CameraTarget, aspect: number): void {
    this.ahead = target.facing * this.cfg.lookAhead;
    this.x = target.x + this.ahead;
    this.y = target.y + this.cfg.lean;
    this.clamp(aspect);
  }

  update(dt: number, target: CameraTarget, aspect: number): void {
    const { lookAhead, lookAheadRate, followRate, lean } = this.cfg;
    this.ahead += (target.facing * lookAhead - this.ahead) * (1 - Math.exp(-lookAheadRate * dt));
    const follow = 1 - Math.exp(-followRate * dt);
    this.x += (target.x + this.ahead - this.x) * follow;
    this.y += (target.y + lean - this.y) * follow;
    this.clamp(aspect);
  }

  private clamp(aspect: number): void {
    const { halfWidth, halfHeight } = this.halfView(aspect);
    this.x =
      halfWidth * 2 >= this.levelWidth
        ? this.levelWidth / 2
        : Math.min(Math.max(this.x, halfWidth), this.levelWidth - halfWidth);
    this.y = Math.max(this.y, halfHeight - FLOOR_MARGIN);
  }
}
