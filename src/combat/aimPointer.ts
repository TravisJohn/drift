import { vec2, type Vec2 } from './vec2';
const finite = (x: number): number => (Number.isFinite(x) ? x : 0);
/** Keep the whole reticle in bounds; movement is relative under mouse lock. */
export function boundAim(pointer: Vec2, width: number, height: number): Vec2 {
  const mx = Math.min(48, width / 4),
    my = Math.min(48, height / 4);
  return vec2(
    Math.max(mx, Math.min(width - mx, finite(pointer.x))),
    Math.max(my, Math.min(height - my, finite(pointer.y))),
  );
}
export function moveAim(
  pointer: Vec2,
  dx: number,
  dy: number,
  width: number,
  height: number,
  sensitivity: number,
): Vec2 {
  return boundAim(
    vec2(pointer.x + finite(dx) * sensitivity, pointer.y + finite(dy) * sensitivity),
    width,
    height,
  );
}
