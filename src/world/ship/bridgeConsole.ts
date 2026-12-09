import * as THREE from 'three';
import type { BridgeInstrument } from '../../content/shipLayout';
import type { InteriorTheme } from '../../config/interiorThemes';
import type { Vec3 } from '../../physics/vec3';
import { bridgeInstrumentTexture } from '../../rendering/bridgeInstrumentArt';
import { mulberry32 } from '../../core/random';
import { buildBoxesGeometry } from './boxesGeometry';
import type { PropVisual } from './propVisuals';

const VERTEX = /* glsl */ `
  varying vec2 vScreen;
  void main() {
    vScreen = uv;
    // Use the same projection steps as the cabin depth prepass. Reassociating
    // the matrices can round depth differently and punch holes in the display.
    #include <begin_vertex>
    #include <project_vertex>
  }
`;
const FRAGMENT = /* glsl */ `
  uniform sampler2D uArtwork;
  uniform float uTime;
  uniform float uPower;
  uniform float uBanner;
  varying vec2 vScreen;
  void main() {
    vec2 sampleAt=vScreen;
    if(uBanner>0.5) sampleAt.y*=0.105;
    // Only the narrow ticker moves; the useful instrument art stays registered.
    if(sampleAt.y<0.105) sampleAt.x=fract(sampleAt.x+uTime*0.012);
    vec3 art=texture2D(uArtwork,sampleAt).rgb;
    float sweep=exp(-pow((fract(vScreen.y+uTime*0.035)-0.5)*55.0,2.0));
    art+=vec3(0.018,0.045,0.065)*sweep;
    if(sampleAt.y>0.118 && sampleAt.y<0.129 && sampleAt.x>0.025 && sampleAt.x<0.025+0.84*fract(uTime/18.0)) art=vec3(0.52,0.30,0.08);
    gl_FragColor=vec4(art*uPower,uBanner>0.5?0.85:1.0);
    #include <colorspace_fragment>
  }
`;

/** Three shared-material batches and a chamfered bezel keep this practical on integrated GPUs. */
export function buildBridgeConsole(
  size: Vec3,
  phase: number,
  instrument: BridgeInstrument,
  theme: InteriorTheme,
): PropVisual {
  const group = new THREE.Group();
  const { x: sx, y: sy, z: sz } = size;
  type Box = { center: Vec3; size: Vec3 };
  const shape = (x: number, y: number, z: number, w: number, h: number, d: number): Box => ({
    center: { x: x * sx, y: y * sy, z: z * sz },
    size: { x: w * sx, y: h * sy, z: d * sz },
  });
  const batch = (name: string, boxes: Box[], color: number, roughness = 0.78): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      buildBoxesGeometry(boxes, 1),
      new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.12 }),
    );
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };
  batch(
    'console:housing',
    [
      shape(0, -0.36, 0, 1, 0.28, 1),
      shape(0, 0.02, -0.34, 0.92, 0.56, 0.24),
      shape(0, -0.16, 0.26, 0.92, 0.045, 0.4),
    ],
    theme.console,
  );
  const dark: Box[] = [];
  for (let i = 0; i < 5; i++) dark.push(shape(0, -0.32 - i * 0.033, 0.495, 0.52, 0.012, 0.006));
  dark.push(
    shape(-0.36, -0.36, 0.494, 0.12, 0.13, 0.008),
    shape(0.36, -0.36, 0.494, 0.12, 0.13, 0.008),
  );
  batch('console:vents', dark, 0x1c2832);
  const keys = Array.from({ length: 6 }, (_, i) =>
    shape(-0.34 + i * 0.136, -0.122, 0.3, 0.09, 0.025, 0.12),
  );
  batch('console:keys', keys, 0x33434e, 0.57);
  const edges: Box[] = [];
  for (let i = 0; i < 6; i++)
    edges.push(shape(-0.34 + i * 0.136, -0.107, 0.3, 0.063, 0.005, 0.026));
  batch('console:key-insets', edges, 0x8d9c99, 0.84);

  const monitor = new THREE.Group();
  monitor.position.set(0, sy * 0.12, -sz * 0.11);
  monitor.rotation.x = -0.22;
  group.add(monitor);
  const outer = chamfer(sx * 0.95, sy * 0.64, Math.min(sx, sy) * 0.045);
  const inner = chamfer(sx * 0.86, sy * 0.54, Math.min(sx, sy) * 0.025);
  const frame = new THREE.Shape(outer);
  frame.holes.push(new THREE.Path(inner.reverse()));
  const geometry = new THREE.ExtrudeGeometry(frame, {
    depth: sz * 0.1,
    bevelEnabled: true,
    bevelThickness: sz * 0.008,
    bevelSize: sy * 0.009,
    bevelSegments: 1,
    steps: 1,
  });
  geometry.translate(0, 0, -sz * 0.05);
  const bezel = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: 0x28333b, roughness: 0.82, metalness: 0.18 }),
  );
  bezel.name = 'console:bezel';
  monitor.add(bezel);

  const fasteners: Box[] = [];
  for (const x of [-0.45, 0.45])
    for (const y of [-0.285, 0, 0.285]) fasteners.push(shape(x, y, 0.059, 0.013, 0.019, 0.012));
  const bolts = new THREE.Mesh(
    buildBoxesGeometry(fasteners, 1),
    new THREE.MeshStandardMaterial({ color: 0x9e927d, roughness: 0.7, metalness: 0.4 }),
  );
  bolts.name = 'console:fasteners';
  monitor.add(bolts);
  const random = mulberry32(174 + instrument.length * 13);
  const wear: Box[] = [];
  for (let i = 0; i < 22; i++) {
    const x = (random() - 0.5) * 0.83;
    const y = (i % 2 === 0 ? 1 : -1) * (0.288 + random() * 0.019);
    wear.push(shape(x, y, 0.057, 0.008 + random() * 0.025, 0.002, 0.003));
  }
  const chips = new THREE.Mesh(
    buildBoxesGeometry(wear, 1),
    new THREE.MeshStandardMaterial({ color: 0x847a69, roughness: 0.96 }),
  );
  chips.name = 'console:wear';
  monitor.add(chips);

  const texture = bridgeInstrumentTexture(instrument);
  const uniforms = {
    uArtwork: { value: texture },
    uTime: { value: phase },
    uPower: { value: 1 },
    uBanner: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    toneMapped: false,
  });
  const display = new THREE.Mesh(new THREE.PlaneGeometry(sx * 0.857, sy * 0.535), material);
  display.position.z = sz * 0.056;
  display.name = 'console:screen';
  monitor.add(display);
  const bannerUniforms = {
    ...uniforms,
    uTime: { value: phase },
    uPower: { value: 1 },
    uBanner: { value: 1 },
  };
  const bannerMaterial = new THREE.ShaderMaterial({
    uniforms: bannerUniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
  });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(sx * 0.88, sy * 0.035), bannerMaterial);
  banner.name = 'console:processing-banner';
  banner.position.set(0, sy * 0.473, sz * 0.08);
  banner.rotation.x = -0.22;
  group.add(banner);

  const led = new THREE.MeshStandardMaterial({
    color: 0x42270b,
    emissive: 0xffbf61,
    emissiveIntensity: 0.85,
    roughness: 0.7,
  });
  const indicators = new THREE.Mesh(
    buildBoxesGeometry(
      [
        shape(-0.425, -0.118, 0.31, 0.035, 0.014, 0.065),
        shape(0.425, -0.118, 0.31, 0.035, 0.014, 0.065),
      ],
      1,
    ),
    led,
  );
  indicators.name = 'console:indicators';
  group.add(indicators);
  return {
    group,
    textures: [texture],
    pulses: [{ material: led, base: 0.85, amplitude: 0, frequency: 0.3, phase }],
    update(elapsed, roomLevel, reducedMotion, consoleGlow = 1) {
      for (const u of [uniforms, bannerUniforms]) {
        u.uTime.value = reducedMotion ? 0 : elapsed + phase;
        u.uPower.value = (0.55 + 0.45 * roomLevel) * consoleGlow;
      }
    },
  };
}

function chamfer(width: number, height: number, cut: number): THREE.Vector2[] {
  const x = width / 2,
    y = height / 2;
  return [
    [-x + cut, -y],
    [x - cut, -y],
    [x, -y + cut],
    [x, y - cut],
    [x - cut, y],
    [-x + cut, y],
    [-x, y - cut],
    [-x, -y + cut],
  ].map(([a, b]) => new THREE.Vector2(a, b));
}
