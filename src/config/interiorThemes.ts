import type { WallPaint } from '../rendering/panelTextures';

/** First interior study. Other concepts live in docs/VISUAL-THEMES.md. */
export type BridgeThemeId = 'classic' | 'warm-retro';

export interface InteriorTheme {
  readonly id: BridgeThemeId;
  readonly label: string;
  readonly wallPaint: WallPaint;
  readonly floor: number;
  readonly ceiling: number;
  readonly trim: number;
  readonly light: number;
  readonly accent: number;
  readonly console: number;
  readonly equipment: number;
  readonly screen: number;
  readonly wallRoughness: number;
  readonly wallMetalness: number;
}

export const WARM_RETRO: InteriorTheme = {
  id: 'warm-retro',
  label: 'Warm Retro',
  wallPaint: {
    panel: [0.82, 0.77, 0.67],
    service: [0.63, 0.57, 0.46],
    kick: [0.38, 0.35, 0.3],
    header: [0.66, 0.6, 0.5],
    mark: [0.71, 0.36, 0.18],
  },
  floor: 0x988674,
  ceiling: 0x968b77,
  trim: 0x64594a,
  light: 0xffd6a3,
  accent: 0xefb56a,
  console: 0xc9bba0,
  equipment: 0xb56335,
  screen: 0xa8ca75,
  wallRoughness: 0.83,
  wallMetalness: 0.08,
};

/** Unrecognised URL values keep the existing look. No mission save is read or written. */
export function parseBridgeTheme(value: string | null): BridgeThemeId {
  return value === 'warm-retro' ? value : 'classic';
}

/** Ship the approved look; Classic is an explicit development comparison only. */
export function initialBridgeTheme(value: string | null, development: boolean): BridgeThemeId {
  return development && value !== null ? parseBridgeTheme(value) : 'warm-retro';
}
