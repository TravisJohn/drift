/**
 * RobotModel - the diving robot as a small Three.js group, built once and
 * posed every frame from a RobotPose (robotPose.ts).
 *
 * An original design (author's choice, 2026-11-30): an armoured mech.
 * An angular gunmetal chassis with a sloped front plate, a glowing slit
 * visor across it, two shoulder lamp pods, dark orange accents and a
 * thruster nozzle at the back. Its two hind legs fold and kick like a
 * frog's, but are machinery: an armoured thigh with a hydraulic piston,
 * a knee joint disc, a steel shin and a clawed foot. It faces +x; facing
 * left turns the whole group around.
 *
 * The group's origin is the bottom centre of the robot's collision box,
 * so the renderer places it at the robot's feet. About twenty-five small
 * meshes, no textures: cheap enough for integrated graphics. The armour
 * glows faintly so the robot stays readable where its own lamp points
 * away from it.
 */
import * as THREE from 'three';
import { LEG, type LegPose, type RobotPose } from './robotPose';

/** Hips sit under the back of the chassis, one each side, just outside it. */
const HIP_X = -0.16;
const HIP_Z = 0.24;
/** Chassis size: long, low and a little narrower than it is long. */
const HULL = { length: 0.58, height: 0.28, depth: 0.42 } as const;
/** Slope of the front armour plate, leaning back toward the top. */
const FRONT_SLOPE = 0.42;

const GUNMETAL = 0x7d8b97;
const GUNMETAL_LIGHT = 0xa3b0bb;
const GUNMETAL_DARK = 0x4a555f;
const ORANGE = 0xe0782a;
const STEEL = 0xb4bec6;
const JOINT = 0x1b2228;
const VISOR = new THREE.Color(0x8ff4ff);
const LAMP = new THREE.Color(0xfff1c4);
const NOZZLE_IDLE = new THREE.Color(0x14262b);
const NOZZLE_HOT = new THREE.Color(0x7ff3e2);

interface LegRig {
  readonly hip: THREE.Group;
  readonly knee: THREE.Group;
  readonly ankle: THREE.Group;
}

interface Materials {
  readonly armour: THREE.Material;
  readonly armourLight: THREE.Material;
  readonly armourDark: THREE.Material;
  readonly orange: THREE.Material;
  readonly steel: THREE.Material;
  readonly joint: THREE.Material;
}

export class RobotModel {
  readonly root = new THREE.Group();
  private readonly turn = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly legs: readonly [LegRig, LegRig];
  private readonly visorMaterial = new THREE.MeshBasicMaterial({ color: VISOR.clone() });
  private readonly lampMaterial = new THREE.MeshBasicMaterial({ color: LAMP.clone() });
  private readonly nozzleMaterial = new THREE.MeshBasicMaterial({ color: NOZZLE_IDLE.clone() });

  constructor() {
    // A faint glow of their own keeps the plates readable deep down.
    const lit = (color: number, glow: number): THREE.Material =>
      new THREE.MeshLambertMaterial({ color, emissive: glow });
    const m: Materials = {
      armour: lit(GUNMETAL, 0x2a353f),
      armourLight: lit(GUNMETAL_LIGHT, 0x34414c),
      armourDark: lit(GUNMETAL_DARK, 0x182027),
      orange: lit(ORANGE, 0x5a2408),
      steel: lit(STEEL, 0x2c353c),
      joint: lit(JOINT, 0x0a0f13),
    };
    this.buildChassis(m);
    this.turn.add(this.torso);
    this.legs = [this.buildLeg(-HIP_Z, m), this.buildLeg(HIP_Z, m)];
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
    const brightness = 0.45 + 0.55 * pose.lamp;
    this.visorMaterial.color.copy(VISOR).multiplyScalar(brightness);
    this.lampMaterial.color.copy(LAMP).multiplyScalar(brightness);
    this.nozzleMaterial.color.copy(NOZZLE_IDLE).lerp(NOZZLE_HOT, thrust);
  }

  /** The joint groups of leg `i` (0 far, 1 near), for tests. */
  leg(i: 0 | 1): LegRig {
    return this.legs[i];
  }

  /** The visor's glow colour right now, for tests. */
  get visorColor(): THREE.Color {
    return this.visorMaterial.color;
  }

  private buildChassis(m: Materials): void {
    const { length, height, depth } = HULL;
    const front = length / 2;
    // The body, a darker belly plate and an armour plate on top.
    this.torso.add(
      box(length, height, depth, m.armour, -0.02, height / 2, 0),
      box(length * 0.86, 0.05, depth * 0.92, m.armourDark, -0.02, 0.025, 0),
      box(length * 0.7, 0.05, depth + 0.04, m.armourDark, -0.06, height + 0.025, 0),
    );
    // The sloped front plate, with the slit visor glowing across it. The
    // camera sees the robot side-on, so the visor wraps round the plate's
    // sides as a glowing slot rather than lying flat on its front.
    const plate = box(
      0.12,
      height + 0.04,
      depth + 0.02,
      m.armourLight,
      front - 0.03,
      height / 2,
      0,
    );
    plate.rotation.z = FRONT_SLOPE;
    plate.add(box(0.1, 0.07, depth + 0.05, this.visorMaterial, 0.015, 0.05, 0));
    this.torso.add(plate);
    // An orange stripe along the flank, and orange hip guards over the legs.
    this.torso.add(
      box(length * 0.8, 0.04, depth + 0.01, m.orange, -0.04, height * 0.55, 0),
      box(0.2, 0.1, 0.08, m.orange, HIP_X, 0.05, HIP_Z + 0.02),
      box(0.2, 0.1, 0.08, m.orange, HIP_X, 0.05, -HIP_Z - 0.02),
    );
    // Shoulder lamp pods on the top front corners, lenses facing forward.
    for (const side of [-1, 1]) {
      const z = side * (depth / 2 + 0.02);
      this.torso.add(
        box(0.15, 0.11, 0.09, m.armourDark, 0.1, height + 0.07, z),
        // The lens wraps round the pod's sides too, to show side-on.
        box(0.04, 0.07, 0.11, this.lampMaterial, 0.16, height + 0.07, z),
      );
    }
    // The thruster nozzle at the back, lit by a stroke.
    this.torso.add(
      box(0.07, 0.15, 0.2, m.armourDark, -length / 2 - 0.05, height * 0.5, 0),
      box(0.02, 0.09, 0.13, this.nozzleMaterial, -length / 2 - 0.09, height * 0.5, 0),
    );
  }

  private buildLeg(z: number, m: Materials): LegRig {
    const hip = new THREE.Group();
    hip.position.set(HIP_X, 0, z);
    const knee = new THREE.Group();
    knee.position.y = -LEG.thigh;
    const ankle = new THREE.Group();
    ankle.position.y = -LEG.shin;
    // Segments hang down from their joint. The armoured thigh carries a
    // hydraulic piston along its front edge.
    hip.add(
      box(0.17, LEG.thigh, 0.13, m.armour, 0, -LEG.thigh / 2, 0),
      box(0.035, LEG.thigh * 0.8, 0.035, m.steel, 0.1, -LEG.thigh / 2, 0),
      knee,
    );
    // The knee: a joint disc, then a steel shin.
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), m.joint);
    disc.rotation.x = Math.PI / 2;
    knee.add(disc, box(0.08, LEG.shin, 0.08, m.steel, 0, -LEG.shin / 2, 0), ankle);
    // The foot: a flat plate ending in two claws, splayed apart.
    ankle.add(box(0.05, LEG.foot, 0.13, m.armourDark, 0, -LEG.foot / 2, 0));
    for (const side of [-1, 1]) {
      const claw = box(0.04, 0.08, 0.03, m.orange, 0, -LEG.foot - 0.03, side * 0.05);
      claw.rotation.x = side * 0.35;
      ankle.add(claw);
    }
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
