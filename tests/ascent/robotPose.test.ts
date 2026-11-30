import { describe, expect, it } from 'vitest';
import {
  type AnimatedRobot,
  KICK_SECONDS,
  LAND_SECONDS,
  RobotAnimator,
  type RobotPose,
  legAt,
  legDrop,
  mixPose,
} from '../../src/ascent/robotPose';

const DT = 1 / 60;

const standing: AnimatedRobot = { grounded: true, vx: 0, vy: 0, sinceStroke: Infinity };
const sinking: AnimatedRobot = { grounded: false, vx: 0, vy: -1.5, sinceStroke: Infinity };

/** How far out a leg is, by its thigh: folded legs point forward (+). */
const out = (pose: RobotPose, i: 0 | 1): number => -pose.legs[i].hip;

function run(
  animator: RobotAnimator,
  steps: number,
  robot: AnimatedRobot | ((step: number) => AnimatedRobot),
  aiming = false,
): RobotPose[] {
  const poses: RobotPose[] = [];
  for (let step = 0; step < steps; step += 1) {
    const state = typeof robot === 'function' ? robot(step) : robot;
    animator.update(DT, state, [], aiming);
    poses.push(animator.pose);
  }
  return poses;
}

describe('legAt and legDrop', () => {
  it('folds the leg tight at 0 and stretches it out behind at 1', () => {
    expect(legAt(0).hip).toBeGreaterThan(0.5); // thigh forward, frog-sitting
    expect(legAt(1).hip).toBeLessThan(0); // thigh swung back
    expect(legDrop(legAt(1))).toBeGreaterThan(legDrop(legAt(0)));
  });

  it('reaches lower the further the leg stretches, so a push-off lifts the body', () => {
    let last = -Infinity;
    for (let e = 0; e <= 1.0001; e += 0.1) {
      const drop = legDrop(legAt(e));
      expect(drop).toBeGreaterThan(last);
      last = drop;
    }
  });

  it('clamps extensions outside 0..1', () => {
    expect(legAt(-1)).toEqual(legAt(0));
    expect(legAt(2)).toEqual(legAt(1));
  });
});

describe('RobotAnimator', () => {
  it('stands with its legs folded and its feet on the ground', () => {
    const animator = new RobotAnimator();
    const pose = run(animator, 60, standing).at(-1) as RobotPose;
    expect(pose.legs[0].hip).toBeGreaterThan(0.8);
    // The hips sit exactly as high as the legs reach: no floating, no sinking in.
    expect(pose.hipHeight).toBeCloseTo(Math.max(legDrop(pose.legs[0]), legDrop(pose.legs[1])), 10);
  });

  it('kicks both legs out together on a swim stroke, then folds them back', () => {
    const animator = new RobotAnimator();
    run(animator, 30, sinking);
    const kickSteps = Math.round(KICK_SECONDS / DT);
    const poses = run(animator, kickSteps + 30, (step) => ({ ...sinking, sinceStroke: step * DT }));
    const peak = Math.max(...poses.map((p) => out(p, 0)));
    expect(peak).toBeCloseTo(-legAt(1).hip, 1); // fully out at the top of the kick
    const peakStep = poses.findIndex((p) => out(p, 0) === peak);
    expect(peakStep * DT).toBeLessThan(KICK_SECONDS * 0.4); // the push is quick
    expect(out(poses[peakStep] as RobotPose, 1)).toBeCloseTo(peak, 5); // both legs at once
    expect(out(poses.at(-1) as RobotPose, 0)).toBeLessThan(peak - 0.5); // folded back after
  });

  it('pushes off with the legs in turn while walking, so it hops along', () => {
    const animator = new RobotAnimator();
    const poses = run(animator, 90, { ...standing, vx: 5 });
    const farLeads = poses.some((p) => out(p, 0) > out(p, 1) + 0.3);
    const nearLeads = poses.some((p) => out(p, 1) > out(p, 0) + 0.3);
    expect(farLeads && nearLeads).toBe(true);
    const heights = poses.slice(30).map((p) => p.hipHeight);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.05); // the hop
  });

  it('squashes on landing and recovers within the landing time', () => {
    const animator = new RobotAnimator();
    run(animator, 30, sinking);
    animator.update(DT, standing, [{ type: 'landed' }], false);
    expect(animator.pose.squash).toBeLessThan(0.85);
    run(animator, Math.ceil(LAND_SECONDS / DT) + 1, standing);
    expect(animator.pose.squash).toBeGreaterThan(0.95);
  });

  it('stretches its legs straight out behind on a jump', () => {
    const animator = new RobotAnimator();
    run(animator, 30, standing);
    animator.update(
      DT,
      { grounded: false, vx: 0, vy: 7.5, sinceStroke: Infinity },
      [{ type: 'jumped' }],
      false,
    );
    const poses = run(animator, 15, { grounded: false, vx: 0, vy: 6, sinceStroke: Infinity });
    expect(out(poses.at(-1) as RobotPose, 0)).toBeGreaterThan(0); // thigh swung back
  });

  it('lets the legs hang and sway while sinking', () => {
    const animator = new RobotAnimator();
    const poses = run(animator, 120, sinking).slice(60);
    const hips = poses.map((p) => p.legs[0].hip);
    expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(0.05);
    // Halfway: neither folded tight nor kicked out.
    for (const hip of hips) {
      expect(hip).toBeLessThan(legAt(0.3).hip);
      expect(hip).toBeGreaterThan(legAt(0.9).hip);
    }
    expect(poses.at(-1)?.pitch).toBeLessThan(0); // nose down while sinking
  });

  it('brightens its eye-lamps while aiming', () => {
    const animator = new RobotAnimator();
    animator.update(DT, sinking, [], false);
    const idle = animator.pose.lamp;
    animator.update(DT, sinking, [], true);
    expect(animator.pose.lamp).toBeGreaterThan(idle);
  });

  it('keeps every number finite and every leg in its range under jumbled input', () => {
    const animator = new RobotAnimator();
    let seed = 7;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const limits = [legAt(0).hip, legAt(1).hip];
    for (let step = 0; step < 2000; step += 1) {
      const events = random() < 0.05 ? [{ type: random() < 0.5 ? 'landed' : 'jumped' }] : [];
      animator.update(
        DT,
        {
          grounded: random() < 0.5,
          vx: random() * 10 - 5,
          vy: random() * 16 - 8,
          sinceStroke: random() < 0.1 ? random() * 0.5 : Infinity,
        },
        events,
        random() < 0.2,
      );
      const { pose } = animator;
      const numbers = [pose.hipHeight, pose.pitch, pose.squash, pose.lamp];
      for (const leg of pose.legs) numbers.push(leg.hip, leg.knee, leg.ankle);
      expect(numbers.every(Number.isFinite)).toBe(true);
      for (const leg of pose.legs) {
        expect(leg.hip).toBeLessThanOrEqual(Math.max(...limits) + 1e-9);
        expect(leg.hip).toBeGreaterThanOrEqual(Math.min(...limits) - 1e-9);
      }
    }
  });
});

describe('mixPose', () => {
  it('blends halfway between two poses', () => {
    const a = new RobotAnimator();
    const from = a.pose;
    run(a, 30, sinking);
    const to = a.pose;
    const mid = mixPose(from, to, 0.5);
    expect(mid.hipHeight).toBeCloseTo((from.hipHeight + to.hipHeight) / 2, 10);
    expect(mid.legs[1].knee).toBeCloseTo((from.legs[1].knee + to.legs[1].knee) / 2, 10);
    expect(mixPose(from, to, 0)).toEqual(from);
  });
});
