import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { shipLayout } from '../../src/content/shipLayout';
import { buildLearningStation, learningStationPose } from '../../src/world/ship/learningStation';
import { disposeObject3D } from '../../src/rendering/dispose';

describe('learning room projection', () => {
  it('uses three meshes and no additional realtime lights', () => {
    const station = buildLearningStation();
    let meshes = 0,
      lights = 0;
    station.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes++;
      if (obj instanceof THREE.Light) lights++;
    });
    expect(meshes).toBe(3);
    expect(lights).toBe(0);
    disposeObject3D(station.group);
  });
  it('places its focused camera inside the lab and above its equipment', () => {
    const terminal = shipLayout.props.find((prop) => prop.id === 'terminal-lab')!;
    const room = shipLayout.rooms.find((room) => room.id === 'lab')!;
    const pose = learningStationPose(terminal.center);
    expect(pose.position.x).toBeGreaterThan(room.minX + shipLayout.wallThickness);
    expect(pose.position.x).toBeLessThan(room.maxX - shipLayout.wallThickness);
    expect(pose.position.z).toBeGreaterThan(room.minZ + shipLayout.wallThickness);
    expect(pose.position.z).toBeLessThan(room.maxZ - shipLayout.wallThickness);
    expect(pose.position.y).toBeLessThan(shipLayout.ceilingHeight - 0.2);
    expect(pose.position.y).toBeGreaterThan(1.4);
  });
});
