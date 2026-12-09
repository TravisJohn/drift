export const COMBAT_PREFERENCES_KEY = 'drift.combat.controls.v1';
export interface CombatPreferencesData {
  readonly sensitivity: number;
  readonly reticleScale: number;
}
export const COMBAT_DEFAULTS: CombatPreferencesData = { sensitivity: 0.55, reticleScale: 1.25 };
const finite = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
/** Preferences are independent of voyage/checkpoint data. */
export class CombatPreferences {
  private data = { ...COMBAT_DEFAULTS };
  constructor() {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(COMBAT_PREFERENCES_KEY) ?? 'null');
      if (typeof saved === 'object' && saved !== null) this.data = this.normalise(saved);
    } catch {
      /* Playback is available without browser storage. */
    }
  }
  get snapshot(): CombatPreferencesData {
    return this.data;
  }
  change(patch: Partial<CombatPreferencesData>): void {
    this.data = this.normalise({ ...this.data, ...patch });
    this.save();
  }
  reset(): void {
    this.data = { ...COMBAT_DEFAULTS };
    this.save();
  }
  private normalise(value: object): CombatPreferencesData {
    const v = value as Partial<CombatPreferencesData>;
    return {
      sensitivity: finite(v.sensitivity, COMBAT_DEFAULTS.sensitivity, 0.2, 1.5),
      reticleScale: finite(v.reticleScale, COMBAT_DEFAULTS.reticleScale, 0.8, 1.8),
    };
  }
  private save(): void {
    try {
      localStorage.setItem(COMBAT_PREFERENCES_KEY, JSON.stringify(this.data));
    } catch {
      /* Session preferences still apply. */
    }
  }
}
