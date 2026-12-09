import type { Rock } from './combatTypes';
import { segmentDistance } from './combatMath';
import { add, dot, scale, sub, vec2, type Vec2 } from './vec2';
import { mulberry32 } from '../core/random';

const contours = new WeakMap<readonly number[], readonly Vec2[]>();
/** The same silhouette is used for physical rocks in every view. */
export function rockContour(outline: readonly number[]): readonly Vec2[] {
  let points = contours.get(outline);
  if (!points) {
    const corners = outline.map((radius, i) => {
      const angle = (i * Math.PI * 2) / outline.length;
      return vec2(Math.cos(angle) * radius, Math.sin(angle) * radius);
    });
    // Preserve the cockpit's original small chips, now shared with the rules/map.
    const random = mulberry32(Math.floor((outline[0] ?? 1) * 1e8));
    const chipped: Vec2[] = [];
    corners.forEach((p, i) => {
      const next = corners[(i + 1) % corners.length]!;
      chipped.push(p);
      for (let j = 0; j < 4; j++) {
        const t = (j + 0.3 + random() * 0.4) / 4;
        const chip = 1 - random() * 0.037;
        chipped.push(scale(add(p, scale(sub(next, p), t)), chip));
      }
    });
    points = chipped;
    contours.set(outline, points);
  }
  return points;
}

/** First contact of a moving point with a circle, as a fraction of its path. */
function circleTime(from: Vec2, to: Vec2, center: Vec2, radius: number): number | null {
  const q = sub(from, center),
    v = sub(to, from);
  const c = dot(q, q) - radius * radius;
  if (c <= 0) return 0;
  const a = dot(v, v),
    b = dot(q, v);
  if (a === 0 || b >= 0) return null;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : null;
}

/** Sweep a circular hull against a polygon's edges and rounded corners. */
function polygonTime(from: Vec2, to: Vec2, radius: number, points: readonly Vec2[]): number | null {
  let inside = false,
    earliest = Infinity;
  const velocity = sub(to, from);
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    if (
      a.y > from.y !== b.y > from.y &&
      from.x < ((b.x - a.x) * (from.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
    if (segmentDistance(from, a, b) <= radius) earliest = 0;
    const corner = circleTime(from, to, a, radius);
    if (corner !== null) earliest = Math.min(earliest, corner);
    const edge = sub(b, a),
      length = Math.hypot(edge.x, edge.y);
    if (length === 0) return;
    const tangent = scale(edge, 1 / length),
      normal = vec2(-tangent.y, tangent.x);
    const start = dot(sub(from, a), normal),
      speed = dot(velocity, normal);
    if (speed === 0) return;
    for (const side of [-radius, radius]) {
      const t = (side - start) / speed;
      if (t < 0 || t > 1) continue;
      const along = dot(sub(add(from, scale(velocity, t)), a), tangent);
      if (along >= 0 && along <= length) earliest = Math.min(earliest, t);
    }
  });
  return inside ? 0 : Number.isFinite(earliest) ? earliest : null;
}

/**
 * Continuous hull contact, including moving and spinning rocks. No travel-length
 * substeps: a boosted ship cannot tunnel through a rock. Angular intervals use
 * a conservative enclosure, refined to <0.001 world units at possible contacts.
 */
export function rockCollisionTime(
  from: Vec2,
  to: Vec2,
  hullRadius: number,
  rock: Readonly<Rock>,
  dt: number,
): number | null {
  const start = sub(from, rock.pos);
  const end = sub(to, add(rock.pos, scale(rock.vel, dt)));
  const extent = rock.radius * Math.max(...rock.outline);
  if (segmentDistance(vec2(), start, end) > extent + hullRadius) return null;
  const travel = sub(end, start),
    rotation = rock.spin * dt;
  const corners = rockContour(rock.outline);
  const sweep = (lo: number, hi: number, depth: number): number | null => {
    const angle = rock.angle + (rotation * (lo + hi)) / 2;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    const polygon = corners.map((p) =>
      vec2(rock.radius * (p.x * cos - p.y * sin), rock.radius * (p.x * sin + p.y * cos)),
    );
    const halfTurn = (Math.abs(rotation) * (hi - lo)) / 2;
    const padding = 2 * extent * Math.sin(Math.min(Math.PI, halfTurn) / 2);
    const hit = polygonTime(
      add(start, scale(travel, lo)),
      add(start, scale(travel, hi)),
      hullRadius + padding,
      polygon,
    );
    if (hit === null) return null;
    if (padding < 0.001 || depth >= 20) return lo + hit * (hi - lo);
    const mid = (lo + hi) / 2;
    return sweep(lo, mid, depth + 1) ?? sweep(mid, hi, depth + 1);
  };
  return sweep(0, 1, 0);
}
