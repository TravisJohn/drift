/**
 * FightVisuals - how the Hadal fight is drawn (grey-box stage, A1): the
 * enemy robots, the extractor bolt, the aim arc and arrow around the
 * diving robot, and short bursts where a bolt lands.
 *
 * Everything is built once and only moved, shown or hidden per frame: no
 * geometry is made while playing (the target includes integrated graphics).
 */
import * as THREE from 'three';
import { gameConfig } from '../config/gameConfig';

export interface EnemyPose {
  readonly x: number;
  readonly y: number;
  readonly dir: number;
  readonly alive: boolean;
}

export interface BoltPose {
  readonly x: number;
  readonly y: number;
  readonly dirX: number;
  readonly dirY: number;
}

export interface Burst {
  readonly x: number;
  readonly y: number;
  /** Seconds since it started. */
  readonly age: number;
  /** hit: an enemy drained (big, teal). spark: the bolt met rock (small, amber). */
  readonly kind: 'hit' | 'spark';
}

/** The fight's part of one frame. */
export interface FightFrame {
  readonly robotX: number;
  readonly robotY: number;
  readonly enemies: readonly EnemyPose[];
  readonly bolt: BoltPose | null;
  /** Unit direction of the extractor while aiming, else null. */
  readonly aim: { readonly x: number; readonly y: number } | null;
  readonly bursts: readonly Burst[];
}

/** Seconds a burst lasts. */
export const BURST_SECONDS = 0.4;
const BURST_POOL = 6;
/** Aim arc: radius around the robot, and its half-span (radians). */
const ARC_RADIUS = 1.05;
const ARC_HALF_SPAN = 0.85;

export class FightVisuals {
  readonly group = new THREE.Group();
  private readonly enemies: THREE.Group[] = [];
  private readonly enemyEyes: THREE.Mesh[] = [];
  private readonly bolt: THREE.Mesh;
  private readonly aim = new THREE.Group();
  private readonly bursts: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];

  constructor(enemyCount: number) {
    const { radius } = gameConfig.ascent.fight.enemy;
    const hullGeometry = new THREE.BoxGeometry(radius * 1.8, radius * 1.5, 0.7);
    const hullMaterial = new THREE.MeshLambertMaterial({ color: 0x6b3a3a });
    const eyeGeometry = new THREE.BoxGeometry(0.2, 0.14, 0.72);
    const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0xff5a4a });
    for (let i = 0; i < enemyCount; i += 1) {
      const enemy = new THREE.Group();
      const eye = new THREE.Mesh(eyeGeometry, eyeMaterial);
      enemy.add(new THREE.Mesh(hullGeometry, hullMaterial), eye);
      this.enemies.push(enemy);
      this.enemyEyes.push(eye);
      this.group.add(enemy);
    }

    this.bolt = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.1, 0.1),
      new THREE.MeshBasicMaterial({ color: 0x9ffcf0 }),
    );
    this.bolt.visible = false;
    this.group.add(this.bolt);

    this.aim.add(buildArc(), buildArrow());
    this.aim.visible = false;
    this.group.add(this.aim);

    const ring = new THREE.RingGeometry(0.55, 0.7, 24);
    for (let i = 0; i < BURST_POOL; i += 1) {
      const burst = new THREE.Mesh(
        ring,
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
      );
      burst.visible = false;
      this.bursts.push(burst);
      this.group.add(burst);
    }
  }

  update(frame: FightFrame): void {
    frame.enemies.forEach((pose, i) => {
      const enemy = this.enemies[i];
      const eye = this.enemyEyes[i];
      if (!enemy || !eye) return;
      enemy.visible = pose.alive;
      enemy.position.set(pose.x, pose.y, 0);
      eye.position.x = pose.dir * 0.22;
    });

    const bolt = frame.bolt;
    this.bolt.visible = bolt !== null;
    if (bolt) {
      this.bolt.position.set(bolt.x, bolt.y, 0.1);
      this.bolt.rotation.z = Math.atan2(bolt.dirY, bolt.dirX);
    }

    this.aim.visible = frame.aim !== null;
    if (frame.aim) {
      this.aim.position.set(frame.robotX, frame.robotY, 0.2);
      this.aim.rotation.z = Math.atan2(frame.aim.y, frame.aim.x);
    }

    this.bursts.forEach((mesh, i) => {
      const burst = frame.bursts[i];
      mesh.visible = burst !== undefined;
      if (!burst) return;
      const t = Math.min(1, burst.age / BURST_SECONDS);
      const size = (burst.kind === 'hit' ? 0.6 : 0.25) + t * (burst.kind === 'hit' ? 1.4 : 0.5);
      mesh.position.set(burst.x, burst.y, 0.15);
      mesh.scale.setScalar(size);
      mesh.material.color.setHex(burst.kind === 'hit' ? 0x7ff5e6 : 0xf2b45a);
      mesh.material.opacity = 1 - t;
    });
  }
}

/** The arc around the robot, centred on angle 0 (the group turns it to the aim). */
function buildArc(): THREE.Line {
  const points: THREE.Vector3[] = [];
  const segments = 24;
  for (let i = 0; i <= segments; i += 1) {
    const a = -ARC_HALF_SPAN + (2 * ARC_HALF_SPAN * i) / segments;
    points.push(new THREE.Vector3(Math.cos(a) * ARC_RADIUS, Math.sin(a) * ARC_RADIUS, 0));
  }
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: 0xe6f1f4, transparent: true, opacity: 0.85 }),
  );
}

/** The arrow pointing out along angle 0, just beyond the arc. */
function buildArrow(): THREE.Group {
  const material = new THREE.MeshBasicMaterial({ color: 0x4fd1c5 });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), material);
  shaft.position.x = ARC_RADIUS + 0.2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 3), material);
  head.rotation.z = -Math.PI / 2;
  head.position.x = ARC_RADIUS + 0.55;
  const arrow = new THREE.Group();
  arrow.add(shaft, head);
  return arrow;
}
