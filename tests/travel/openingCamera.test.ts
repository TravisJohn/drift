import { Starfield } from '../../src/world/space/starfield';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { openingPose } from '../../src/travel/openingCamera';
import { SpaceScene } from '../../src/world/space/spaceScene';
import { CelestialBodies } from '../../src/world/space/celestialBodies';
import { createSpaceUniforms } from '../../src/world/space/bodyMaterials';
import { computeTravelView } from '../../src/travel/travelDirector';
import { locations } from '../../src/content/destinations';

const docked = computeTravelView({
  phase: 'docked',
  phaseProgress: 0,
  locationId: 'cinder',
  destinationId: null,
});
describe('cinematic opening', () => {
  it('keeps reduced-motion framing still, and ordinary camera movement gentle', () => {
    expect(openingPose(0, 16 / 9, true)).toEqual(openingPose(120, 16 / 9, true));
    const a = openingPose(0, 16 / 9, false),
      b = openingPose(1 / 60, 16 / 9, false);
    const travel = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
    expect(travel).toBeGreaterThan(0);
    expect(travel).toBeLessThan(0.01);
  });
  it('leaves menu space at the left on desktop and below the ship in portrait', () => {
    for (const aspect of [16 / 9, 800 / 900, 390 / 844]) {
      const pose = openingPose(0, aspect, true);
      const camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 2000);
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      camera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
      camera.updateMatrixWorld();
      const hull = new THREE.Vector3().project(camera);
      expect(Math.abs(hull.x)).toBeLessThan(1);
      expect(Math.abs(hull.y)).toBeLessThan(1);
      if (aspect >= 1.2) expect(hull.x).toBeGreaterThan(0.15);
      else expect(hull.y).toBeGreaterThan(0.2);
    }
  });
  it('uses idle space for the title, then restores real travel and ordinary lighting on entry', () => {
    const key = new THREE.DirectionalLight(0xdfe8f5, 3);
    const bodies = {
      group: new THREE.Group(),
      showOpening: vi.fn(),
      update: vi.fn(),
      apply: vi.fn(),
    };
    const starfield = new Starfield();
    const sky = { group: new THREE.Group(), setStarVisibility: vi.fn() };
    const warp = { update: vi.fn() };
    const openingBackdrop = { mesh: new THREE.Mesh(), update: vi.fn() };
    const exterior = { group: new THREE.Group(), update: vi.fn(), setEngineIntensity: vi.fn() };
    const space = Object.assign(
      Object.create(SpaceScene.prototype) as Pick<
        SpaceScene,
        'showOpening' | 'update' | 'restoreJourney'
      >,
      {
        key,
        bodies,
        starfield,
        warp,
        exterior,
        elapsed: 0,
        opening: false,
        openingBackdrop,
        sky,
      },
    );
    space.showOpening();
    space.update(1, { ...docked, driftSpeed: 1, engineIntensity: 1 });
    expect(exterior.group.visible).toBe(true);
    expect(openingBackdrop.mesh.visible).toBe(true);
    expect(starfield.points.visible).toBe(false);
    expect(bodies.group.visible).toBe(false);
    expect(bodies.apply).not.toHaveBeenCalled();
    expect(warp.update).toHaveBeenLastCalledWith(1, 0);
    space.restoreJourney(docked);
    expect(exterior.group.visible).toBe(false);
    expect(openingBackdrop.mesh.visible).toBe(false);
    expect(starfield.points.visible).toBe(false);
    expect(bodies.group.visible).toBe(true);
    expect(bodies.apply).toHaveBeenLastCalledWith(docked);
    expect(key.color.getHex()).toBe(0xdfe8f5);
    expect(key.intensity).toBe(3);
    space.update(1, { ...docked, driftSpeed: 0.5 });
    expect(starfield.points.visible).toBe(true);
    expect(warp.update).toHaveBeenLastCalledWith(1, 0.5);
    space.update(1, { ...docked, driftSpeed: 1 });
    expect(starfield.points.visible).toBe(false);
    expect(sky.setStarVisibility).toHaveBeenLastCalledWith(0);
    expect(warp.update).toHaveBeenLastCalledWith(1, 1);
    space.update(1, docked);
    expect(sky.setStarVisibility).toHaveBeenLastCalledWith(1);
    expect(warp.update).toHaveBeenLastCalledWith(1, 0);
    starfield.dispose();
  });
  it('restores the saved celestial body and its placement after the decorative opening', () => {
    const bodies = new CelestialBodies(locations, createSpaceUniforms(new THREE.Vector3(1, 1, 1)));
    bodies.apply(docked);
    const original = bodies.group.children.find((child) => child.visible)!;
    const position = original.position.clone(),
      scale = original.scale.clone();
    bodies.showOpening();
    expect(original.visible).toBe(false);
    bodies.apply(docked);
    expect(original.visible).toBe(true);
    expect(original.position).toEqual(position);
    expect(original.scale).toEqual(scale);
    expect(bodies.group.children.filter((child) => child.visible)).toEqual([original]);
    bodies.dispose();
  });
});
