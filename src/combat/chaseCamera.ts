/**
 * The chase view's geometry: the fight seen from a camera that trails the
 * ship, behind and a little above it, so the pilot sees their own fighter
 * against the battle.
 *
 * It reuses the cockpit camera's projection (cockpitCamera.ts); only where
 * the eye sits changes. The camera never turns (the hull never does), but
 * it lags a little behind the ship's sideways drift and its boost, so the
 * fighter slides on screen and the motion reads.
 *
 * Aiming needs care. The mouse picks a bearing from the CAMERA, but the
 * guns sit on the SHIP, some way ahead of it. A bearing from one is not
 * the same as from the other, so the guns are pointed at the spot the
 * pointer is over at a fixed range ahead of the ship (the convergence
 * range, as chase cameras usually do it).
 */
import type { CockpitCamera } from './cockpitCamera';
import { FORWARD } from './combatTypes';
import { type Vec2, add, fromAngle, scale, vec2 } from './vec2';

export interface ChaseRig {
  /** How far behind the ship the camera sits (map units). */
  readonly back: number;
  /** How high above the fight's plane it sits. */
  readonly height: number;
  /** The range ahead of the ship that the guns converge on. */
  readonly convergence: number;
  /** How far the camera trails sideways at full drift (map units). */
  readonly sway: number;
  /** How much further back it falls while boosting. */
  readonly boostPull: number;
}

export const CHASE_RIG: ChaseRig = {
  back: 82,
  height: 21,
  convergence: 520,
  sway: 16,
  boostPull: 14,
};

/** Unit vectors for the camera, which always looks along the hull. */
const AHEAD: Vec2 = fromAngle(FORWARD);
const RIGHT: Vec2 = vec2(-AHEAD.y, AHEAD.x);

/**
 * Where the camera is for a ship at `shipPos`. `drift` is −1 (hard left)
 * .. 1 (hard right) and `boost` 0..1, both already smoothed by the caller,
 * so the camera trails the motion rather than snapping to it.
 */
export function chaseCamera(
  shipPos: Vec2,
  drift: number,
  boost: number,
  rig: ChaseRig = CHASE_RIG,
): CockpitCamera {
  const back = rig.back + boost * rig.boostPull;
  // The camera lags the drift: drifting right leaves it to the left.
  const pos = add(add(shipPos, scale(AHEAD, -back)), scale(RIGHT, -drift * rig.sway));
  return { pos, heading: FORWARD, eye: rig.height };
}

/**
 * The gun bearing (radians right of the nose, from the SHIP) for a pointer
 * at `cameraBearing` (radians right of straight ahead, from the CAMERA).
 *
 * The pointer's line of sight is followed out from the camera until it is
 * `convergence` from the ship; the guns aim at that point. `offset` is
 * where the ship sits relative to the camera, in camera space (x right,
 * z ahead), which includes any sideways lag.
 */
export function chaseAim(
  cameraBearing: number,
  offset: { readonly x: number; readonly z: number },
  convergence: number,
): number {
  const dx = Math.sin(cameraBearing);
  const dz = Math.cos(cameraBearing);
  // Solve |t·d − offset| = convergence for the far root t (the camera is
  // always inside that circle, so there is exactly one positive root).
  const along = dx * offset.x + dz * offset.z;
  const inside = offset.x * offset.x + offset.z * offset.z - convergence * convergence;
  const t = along + Math.sqrt(Math.max(0, along * along - inside));
  return Math.atan2(t * dx - offset.x, t * dz - offset.z);
}

/** The point the guns converge on for a gun angle `aim` (map radians). */
export function aimPoint(shipPos: Vec2, aim: number, rig: ChaseRig = CHASE_RIG): Vec2 {
  return add(shipPos, scale(fromAngle(aim), rig.convergence));
}
