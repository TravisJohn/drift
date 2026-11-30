/**
 * Robot pose - how the frog-legged diving robot holds itself, worked out
 * from what the rules say it is doing. Pure TypeScript, no Three.js: the
 * model (robotModel.ts) only applies the angles this returns.
 *
 * The robot is seen from the side, facing +x. Each hind leg is a chain
 * hanging from a hip under the back of the body: thigh, shin, foot. A
 * leg's shape comes from one number, its extension: 0 is folded tight
 * under the body like a sitting frog (thigh forward, shin back, foot flat
 * forward), 1 is stretched out behind in a kick.
 *
 * What drives it, step by step (`RobotAnimator.update`):
 *   standing  legs folded, a slow breathing bob
 *   walking   the legs push off in turn, so it hops along
 *   landing   a squash and a deep crouch for a moment
 *   jumping   both legs straight out behind
 *   a stroke  both legs kick out together, then fold back (frog kick)
 *   sinking   legs hang half open and sway
 * Angles are radians; a joint's angle swings its segment forward (+x)
 * from hanging straight down when positive.
 */

export interface LegPose {
  /** Thigh, from straight down. */
  readonly hip: number;
  /** Shin, relative to the thigh. */
  readonly knee: number;
  /** Foot, relative to the shin. */
  readonly ankle: number;
}

export interface RobotPose {
  /** Height of the hips above the bottom of the robot's box, in tiles. */
  readonly hipHeight: number;
  /** Nose up (+) or down (-). */
  readonly pitch: number;
  /** Body height scale: under 1 squashed, over 1 stretched. */
  readonly squash: number;
  /** The far leg, then the near leg. */
  readonly legs: readonly [LegPose, LegPose];
  /** Eye-lamp brightness, 0..1. */
  readonly lamp: number;
}

/** What the animator reads from the robot each step. */
export interface AnimatedRobot {
  readonly grounded: boolean;
  readonly vx: number;
  readonly vy: number;
  /** Seconds since the last swim stroke (Infinity before any). */
  readonly sinceStroke: number;
}

/** Leg segment lengths, in tiles (shared with the model). */
export const LEG = { thigh: 0.3, shin: 0.26, foot: 0.26 } as const;

const FOLDED: LegPose = { hip: 1.0, knee: -2.1, ankle: 2.6 };
const STRETCHED: LegPose = { hip: -0.2, knee: 0, ankle: -1.05 };

/** Extension while standing still. */
const STAND = 0.12;
/** Extension while hanging in the water. */
const DANGLE = 0.6;
/** Seconds of the landing squash. */
export const LAND_SECONDS = 0.18;
/** Seconds a stroke's kick takes, out and back. */
export const KICK_SECONDS = 0.35;
/** Part of the kick spent pushing out (the rest folds back). */
const KICK_OUT = 0.3;
/** Seconds the legs stay straight after a jump. */
const LEAP_SECONDS = 0.35;
/** How fast the legs follow their target outside a kick, per second. */
const FOLLOW_RATE = 20;
/** Walk cycle, radians per tile walked: each leg pushes off every 1.6 tiles. */
const STRIDE = (2 * Math.PI) / 1.6;
/** Slower than this along the ground counts as standing. */
const WALK_SPEED = 0.3;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The leg's joint angles at an extension (0 folded .. 1 stretched). */
export function legAt(extension: number): LegPose {
  const e = clamp01(extension);
  return {
    hip: lerp(FOLDED.hip, STRETCHED.hip, e),
    knee: lerp(FOLDED.knee, STRETCHED.knee, e),
    ankle: lerp(FOLDED.ankle, STRETCHED.ankle, e),
  };
}

/** How far below the hip the leg reaches (to the ankle), in tiles. */
export function legDrop(leg: LegPose): number {
  return LEG.thigh * Math.cos(leg.hip) + LEG.shin * Math.cos(leg.hip + leg.knee);
}

/** Blend two poses (render interpolation between fixed steps). */
export function mixPose(from: RobotPose, to: RobotPose, t: number): RobotPose {
  const mixLeg = (a: LegPose, b: LegPose): LegPose => ({
    hip: lerp(a.hip, b.hip, t),
    knee: lerp(a.knee, b.knee, t),
    ankle: lerp(a.ankle, b.ankle, t),
  });
  return {
    hipHeight: lerp(from.hipHeight, to.hipHeight, t),
    pitch: lerp(from.pitch, to.pitch, t),
    squash: lerp(from.squash, to.squash, t),
    legs: [mixLeg(from.legs[0], to.legs[0]), mixLeg(from.legs[1], to.legs[1])],
    lamp: lerp(from.lamp, to.lamp, t),
  };
}

/** Hip height in the water: the folded stance, so the body keeps its place. */
const HANG_HIP = legDrop(legAt(STAND));

export class RobotAnimator {
  /** Each leg's extension, far then near. */
  private readonly extension: [number, number] = [STAND, STAND];
  private time = 0;
  private sinceLanded = Infinity;
  private sinceJump = Infinity;
  private walkPhase = 0;
  private current: RobotPose = this.compose(false, 0, 1, false);

  /** The pose after the last update. */
  get pose(): RobotPose {
    return this.current;
  }

  /** One fixed step: `events` are the step's rule events (jumped, landed, ...). */
  update(
    dt: number,
    robot: AnimatedRobot,
    events: readonly { readonly type: string }[],
    aiming: boolean,
  ): void {
    this.time += dt;
    this.sinceLanded += dt;
    this.sinceJump += dt;
    for (const event of events) {
      if (event.type === 'landed') this.sinceLanded = 0;
      if (event.type === 'jumped') this.sinceJump = 0;
    }
    const walking = robot.grounded && Math.abs(robot.vx) > WALK_SPEED;
    if (walking) this.walkPhase += Math.abs(robot.vx) * dt * STRIDE;

    const kicking = !robot.grounded && robot.sinceStroke < KICK_SECONDS;
    for (const i of [0, 1] as const) {
      const target = this.target(i, robot, walking);
      // A kick is snappy, so it is set outright; everything else eases.
      this.extension[i] = kicking
        ? target
        : lerp(this.extension[i], target, Math.min(1, FOLLOW_RATE * dt));
    }

    let squash = 1;
    if (robot.grounded && this.sinceLanded < LAND_SECONDS) {
      squash = 1 - 0.22 * (1 - this.sinceLanded / LAND_SECONDS);
    } else if (robot.grounded && !walking) {
      squash = 1 + 0.025 * Math.sin(this.time * 2.4);
    } else if (!robot.grounded && robot.vy > 2) {
      squash = 1.08;
    }
    const pitch = robot.grounded
      ? walking
        ? 0.06 * Math.sin(this.walkPhase * 2)
        : 0
      : Math.max(-0.3, Math.min(0.3, robot.vy * 0.045));
    this.current = this.compose(robot.grounded, pitch, squash, aiming);
  }

  /** Where leg `i` is heading this step. */
  private target(i: 0 | 1, robot: AnimatedRobot, walking: boolean): number {
    if (robot.grounded) {
      if (this.sinceLanded < LAND_SECONDS) return 0;
      if (walking) return STAND + 0.55 * Math.max(0, Math.sin(this.walkPhase + i * Math.PI));
      return STAND;
    }
    if (robot.sinceStroke < KICK_SECONDS) {
      const k = robot.sinceStroke / KICK_SECONDS;
      // Out fast, then fold back to a loose hang.
      return k < KICK_OUT ? k / KICK_OUT : lerp(1, 0.4, (k - KICK_OUT) / (1 - KICK_OUT));
    }
    if (this.sinceJump < LEAP_SECONDS) return 1;
    if (robot.vy > 0) return 0.5;
    return DANGLE + 0.08 * Math.sin(this.time * 3 + i * 1.3);
  }

  private compose(grounded: boolean, pitch: number, squash: number, aiming: boolean): RobotPose {
    const legs: [LegPose, LegPose] = [legAt(this.extension[0]), legAt(this.extension[1])];
    // Standing, the hips sit as high as the legs reach, so the feet meet the
    // ground; in the water the body keeps its place and the legs hang.
    const hipHeight = grounded ? Math.max(legDrop(legs[0]), legDrop(legs[1])) : HANG_HIP;
    return { hipHeight, pitch, squash, legs, lamp: aiming ? 1 : 0.6 };
  }
}
