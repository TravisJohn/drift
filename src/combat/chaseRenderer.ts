/**
 * ChaseRenderer - the fight seen from just behind and above the pilot's
 * own fighter (a third-person chase view).
 *
 * Everything outside the ship (sky, rocks, raiders, shots, sparks, lock
 * brackets, INCOMING marks, arrows to hostiles out of sight) is drawn
 * exactly as in the cockpit: this class extends CockpitRenderer and only
 * moves the eye (chaseCamera.ts). In place of the cabin it draws:
 *
 * - the pilot's fighter in teal, rolling into the sideways drift, its
 *   exhaust flaring with the throttle and the boost;
 * - a radar in the lower left (the same holographic map as the console's);
 * - speed and range boxes either side of the boresight.
 *
 * The view is narrower than the cockpit's (90 degrees against 120), so
 * raiders ahead read larger; those to the sides and behind are on the radar.
 * The horizon stays level: the fighter rolls, the world does not, so the
 * aim ring always sits exactly where the guns converge.
 */
import { type AimRingSpot, CockpitRenderer } from './cockpitRenderer';
import { CHASE_RIG, aimPoint, chaseAim, chaseCamera } from './chaseCamera';
import { bearing, bearingToScreenX, project, screenBearing, toCamera } from './cockpitCamera';
import { approach, clamp } from './combatMath';
import { type CombatSnapshot, FORWARD } from './combatTypes';
import { drawFighterModel, RAIDER_HALF_SPAN } from './raiderModel';
import { type Vec2, distance, length, vec2 } from './vec2';

/** Half the chase view's width as an angle: a 90 degree view. */
export const CHASE_HALF_ANGLE = Math.PI / 4;
/** How far the fighter rolls at full drift (radians); positive raises the right wing. */
const MAX_ROLL = 0.38;
/** How quickly the camera catches up with the drift and the boost (per second). */
const CAMERA_LAG = 2.4;
/** How quickly the fighter rolls into and out of a drift (per second). */
const ROLL_RATE = 5;
const HUD = '#a6d2d0';
const HUD_DIM = '#a6d2d088';

export class ChaseRenderer extends CockpitRenderer {
  protected override readonly halfAngle = CHASE_HALF_ANGLE;
  // A little higher than the cockpit's, to leave room below for the fighter.
  protected override readonly horizon = 0.4;
  private shipPos: Vec2 = vec2();
  private trailDrift = 0;
  private trailBoost = 0;
  private roll = 0;

  /**
   * The gun angle for the pointer: the pointer's line of sight from the
   * camera, followed out to the guns' convergence range.
   */
  override aimAt(pointer: Vec2): number {
    const offset = toCamera(this.cam, this.shipPos);
    return FORWARD + chaseAim(screenBearing(pointer.x, this.frame), offset, CHASE_RIG.convergence);
  }

  protected override placeCamera(view: CombatSnapshot, drift: number, dt: number): void {
    const p = view.player;
    this.shipPos = p.pos;
    const lag = approach(CAMERA_LAG, dt);
    this.trailDrift += (drift - this.trailDrift) * lag;
    this.trailBoost += ((p.boosting ? 1 : 0) - this.trailBoost) * lag;
    // Drifting right dips the right wing.
    this.roll += (-drift * MAX_ROLL - this.roll) * approach(ROLL_RATE, dt);
    this.cam = chaseCamera(p.pos, this.trailDrift, this.trailBoost);
  }

  protected override worldTilt(): number {
    return 0;
  }

  protected override ownShipDepth(): number {
    return toCamera(this.cam, this.shipPos).z;
  }

  protected override drawOwnShip(view: CombatSnapshot): void {
    const p = view.player;
    const ship = this.s.ship;
    const thrust = p.boosting ? 1.45 : 0.7 + (0.3 * p.throttle) / (ship.forwardSpeeds.length - 1);
    drawFighterModel(
      this.ctx,
      toCamera(this.cam, p.pos),
      this.frame,
      ship.radius / RAIDER_HALF_SPAN,
      0,
      this.roll,
      'player',
      thrust,
    );
  }

  /** The aim ring sits where the guns converge, or waits at the edge when that is out of view. */
  protected override aimRingAt(view: CombatSnapshot): AimRingSpot {
    const target = aimPoint(view.player.pos, view.player.aim);
    const at = project(toCamera(this.cam, target), this.frame);
    const margin = this.width * 0.03;
    if (at && at.x > margin && at.x < this.width - margin) {
      return { x: at.x, y: at.y, inView: true };
    }
    const edge = this.halfAngle * 0.97;
    return {
      x: bearingToScreenX(clamp(bearing(this.cam, target), -edge, edge), this.frame),
      y: this.frame.cy,
      inView: false,
    };
  }

  protected override drawForeground(view: CombatSnapshot): void {
    this.drawMap(view, radarFrame(this.width, this.height));
    this.drawFlankBoxes(view);
  }

  /** SPEED left of the boresight and RANGE (to the target, else the nearest raider) right of it. */
  private drawFlankBoxes(view: CombatSnapshot): void {
    const { cx, cy } = this.frame;
    const gap = Math.min(this.width * 0.25, 320);
    const speed = Math.round(length(view.player.vel));
    const range = targetRange(view);
    this.flankBox(cx - gap, cy, 'SPEED', String(speed), -1);
    this.flankBox(cx + gap, cy, 'RANGE', range === null ? '----' : String(range), 1);
  }

  /** A boxed number with a point toward the centre and its label above. */
  private flankBox(x: number, y: number, label: string, value: string, side: -1 | 1): void {
    const c = this.ctx;
    const w = 62;
    const h = 22;
    // `inner` is the edge facing the boresight, where the point is.
    const inner = x;
    const outer = x + side * w;
    c.save();
    c.font = '600 10px ui-monospace, Consolas, monospace';
    c.textAlign = 'center';
    c.fillStyle = HUD_DIM;
    c.fillText(label, (inner + outer) / 2, y - h / 2 - 6);
    this.path(
      [
        [inner - side * 8, y],
        [inner, y - h / 2],
        [outer, y - h / 2],
        [outer, y + h / 2],
        [inner, y + h / 2],
      ],
      'rgba(10, 30, 40, 0.35)',
      HUD,
      1.2,
    );
    c.font = '600 14px ui-monospace, Consolas, monospace';
    c.fillStyle = '#d6f6f2';
    c.fillText(value, (inner + outer) / 2, y + 5);
    c.restore();
  }
}

/** Where the radar sits: the lower left corner, about a third of the screen's height across. */
export function radarFrame(
  width: number,
  height: number,
): { cx: number; cy: number; radius: number } {
  const radius = Math.max(50, Math.min(height * 0.16, width * 0.14, 130));
  return { cx: 24 + radius, cy: height - 24 - radius, radius };
}

/** Range to the locked target, else to the nearest live raider, else null. */
export function targetRange(view: CombatSnapshot): number | null {
  const live = view.raiders.filter((r) => !r.dead);
  const locked = live.find((r) => r.id === view.lock.targetId);
  const pick = locked ? [locked] : live;
  if (pick.length === 0) return null;
  return Math.round(Math.min(...pick.map((r) => distance(r.pos, view.player.pos))));
}
