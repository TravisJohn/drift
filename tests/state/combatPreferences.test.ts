import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CombatPreferences,
  COMBAT_DEFAULTS,
  COMBAT_PREFERENCES_KEY,
} from '../../src/state/combatPreferences';
import { boundAim, moveAim } from '../../src/combat/aimPointer';
afterEach(() => {
  localStorage.removeItem(COMBAT_PREFERENCES_KEY);
  vi.restoreAllMocks();
});
describe('combat aim preferences', () => {
  it('bounds pointer movement, ignores invalid deltas and scales relative sensitivity', () => {
    expect(moveAim({ x: 500, y: 300 }, 100, -20, 1000, 600, 0.5)).toEqual({ x: 550, y: 290 });
    expect(moveAim({ x: 500, y: 300 }, NaN, Infinity, 1000, 600, 0.5)).toEqual({ x: 500, y: 300 });
    expect(boundAim({ x: -1e5, y: 1e5 }, 1000, 600)).toEqual({ x: 48, y: 552 });
    const tiny = boundAim({ x: 0, y: 100 }, 20, 10);
    expect(tiny).toEqual({ x: 5, y: 7.5 });
  });
  it('loads defaults or sanitises malformed and out-of-range stored settings', () => {
    localStorage.setItem(COMBAT_PREFERENCES_KEY, 'broken');
    expect(new CombatPreferences().snapshot).toEqual(COMBAT_DEFAULTS);
    localStorage.setItem(
      COMBAT_PREFERENCES_KEY,
      JSON.stringify({ sensitivity: 100, reticleScale: 'bad' }),
    );
    expect(new CombatPreferences().snapshot).toEqual({
      sensitivity: 1.5,
      reticleScale: COMBAT_DEFAULTS.reticleScale,
    });
  });
  it('works for the session if storage is unavailable, without touching checkpoints', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const preferences = new CombatPreferences();
    preferences.change({ sensitivity: 0.3 });
    expect(preferences.snapshot.sensitivity).toBe(0.3);
    preferences.reset();
    expect(preferences.snapshot).toEqual(COMBAT_DEFAULTS);
  });
});
