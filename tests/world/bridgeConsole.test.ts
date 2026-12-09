import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { shipLayout } from '../../src/content/shipLayout';
import { WARM_RETRO } from '../../src/config/interiorThemes';
import { buildPropVisual } from '../../src/world/ship/propVisuals';
import { disposeObject3D } from '../../src/rendering/dispose';
import {
  bridgeInstrumentPixels,
  BRIDGE_SCREEN_WIDTH,
  BRIDGE_SCREEN_HEIGHT,
} from '../../src/rendering/bridgeInstrumentArt';

describe('polished bridge instruments', () => {
  it('keeps every physical detail within the existing three console collision boxes', () => {
    for (const prop of shipLayout.props.filter(
      (p) => p.roomId === 'bridge' && p.kind === 'console',
    )) {
      const visual = buildPropVisual(prop.kind, prop.size, 0, prop.instrument, WARM_RETRO);
      const bounds = new THREE.Box3().setFromObject(visual.group);
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(bounds.min[axis]).toBeGreaterThanOrEqual(-prop.size[axis] / 2 - 0.001);
        expect(bounds.max[axis]).toBeLessThanOrEqual(prop.size[axis] / 2 + 0.001);
      }
      disposeObject3D(visual.group);
      visual.textures?.forEach((texture) => texture.dispose());
    }
  });
  it('animates using uniforms only, responds to room power and freezes for reduced motion', () => {
    const prop = shipLayout.props.find((p) => p.id === 'helm')!;
    const visual = buildPropVisual(prop.kind, prop.size, 0, prop.instrument, WARM_RETRO);
    const display = visual.group.getObjectByName('console:screen') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.ShaderMaterial
    >;
    const uniforms = display.material.uniforms as {
      uTime: THREE.IUniform<number>;
      uPower: THREE.IUniform<number>;
    };
    const texture = visual.textures![0]!;
    const version = texture.version;
    visual.update!(12, 0.5, false);
    expect(uniforms.uTime.value).toBe(12);
    expect(uniforms.uPower.value).toBeCloseTo(0.775);
    visual.update!(24, 1, true);
    expect(uniforms.uTime.value).toBe(0);
    expect(texture.version).toBe(version);
    disposeObject3D(visual.group);
    texture.dispose();
  });
  it('keeps the sharper blue artwork sparse enough to avoid a luminous solid screen', () => {
    const variants = ['helm', 'power', 'comms'] as const;
    const images = variants.map(bridgeInstrumentPixels);
    expect(images[0]).toEqual(bridgeInstrumentPixels('helm'));
    expect(images[0]).not.toEqual(images[1]);
    expect(images[1]).not.toEqual(images[2]);
    for (const image of images) {
      expect(image.length).toBe(BRIDGE_SCREEN_WIDTH * BRIDGE_SCREEN_HEIGHT * 4);
      let lit = 0;
      let opaque = 0;
      for (let i = 0; i < image.length; i += 4) {
        if (image[i + 2]! > 100) lit++;
        if (image[i + 3] === 255) opaque++;
      }
      expect(lit / (image.length / 4)).toBeGreaterThan(0.02);
      expect(opaque).toBe(image.length / 4);
      expect(lit / (image.length / 4)).toBeLessThan(0.35);
    }
  });
});
