/**
 * RobotModel - the frog-legged diving robot as a small Three.js group,
 * built once and posed every frame from a RobotPose (robotPose.ts).
 *
 * An original design: a squat hull, low at the front like a frog's head,
 * two round eye-lamps on top, a thruster nozzle at the back, and two big
 * hind legs (thigh, shin, webbed foot) hanging from hips under the rear of
 * the hull. It faces +x; facing left turns the whole group around.
 *
 * The group's origin is the bottom centre of the robot's collision box,
 * so the renderer places it at the robot's feet. About fifteen small
 * meshes, no textures: cheap enough for integrated graphics.
 */
import * as THREE from 'three';
import { LEG, type LegPose, type RobotPose } from './robotPose';

/** Hips sit under the back of the hull, one each side, just outside it. */
const HIP_X = -0.16;
const HIP_Z = 0.24;
/** Hull size: long, low and a little narrower than it is long. */
const HULL = { length: 0.64, height: 0.28, depth: 0.4 } as const;

// Bright enough to read at play distance (about 40 pixels tall on screen).
const HULL_COLOR = 0x62d3a8;
const ACCENT_COLOR = 0xb8f2d4;
const TRIM_COLOR = 0x2b4a4a;
const JOINT_COLOR = 0x1d3036;
const LENS_COLOR = new THREE.Color(0xfff1c4);
const NOZZLE_IDLE = new THREE.Color(0x14262b);
const NOZZLE_HOT = new THREE.Color(0x7ff3e2);

interface LegRig {
  readonly hip: THREE.Group;
  readonly knee: THREE.Group;
  readonly ankle: THREE.Group;
}

export class RobotModel {
  readonly root = new THREE.Group();
  private readonly turn = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly legs: readonly [LegRig, LegRig];
  private readonly lensMaterial = new THREE.MeshBasicMaterial({ color: LENS_COLOR.clone() });
  private readonly nozzleMaterial = new THREE.MeshBasicMaterial({ color: NOZZLE_IDLE.clone() });

  constructor() {
    // A faint glow of their own keeps the hull and legs readable deep down,
    // where the robot's own lamp points away from it.
    const hull = new THREE.MeshLambertMaterial({ color: HULL_COLOR, emissive: 0x0d3a2c });
    const accent = new THREE.MeshLambertMaterial({ color: ACCENT_COLOR, emissive: 0x1a3d30 });
    const trim = new THREE.MeshLambertMaterial({ color: TRIM_COLOR });
    const joint = new THREE.MeshLambertMaterial({ color: JOINT_COLOR });

    // The hull: a main block, a lower snout at the front, a darker belly.
    this.torso.add(
      box(HULL.length, HULL.height, HULL.depth, hull, 0, HULL.height / 2, 0),
      box(0.16, 0.18, HULL.depth * 0.86, hull, HULL.length / 2 + 0.06, 0.1, 0),
      box(HULL.length * 0.9, 0.06, HULL.depth * 0.9, trim, 0, 0.02, 0),
      box(0.04, 0.05, HULL.depth * 0.7, trim, HULL.length / 2 + 0.14, 0.1, 0),
    );
    // Two big eye-lamps bulging up from the front of the hull (the frog's
    // silhouette): a housing and a glowing lens facing forward.
    for (const side of [-1, 1]) {
      const z = side * 0.12;
      this.torso.add(
        box(0.22, 0.2, 0.16, hull, 0.16, HULL.height + 0.07, z),
        box(0.03, 0.14, 0.12, this.lensMaterial, 0.285, HULL.height + 0.08, z),
      );
    }
    // The thruster nozzle at the back, lit by a stroke.
    this.torso.add(
      box(0.08, 0.16, 0.2, trim, -HULL.length / 2 - 0.03, HULL.height * 0.55, 0),
      box(0.02, 0.1, 0.14, this.nozzleMaterial, -HULL.length / 2 - 0.075, HULL.height * 0.55, 0),
    );
    this.turn.add(this.torso);

    this.legs = [
      this.buildLeg(-HIP_Z, hull, accent, joint),
      this.buildLeg(HIP_Z, hull, accent, joint),
    ];
    this.root.add(this.turn);
  }

  /** Pose the robot: `facing` 1 right, -1 left; `thrust` 0..1 after a stroke. */
  apply(pose: RobotPose, facing: number, thrust: number): void {
    this.turn.rotation.y = facing < 0 ? Math.PI : 0;
    this.torso.position.y = pose.hipHeight;
    this.torso.rotation.z = pose.pitch;
    this.torso.scale.y = pose.squash;
    this.legs.forEach((rig, i) => {
      rig.hip.position.y = pose.hipHeight;
      setLeg(rig, pose.legs[i] as LegPose);
    });
    this.lensMaterial.color.copy(LENS_COLOR).multiplyScalar(0.45 + 0.55 * pose.lamp);
    this.nozzleMaterial.color.copy(NOZZLE_IDLE).lerp(NOZZLE_HOT, thrust);
  }

  /** The joint groups of leg `i` (0 far, 1 near), for tests. */
  leg(i: 0 | 1): LegRig {
    return this.legs[i];
  }

  private buildLeg(
    z: number,
    hullMaterial: THREE.Material,
    accentMaterial: THREE.Material,
    jointMaterial: THREE.Material,
  ): LegRig {
    const hip = new THREE.Group();
    hip.position.set(HIP_X, 0, z);
    const knee = new THREE.Group();
    knee.position.y = -LEG.thigh;
    const ankle = new THREE.Group();
    ankle.position.y = -LEG.shin;
    // Segments hang down from their joint: a big frog thigh, a pale shin
    // and a wide, flat webbed foot, with a dark knuckle at the knee.
    hip.add(box(0.19, LEG.thigh, 0.14, hullMaterial, 0, -LEG.thigh / 2, 0), knee);
    knee.add(box(0.1, 0.1, 0.15, jointMaterial, 0, 0, 0));
    knee.add(box(0.1, LEG.shin, 0.1, accentMaterial, 0, -LEG.shin / 2, 0), ankle);
    ankle.add(box(0.06, LEG.foot, 0.22, accentMaterial, 0, -LEG.foot / 2, 0));
    this.turn.add(hip);
    return { hip, knee, ankle };
  }
}

function setLeg(rig: LegRig, leg: LegPose): void {
  rig.hip.rotation.z = leg.hip;
  rig.knee.rotation.z = leg.knee;
  rig.ankle.rotation.z = leg.ankle;
}

function box(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}
