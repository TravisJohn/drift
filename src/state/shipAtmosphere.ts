export const ATMOSPHERE_KEY = 'drift.atmosphere.v1';
export const LIGHT_ZONES = ['whole', 'bridge', 'corridor', 'lab'] as const;
export type LightZone = (typeof LIGHT_ZONES)[number];
export interface CabinLight {
  brightness: number;
  warmth: number;
}
export interface AtmosphereSettings {
  lights: Record<LightZone, CabinLight>;
  consoleGlow: number;
  steady: boolean;
  guides: boolean;
  music: number;
  hum: number;
  engine: number;
  air: number;
  announcements: number;
  background: boolean;
  remember: boolean;
}
export type AtmosphereMixKey = 'music' | 'hum' | 'engine' | 'air' | 'announcements';
export type AtmospherePreset = 'Night Watch' | 'Quiet Study' | 'Deep Cruise';
export function atmosphereDefaults(): AtmosphereSettings {
  return {
    lights: Object.fromEntries(
      LIGHT_ZONES.map((id) => [id, { brightness: 1, warmth: 0.5 }]),
    ) as AtmosphereSettings['lights'],
    consoleGlow: 1,
    steady: false,
    guides: true,
    music: 0.5,
    hum: 1,
    engine: 1,
    air: 1,
    announcements: 1,
    background: false,
    remember: true,
  };
}
const clamp = (n: number) => Math.max(0, Math.min(1, n));
type SettingsStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function storage(): SettingsStorage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}
/** Only preferences persist. Playback and background consent always start off. */
export class ShipAtmosphere {
  readonly settings = atmosphereDefaults();
  private readonly listeners = new Set<() => void>();
  storageAvailable = true;
  constructor(private readonly store: SettingsStorage | null = storage()) {
    this.storageAvailable = store !== null;
    try {
      const raw = store?.getItem(ATMOSPHERE_KEY);
      if (!raw) return;
      const saved: unknown = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      const data = saved as Partial<AtmosphereSettings>;
      for (const key of [
        'consoleGlow',
        'music',
        'hum',
        'engine',
        'air',
        'announcements',
      ] as const) {
        if (typeof data[key] === 'number' && Number.isFinite(data[key]))
          this.settings[key] = clamp(data[key]);
      }
      for (const key of ['steady', 'guides', 'remember'] as const) {
        if (typeof data[key] === 'boolean') this.settings[key] = data[key];
      }
      for (const zone of LIGHT_ZONES) {
        const light = data.lights?.[zone];
        if (!light) continue;
        for (const key of ['brightness', 'warmth'] as const) {
          if (typeof light[key] === 'number' && Number.isFinite(light[key]))
            this.settings.lights[zone][key] = clamp(light[key]);
        }
      }
    } catch {
      this.storageAvailable = false;
    }
  }
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  change(edit: (settings: AtmosphereSettings) => void): void {
    edit(this.settings);
    try {
      if (this.settings.remember)
        this.store?.setItem(
          ATMOSPHERE_KEY,
          JSON.stringify({ ...this.settings, background: false }),
        );
      else this.store?.removeItem(ATMOSPHERE_KEY);
    } catch {
      this.storageAvailable = false;
    }
    for (const listener of this.listeners) listener();
  }
  preset(name: AtmospherePreset): void {
    this.change((s) => {
      const [brightness, warmth, glow, hum, engine, air] =
        name === 'Night Watch'
          ? [0.28, 0.75, 0.65, 0.35, 0.3, 0.35]
          : name === 'Quiet Study'
            ? [0.7, 0.65, 0.7, 0.12, 0.08, 0.18]
            : [0.45, 0.3, 0.85, 0.5, 0.65, 0.45];
      for (const zone of LIGHT_ZONES)
        s.lights[zone] = {
          brightness: zone === 'whole' ? brightness : 1,
          warmth: zone === 'whole' ? warmth : 0.5,
        };
      Object.assign(s, {
        consoleGlow: glow,
        hum,
        engine,
        air,
        steady: true,
        guides: true,
        announcements: name === 'Quiet Study' ? 0 : 0.5,
      });
    });
  }
  reset(): void {
    this.change((s) => Object.assign(s, atmosphereDefaults()));
  }
}
