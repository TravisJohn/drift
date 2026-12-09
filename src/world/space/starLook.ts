/**
 * starLook - what a star looks like: its size and colour, and the
 * shader that draws it as a soft round point of light.
 *
 * The generators are pure (seeded random in, typed arrays out) so the look
 * of the sky is testable; the material is the thin Three.js part. Both the
 * drifting near field and the distant sky dome use this one look.
 */
import * as THREE from 'three';

/** Per-star render attributes, index-aligned with the positions array. */
export interface StarAttributes {
  /** World-space diameter of each star. */
  readonly sizes: Float32Array;
  /** Linear RGB triplets; bright stars exceed 1 so bloom picks them up. */
  readonly colors: Float32Array;
}

/**
 * Star tints from hot to cool, with how common each is. Most stars read as
 * white; a few lean blue or warm, which is what makes a sky look real.
 */
const STAR_TINTS: readonly { readonly rgb: readonly [number, number, number]; weight: number }[] = [
  { rgb: [0.72, 0.82, 1.0], weight: 0.18 }, // blue-white
  { rgb: [0.9, 0.94, 1.0], weight: 0.3 }, // cool white
  { rgb: [1.0, 0.98, 0.94], weight: 0.26 }, // white
  { rgb: [1.0, 0.9, 0.74], weight: 0.16 }, // pale yellow
  { rgb: [1.0, 0.74, 0.54], weight: 0.08 }, // orange
  { rgb: [1.0, 0.58, 0.46], weight: 0.02 }, // red
];

function pickTint(roll: number): readonly [number, number, number] {
  let cumulative = 0;
  for (const tint of STAR_TINTS) {
    cumulative += tint.weight;
    if (roll < cumulative) return tint.rgb;
  }
  return [1, 1, 1];
}

/**
 * Generate the look of `count` stars. Sizes follow a steep power law - a
 * sky is mostly faint stars with a handful of bright ones - between
 * `minSize` and `maxSize` (world units).
 */
export function createStarAttributes(
  count: number,
  minSize: number,
  maxSize: number,
  random: () => number,
): StarAttributes {
  if (count <= 0 || minSize <= 0 || maxSize < minSize) {
    throw new Error('createStarAttributes: need count > 0 and 0 < minSize <= maxSize');
  }
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // random^6 keeps most values near 0: few big stars, many small.
    const magnitude = Math.pow(random(), 6);
    sizes[i] = minSize + (maxSize - minSize) * magnitude;
    const [r, g, b] = pickTint(random());
    // Only the rare brightest cores approach white.
    const brightness = 0.045 + 0.09 * random() + 0.98 * magnitude * magnitude;
    colors[i * 3] = r * brightness;
    colors[i * 3 + 1] = g * brightness;
    colors[i * 3 + 2] = b * brightness;
  }
  return { sizes, colors };
}

const VERTEX = /* glsl */ `
  uniform float uProjectionScale;
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vSigma;

  void main() {
    #ifdef DISTANT_SKY
      // Remove camera translation and draw at the far plane behind local geometry.
      vec3 viewPosition = mat3(viewMatrix) * position;
      gl_Position = projectionMatrix * vec4(viewPosition, 1.0);
      gl_Position.z = gl_Position.w;
    #else
      vec3 viewPosition = (modelViewMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * vec4(viewPosition, 1.0);
    #endif
    float diameter = aSize * uProjectionScale / max(1.0, -viewPosition.z);
    float sigma = clamp(diameter * 0.23, 0.20, 0.92);
    // Broaden the footprint of subpixel stars while conserving their light.
    float variance = sigma * sigma;
    vSigma = sqrt(variance + 0.18);
    gl_PointSize = ceil(6.0 * vSigma);
    vColor = aColor * variance / (variance + 0.18);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vSigma;

  void main() {
    vec2 offset = (gl_PointCoord - 0.5) * ceil(6.0 * vSigma);
    float core = exp(-0.5 * dot(offset, offset) / (vSigma * vSigma));
    gl_FragColor = vec4(vColor, core * uOpacity);
  }
`;

/** Local particles use perspective. Distant stars follow only camera rotation. */
export function createStarMaterial(layer: 'distant' | 'local'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: layer === 'distant' ? { DISTANT_SKY: 1 } : {},
    uniforms: {
      uOpacity: { value: 1 },
      uProjectionScale: { value: 500 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Build the geometry for a set of stars. */
export function createStarGeometry(
  positions: Float32Array,
  attributes: StarAttributes,
): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(attributes.sizes, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(attributes.colors, 3));
  return geometry;
}

/**
 * Pixels per world unit at distance 1 for a perspective camera - what the
 * star shader needs to size points like real geometry.
 */
export function projectionScale(viewportHeightPx: number, fovDegrees: number): number {
  return viewportHeightPx / (2 * Math.tan((fovDegrees * Math.PI) / 360));
}
