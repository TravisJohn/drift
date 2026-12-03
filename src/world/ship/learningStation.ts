import * as THREE from 'three';
import { buildBoxesGeometry, type WorldBox } from './boxesGeometry';
import type { CameraPose } from '../../player/followCamera';
import type { Vec3 } from '../../physics/vec3';

/** Small projection above the west-wall lab terminal. Three draw calls, no lights. */
export function buildLearningStation(): { group: THREE.Group; glow: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  group.name = 'learning:projector';
  const glow = new THREE.MeshStandardMaterial({
    color: 0x0a2630,
    emissive: 0x73d7db,
    emissiveIntensity: 0.8,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    roughness: 0.8,
  });
  const housing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.21, 0.07, 12),
    new THREE.MeshStandardMaterial({ color: 0x64594a, roughness: 0.85 }),
  );
  housing.position.y = 0.64;
  group.add(housing);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.012, 12), glow);
  lens.position.y = 0.681;
  group.add(lens);
  const pieces: WorldBox[] = [];
  const rect = (y: number, z: number, height: number, width: number): void => {
    pieces.push({ center: { x: 0.31, y, z }, size: { x: 0.008, y: height, z: width } });
  };
  rect(0.85, 0, 0.014, 1.05);
  rect(1.57, 0, 0.014, 1.05);
  rect(1.21, -0.52, 0.72, 0.014);
  rect(1.21, 0.52, 0.72, 0.014);
  for (let i = 0; i < 5; i++) {
    const height = [0.44, 0.28, 0.19, 0.12, 0.07][i]!;
    rect(0.93 + height / 2, 0.36 - i * 0.18, height, 0.09);
  }
  const chart = new THREE.Mesh(buildBoxesGeometry(pieces, 1), glow);
  chart.name = 'learning:chart-beacon';
  group.add(chart);
  return { group, glow };
}

/** Keep the camera in the lab, looking towards the projection from the room side. */
export function learningStationPose(terminal: Vec3): CameraPose {
  return {
    position: { x: terminal.x + 3, y: terminal.y + 1.55, z: terminal.z + 2.2 },
    lookAt: { x: terminal.x + 0.31, y: terminal.y + 1.1, z: terminal.z },
  };
}
