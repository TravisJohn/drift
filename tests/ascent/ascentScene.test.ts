import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { parseAscentLevel } from '../../src/ascent/ascentLevel';
import { AscentScene, type SceneFrame } from '../../src/ascent/ascentScene';
import { exposedTops } from '../../src/ascent/seaLook';

const level = parseAscentLevel([
  'EEEEEEEEEE', // 9
  '..........', // 8
  '..........', // 7
  '...====...', // 6
  '..........', // 5
  '..C.......', // 4
  '.####.....', // 3
  '..........', // 2
  '.S......##', // 1
  '##########', // 0
]);

const at = (y: number, extra: Partial<SceneFrame> = {}): SceneFrame => ({
  robotX: 4.5,
  robotY: y,
  facing: 1,
  cameraX: 5,
  cameraY: y,
  checkpoint: 0,
  time: 0,
  ...extra,
});

function lights(world: AscentScene): { spot: THREE.SpotLight; hemisphere: THREE.HemisphereLight } {
  const spot = world.scene.children.find((o) => o instanceof THREE.SpotLight) as THREE.SpotLight;
  const hemisphere = world.scene.children.find(
    (o) => o instanceof THREE.HemisphereLight,
  ) as THREE.HemisphereLight;
  return { spot, hemisphere };
}

const instanced = (world: AscentScene): THREE.InstancedMesh[] =>
  world.scene.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh);

describe('AscentScene', () => {
  it('draws one instance per rock and platform tile, and a top layer on each exposed one', () => {
    const world = new AscentScene(level);
    const counts = instanced(world).map((m) => m.count);
    expect(counts).toContain(10 + 2 + 4); // rock: floor, the right step, the ledge of rock
    const rockTops = world.scene.getObjectByName('rockTops') as THREE.InstancedMesh;
    const platformTops = world.scene.getObjectByName('platformTops') as THREE.InstancedMesh;
    expect(rockTops.count + platformTops.count).toBe(exposedTops(level).length);
    expect(platformTops.count).toBe(4);
  });

  it('makes platform tops glow without light, so the next landing shows in the dark', () => {
    const platformTops = new AscentScene(level).scene.getObjectByName('platformTops') as THREE.Mesh;
    expect(platformTops.material).toBeInstanceOf(THREE.MeshBasicMaterial);
  });

  it('is darker at the sea floor than near the surface, in light and in water colour', () => {
    const world = new AscentScene(level);
    world.update(at(0));
    const deepWater = world.water.r + world.water.g + world.water.b;
    const deepLight = lights(world).hemisphere.intensity;
    world.update(at(level.height));
    expect(world.water.r + world.water.g + world.water.b).toBeGreaterThan(deepWater);
    expect(lights(world).hemisphere.intensity).toBeGreaterThan(deepLight);
  });

  it('carries the headlamp with the robot and points it the way the robot faces', () => {
    const world = new AscentScene(level);
    world.update(at(2.4, { robotX: 4.5, facing: 1 }));
    const { spot } = lights(world);
    expect(spot.position.x).toBeCloseTo(4.75, 5);
    expect(spot.target.position.x).toBeGreaterThan(spot.position.x);
    expect(spot.target.position.y).toBeLessThan(spot.position.y); // aimed a little down
    world.update(at(2.4, { robotX: 7.5, facing: -1 }));
    expect(spot.target.position.x).toBeLessThan(spot.position.x);
  });

  it('drifts the snow as the climb runs, and holds it still while paused', () => {
    const world = new AscentScene(level);
    const points = world.scene.children.find((o) => o instanceof THREE.Points) as THREE.Points;
    const read = (): number[] =>
      Array.from((points.geometry.getAttribute('position') as THREE.BufferAttribute).array).slice(
        0,
        30,
      );
    world.update(at(3, { time: 1 }));
    const first = read();
    world.update(at(3, { time: 1 })); // paused: the climb clock did not move
    expect(read()).toEqual(first);
    world.update(at(3, { time: 1.5 }));
    expect(read()).not.toEqual(first);
  });

  it('can switch each part of the look off, for measuring its cost', () => {
    const world = new AscentScene(level);
    world.setPartVisible('backdrop', false);
    expect(world.scene.getObjectByName('backdrop')?.visible).toBe(false);
    world.setPartVisible('headlamp', false);
    expect(lights(world).spot.visible).toBe(false);
  });
});
