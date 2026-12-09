import { Vector3, Vector4 } from 'three';
import type { RoomSpec } from '../../content/shipLayout';
import type { AtmosphereSettings } from '../../state/shipAtmosphere';

const ROOMS = ['bridge', 'corridor', 'lab'] as const;
export interface AtmosphereUniforms {
  bounds: { value: Vector4[] };
  tint: { value: Vector3[] };
}
/** Shared uniforms let merged walls retain independent room dimmers without rebuilding geometry. */
export function atmosphereUniforms(rooms: readonly RoomSpec[]): AtmosphereUniforms {
  return {
    bounds: {
      value: ROOMS.map((id) => {
        const r = rooms.find((room) => room.id === id);
        return r ? new Vector4(r.minX, r.maxX, r.minZ, r.maxZ) : new Vector4(1, -1, 1, -1);
      }),
    },
    tint: { value: Array.from({ length: 4 }, () => new Vector3(1, 1, 1)) },
  };
}
export function roomBrightness(settings: AtmosphereSettings | undefined, roomId?: string): number {
  if (!settings) return 1;
  const local = ROOMS.includes(roomId as (typeof ROOMS)[number])
    ? settings.lights[roomId as (typeof ROOMS)[number]].brightness
    : 1;
  return Math.max(0.08, settings.lights.whole.brightness * local);
}
export function updateAtmosphereUniforms(
  uniforms: AtmosphereUniforms,
  settings?: AtmosphereSettings,
): void {
  for (let i = 0; i < 4; i++) {
    const room = ROOMS[i - 1];
    const whole = settings?.lights.whole.warmth ?? 0.5;
    const local = room ? (settings?.lights[room].warmth ?? 0.5) : 0.5;
    const warmth = Math.max(0, Math.min(1, whole + local - 0.5));
    const strength = Math.abs(warmth - 0.5) * 2;
    const target = warmth < 0.5 ? new Vector3(0.62, 0.81, 1) : new Vector3(1, 0.78, 0.48);
    uniforms.tint.value[i]!.set(1, 1, 1)
      .lerp(target, strength)
      .multiplyScalar(roomBrightness(settings, room));
  }
}
