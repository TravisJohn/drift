import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { shipLayout } from '../../src/content/shipLayout';
import { pointInsideBox } from '../../src/physics/colliders';
import { WARM_RETRO, initialBridgeTheme, parseBridgeTheme } from '../../src/config/interiorThemes';
import { generatePanelTextureData } from '../../src/rendering/panelTextures';
import { retroInstrumentPixels } from '../../src/rendering/retroInstruments';
import { buildShip, type ShipWorld } from '../../src/world/ship/shipBuilder';

// Room partitioning and light baking do not depend on texture resolution.
// Keep these integration checks cheap alongside the existing full-size surface tests.
vi.mock('../../src/config/gameConfig', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/config/gameConfig')>();
  return {
    gameConfig: {
      ...actual.gameConfig,
      rendering: {
        ...actual.gameConfig.rendering,
        wallTextureSize: 64,
        panelTextureSize: 32,
      },
    },
  };
});

describe('Warm Retro bridge and hallway study', () => {
  let classic: ShipWorld;
  let warm: ShipWorld;
  beforeAll(() => {
    classic = buildShip(shipLayout);
    warm = buildShip(shipLayout, 'warm-retro');
  });
  afterAll(() => {
    classic.dispose();
    warm.dispose();
  });

  const surface = (
    world: ShipWorld,
    name: string,
  ): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> => {
    const mesh = world.group.getObjectByName(name);
    if (!(mesh instanceof THREE.Mesh)) throw new Error(`Missing ${name}`);
    return mesh as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  };

  it('preserves every movement and travel collider and the spawn point', () => {
    expect(warm.colliders).toEqual(classic.colliders);
    expect(warm.sealedColliders).toEqual(classic.sealedColliders);
    expect(warm.spawn).toEqual(classic.spawn);
  });

  it('seals the port, forward and starboard bridge openings during travel', () => {
    for (const point of [
      { x: -5, y: 1.7, z: -13 },
      { x: 0, y: 1.7, z: -16 },
      { x: 5, y: 1.7, z: -13 },
    ]) {
      expect(warm.colliders.some((box) => pointInsideBox(point, box))).toBe(false);
      expect(warm.sealedColliders.some((box) => pointInsideBox(point, box))).toBe(true);
    }
  });

  it('partitions exactly the original structural faces without duplicate walls', () => {
    for (const kind of ['floor', 'ceiling', 'wall']) {
      const original = surface(classic, `surface:${kind}:classic`).geometry;
      const rest = surface(warm, `surface:${kind}:classic`).geometry;
      const themed = surface(warm, `surface:${kind}:warm-retro`).geometry;
      expect(rest.getIndex()!.count + themed.getIndex()!.count).toBe(original.getIndex()!.count);
      expect(rest.getAttribute('position').count + themed.getAttribute('position').count).toBe(
        original.getAttribute('position').count,
      );
    }
  });

  it('themes the hallway-facing bulkhead while keeping the cargo-facing side classic', () => {
    const countFace = (geometry: THREE.BufferGeometry, x: number, normalX: number): number => {
      const p = geometry.getAttribute('position'),
        n = geometry.getAttribute('normal');
      let count = 0;
      for (let i = 0; i < p.count; i++)
        if (
          Math.abs(p.getX(i) - x) < 0.001 &&
          n.getX(i) === normalX &&
          p.getZ(i) > -8 &&
          p.getZ(i) < -2
        )
          count++;
      return count;
    };
    const themed = surface(warm, 'surface:wall:warm-retro').geometry;
    const rest = surface(warm, 'surface:wall:classic').geometry;
    expect(countFace(themed, 1.35, -1)).toBeGreaterThan(0);
    expect(countFace(rest, 1.35, -1)).toBe(0);
    expect(countFace(themed, 1.65, 1)).toBe(0);
    expect(countFace(rest, 1.65, 1)).toBeGreaterThan(0);
  });

  it('renders exactly one floor and ceiling at the bridge doorway in either theme', () => {
    for (const world of [classic, warm]) {
      world.group.updateMatrixWorld(true);
      for (const kind of ['floor', 'ceiling']) {
        const meshes = world.group.children.filter((child) =>
          child.name.startsWith(`surface:${kind}:`),
        );
        const direction = new THREE.Vector3(0, kind === 'floor' ? -1 : 1, 0);
        for (const z of [-10.13, -10.07, -9.97, -9.89]) {
          const ray = new THREE.Raycaster(new THREE.Vector3(0.237, 1.5, z), direction);
          expect(ray.intersectObjects(meshes, false), `${kind} at z=${z}`).toHaveLength(1);
        }
      }
    }
  });

  it('changes painted wall pixels while preserving their relief', () => {
    const old = generatePanelTextureData('wall', 64, 7);
    const next = generatePanelTextureData('wall', 64, 7, undefined, WARM_RETRO.wallPaint);
    expect(next.normal).toEqual(old.normal);
    expect(next.color).not.toEqual(old.color);
    const panel = (35 * 64 + 12) * 4;
    expect(next.color[panel]).toBeGreaterThan(next.color[panel + 2]!);
    expect(next.color[panel]).toBeGreaterThan(old.color[panel]!);
  });

  it('rebakes coloured illumination, dims it normally and keeps other fixtures unchanged', () => {
    const warmFixture = surface(warm, 'fixture:bridge').material;
    expect(warmFixture.emissive.getHex()).toBe(WARM_RETRO.light);
    expect(surface(warm, 'fixture:corridor').material.emissive.getHex()).toBe(WARM_RETRO.light);
    expect(surface(warm, 'trim:accent:corridor').material.emissive.getHex()).toBe(
      WARM_RETRO.accent,
    );
    expect(surface(warm, 'fixture:lab').material.emissive.getHex()).toBe(WARM_RETRO.light);
    expect(surface(warm, 'fixture:cargo').material.emissive.getHex()).toBe(
      surface(classic, 'fixture:cargo').material.emissive.getHex(),
    );
    const g = surface(warm, 'surface:floor:warm-retro').geometry;
    const light = g.getAttribute('bakedLight');
    let red = 0,
      blue = 0;
    for (let i = 0; i < light.count; i++) {
      red += light.getX(i);
      blue += light.getZ(i);
    }
    expect(red).toBeGreaterThan(blue);
    warm.update(0, 1);
    const full = warmFixture.emissiveIntensity;
    warm.update(0, 0.045);
    expect(warmFixture.emissiveIntensity).toBeCloseTo(full * 0.045);
    warm.update(0, 1);
  });

  it('retains theme-owned bridge textures when optional surface art is applied', () => {
    const themed = surface(warm, 'surface:wall:warm-retro').material;
    const map = themed.map;
    const art = new THREE.Texture();
    warm.applySurfaceArt('wall', { map: art, normalMap: null, emissiveMap: null });
    expect(themed.map).toBe(map);
    expect(surface(warm, 'surface:wall:classic').material.map).toBe(art);
    art.dispose();
  });

  it('owns and releases the new instrument maps when the study is replaced', () => {
    const ship = buildShip(
      {
        ...shipLayout,
        rooms: [shipLayout.rooms[0]!],
        doors: [],
        windows: shipLayout.windows.filter((w) => w.roomId === 'bridge'),
        props: shipLayout.props.filter((p) => p.roomId === 'bridge'),
        spawn: { x: 1.4, y: 1.1, z: -12.8 },
      },
      'warm-retro',
    );
    const maps = new Set<THREE.Texture>();
    ship.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!(obj.material instanceof THREE.ShaderMaterial) || obj.name !== 'console:screen') return;
      const map: unknown = obj.material.uniforms.uArtwork?.value;
      if (!(map instanceof THREE.Texture)) return;
      const image = map?.image as { width?: number } | undefined;
      if (image?.width === 768) maps.add(map as THREE.Texture);
    });
    expect(maps.size).toBe(3);
    const spies = [...maps].map((map) => vi.spyOn(map, 'dispose'));
    ship.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledOnce();
  });
});

describe('bridge study inputs and instruments', () => {
  it('uses Warm Retro on production startup, regardless of development query parameters', () => {
    for (const value of [null, 'classic', 'warm-retro', 'wrong'])
      expect(initialBridgeTheme(value, false)).toBe('warm-retro');
  });
  it('uses the same default locally and keeps explicit Classic comparison available', () => {
    expect(initialBridgeTheme(null, true)).toBe('warm-retro');
    expect(initialBridgeTheme('classic', true)).toBe('classic');
    expect(initialBridgeTheme('warm-retro', true)).toBe('warm-retro');
  });
  it('falls back to Classic for unimplemented or invalid themes', () => {
    for (const value of [null, 'quiet-research', 'working-freighter', '', 'wrong'])
      expect(parseBridgeTheme(value)).toBe('classic');
    expect(parseBridgeTheme('warm-retro')).toBe('warm-retro');
  });
  it('provides three distinct, deterministic green instrument displays', () => {
    const helm = retroInstrumentPixels('helm');
    expect(helm).toEqual(retroInstrumentPixels('helm'));
    expect(helm).not.toEqual(retroInstrumentPixels('power'));
    expect(helm).not.toEqual(retroInstrumentPixels('comms'));
    for (let i = 0; i < helm.length; i += 4) {
      expect(helm[i + 3]).toBe(255);
      expect(helm[i + 1]).toBeGreaterThanOrEqual(helm[i]!);
    }
  });
});
