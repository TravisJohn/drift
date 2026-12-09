import type { CameraPose } from '../player/followCamera';
import { vec3 } from '../physics/vec3';

/** Keep the real hull in the right half, leaving quiet space for the menu. */
export function openingPose(elapsed: number, aspect: number, reducedMotion: boolean): CameraPose {
  const yaw = Math.PI * 0.72 + (reducedMotion ? 0 : Math.sin(elapsed * 0.06) * 0.055);
  const portrait = aspect < 1.2;
  const radius = portrait ? Math.max(95, 54 / Math.max(0.35, aspect)) : 87;
  const offset = portrait ? 0 : 31;
  return {
    position: vec3(Math.sin(yaw) * radius, portrait ? 25 : 24, Math.cos(yaw) * radius),
    lookAt: vec3(-Math.cos(yaw) * offset, portrait ? -28 : 2, Math.sin(yaw) * offset),
  };
}
