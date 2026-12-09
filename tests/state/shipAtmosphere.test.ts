import { describe, expect, it } from 'vitest';
import { ShipAtmosphere, ATMOSPHERE_KEY } from '../../src/state/shipAtmosphere';
import {
  atmosphereUniforms,
  updateAtmosphereUniforms,
} from '../../src/world/ship/atmosphereLighting';
import { shipLayout } from '../../src/content/shipLayout';

describe('ship atmosphere preferences', () => {
  it('persists preferences but requires fresh background consent each visit', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    };
    const atmosphere = new ShipAtmosphere(store);
    atmosphere.change((s) => {
      s.lights.bridge.brightness = 0.4;
      s.background = true;
      s.music = 0.2;
    });
    const next = new ShipAtmosphere(store);
    expect(next.settings.lights.bridge.brightness).toBe(0.4);
    expect(next.settings.music).toBe(0.2);
    expect(next.settings.background).toBe(false);
    next.change((s) => {
      s.remember = false;
    });
    expect(data.has(ATMOSPHERE_KEY)).toBe(false);
  });
  it('applies quiet presets without changing the music level or opting into background audio', () => {
    const atmosphere = new ShipAtmosphere(null);
    atmosphere.preset('Quiet Study');
    expect(atmosphere.settings.steady).toBe(true);
    expect(atmosphere.settings.announcements).toBe(0);
    expect(atmosphere.settings.music).toBe(0.5);
    expect(atmosphere.settings.background).toBe(false);
    atmosphere.reset();
    expect(atmosphere.settings.lights.whole.brightness).toBe(1);
  });
  it('recovers from unavailable storage and clamps saved preferences', () => {
    const atmosphere = new ShipAtmosphere({
      getItem: () =>
        JSON.stringify({ music: 5, lights: { bridge: { brightness: -1, warmth: 0.2 } } }),
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    });
    expect(atmosphere.settings.music).toBe(1);
    expect(atmosphere.settings.lights.bridge.brightness).toBe(0);
    expect(() => atmosphere.preset('Night Watch')).not.toThrow();
    expect(atmosphere.storageAvailable).toBe(false);
  });
  it('updates independent room light uniforms while retaining a navigation light floor', () => {
    const atmosphere = new ShipAtmosphere(null);
    const uniforms = atmosphereUniforms(shipLayout.rooms);
    atmosphere.change((s) => {
      s.lights.bridge.brightness = 0.25;
      s.lights.bridge.warmth = 1;
    });
    updateAtmosphereUniforms(uniforms, atmosphere.settings);
    expect(uniforms.tint.value[1]!.x).toBe(0.25);
    expect(uniforms.tint.value[1]!.z).toBeLessThan(0.25);
    expect(uniforms.tint.value[2]!.x).toBe(1);
    atmosphere.change((s) => {
      s.lights.whole.brightness = 0;
    });
    updateAtmosphereUniforms(uniforms, atmosphere.settings);
    expect(uniforms.tint.value[1]!.x).toBe(0.08);
  });
});
