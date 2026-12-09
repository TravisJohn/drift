import * as THREE from 'three';
import { mulberry32 } from '../../core/random';

/** Soft ribbons flow aft in ship space, including through the side windows. */
export class WarpTrails {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const random = mulberry32(261120);
    const geometry = new THREE.InstancedBufferGeometry();
    // x runs from tail to head, y across the ribbon.
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = [];
    const profiles = [];
    for (let i = 0; i < 1040; i++) {
      const angle = random() * Math.PI * 2;
      const radius = 17 + 211 * random();
      seeds.push(Math.cos(angle) * radius, Math.sin(angle) * radius, 800 * random());
      profiles.push(16 + 54 * random(), 0.12 + 0.38 * random() ** 2, random());
    }
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 3));
    geometry.setAttribute(
      'aProfile',
      new THREE.InstancedBufferAttribute(new Float32Array(profiles), 3),
    );
    const material = new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      uniforms: { uDistance: { value: 0 }, uDrive: { value: 0 } },
      vertexShader: `
        uniform float uDistance, uDrive;
        attribute vec3 aSeed, aProfile;
        varying vec2 vRibbon;
        varying vec3 vLight;
        void main() {
          float z = mod(aSeed.z + uDistance, 800.0) - 400.0;
          float fade = 1.0 - smoothstep(315.0, 400.0, abs(z));
          vec3 tail = (modelViewMatrix * vec4(aSeed.xy, z, 1.0)).xyz;
          vec3 flow = mat3(modelViewMatrix) * vec3(0.0, 0.0, 1.0);
          vec3 p = tail + flow * (position.x * aProfile.x * uDrive * uDrive);
          vec2 tangent = flow.xy * (-tail.z) + tail.xy * flow.z;
          vec2 normal = vec2(-tangent.y, tangent.x) / max(length(tangent), 0.001);
          // A slim tail, a wider luminous head. Perspective supplies the foreshortening.
          p.xy += normal * position.y * aProfile.y * mix(0.34, 1.0, position.x);
          vRibbon = position.xy;
          vec3 tint = mix(vec3(0.26, 0.55, 1.0), vec3(0.85, 0.94, 1.0), aProfile.z);
          vLight = tint * (0.65 + 1.8 * aProfile.z) * uDrive * fade;
          gl_Position = projectionMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vRibbon;
        varying vec3 vLight;
        void main() {
          float ridge = exp(-3.2 * vRibbon.y * vRibbon.y);
          float head = smoothstep(0.0, 0.82, vRibbon.x) * (1.0 - smoothstep(0.90, 1.0, vRibbon.x));
          gl_FragColor = vec4(vLight * ridge * head, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(dt: number, drive: number): void {
    this.mesh.visible = drive > 0;
    const uniforms = this.mesh.material.uniforms;
    uniforms.uDrive!.value = drive;
    uniforms.uDistance!.value =
      (uniforms.uDistance!.value + dt * drive * (130 + 230 * drive)) % 800;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
