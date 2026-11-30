import { describe, expect, it } from 'vitest';
import { RobotModel } from '../../src/ascent/robotModel';
import { RobotAnimator, legAt } from '../../src/ascent/robotPose';

const standing = new RobotAnimator().pose;

describe('RobotModel', () => {
  it('sets each leg joint to the pose angles', () => {
    const model = new RobotModel();
    const pose = { ...standing, legs: [legAt(0), legAt(1)] as const };
    model.apply(pose, 1, 0);
    expect(model.leg(0).hip.rotation.z).toBeCloseTo(legAt(0).hip, 10);
    expect(model.leg(1).knee.rotation.z).toBeCloseTo(legAt(1).knee, 10);
    expect(model.leg(1).ankle.rotation.z).toBeCloseTo(legAt(1).ankle, 10);
  });

  it('turns around to face left, and back', () => {
    const model = new RobotModel();
    model.apply(standing, -1, 0);
    const turn = model.root.children[0];
    expect(turn?.rotation.y).toBeCloseTo(Math.PI, 10);
    model.apply(standing, 1, 0);
    expect(turn?.rotation.y).toBe(0);
  });

  it('puts the hips at the pose height, so standing feet meet the ground', () => {
    const model = new RobotModel();
    model.apply({ ...standing, hipHeight: 0.31 }, 1, 0);
    expect(model.leg(0).hip.position.y).toBeCloseTo(0.31, 10);
    expect(model.leg(1).hip.position.y).toBeCloseTo(0.31, 10);
  });

  it('is built from a small, fixed number of meshes (cheap on integrated graphics)', () => {
    const model = new RobotModel();
    let meshes = 0;
    model.root.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh) meshes += 1;
    });
    expect(meshes).toBeLessThanOrEqual(20);
  });
});
