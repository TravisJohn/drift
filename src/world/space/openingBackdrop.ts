import * as THREE from 'three';

/** Title-only artwork. One draw behind the real hull; no journey objects are moved. */
export class OpeningBackdrop {
  private readonly geometry = new THREE.PlaneGeometry(2, 2);
  private readonly material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAspect;
      void main() {
        vUv = uv;
        vAspect = projectionMatrix[1][1] / projectionMatrix[0][0];
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vAspect;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x),
                   mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y);
      }
      float terrain(vec2 p) {
        float n = 0., a = .5;
        for (int i = 0; i < 5; i++) {
          n += a * noise(p);
          p = mat2(.8, -.6, .6, .8) * p * 2.1 + 7.3;
          a *= .5;
        }
        return n;
      }
      void main() {
        bool portrait = vAspect < 1.2;
        vec2 p = vec2(vUv.x * vAspect, vUv.y);
        // A slight breathing movement, driven by the same reduced-motion clock as the hull.
        float drift = sin(uTime * .025) * .006;
        vec2 center = portrait ? vec2(vAspect*1.30, .92) : vec2(vAspect*1.24, .22);
        center.y += drift;
        float radius = portrait ? vAspect*.96 : vAspect*.73;
        vec2 q = (p-center)/radius;
        float r = length(q);
        vec3 light = normalize(vec3(-.58, .42, -.90));
        vec2 sun = center + radius * normalize(vec2(-.9,.43)) * 1.004;
        float sunDistance = length(p-sun);
        vec3 color = vec3(.0015,.0035,.009);
        float haze = terrain(p*2.2+12.0);
        color += vec3(.008,.012,.023) * pow(haze, 3.0);
        // Sparse stars have fixed positions, with no flicker or crawling noise.
        vec2 cell = floor(p*95.0);
        vec2 star = vec2(hash(cell+5.1),hash(cell+19.7));
        float starDistance = length(fract(p*95.0)-star);
        float starMask = step(.984,hash(cell));
        color += vec3(.38,.49,.60) * starMask * exp(-starDistance*starDistance*1350.);
        if (r < 1.0) {
          vec3 normal = vec3(q, sqrt(max(0.,1.-r*r)));
          float daylight = max(0.,dot(normal,light));
          vec2 surface = vec2(atan(normal.x,normal.z),asin(normal.y));
          surface.x += uTime*.0007;
          float land = terrain(surface*12.);
          float cloud = smoothstep(.48,.72,terrain(surface*29.+land*2.));
          vec3 ocean = vec3(.018,.040,.064);
          vec3 ground = mix(ocean,vec3(.15,.12,.085),smoothstep(.48,.65,land));
          ground = mix(ground,vec3(.52,.56,.58),cloud*.75);
          color = ground*(.025+daylight*1.7);
          color += vec3(.40,.18,.06)*daylight*cloud;
          float edge = pow(1.-normal.z,12.);
          color += mix(vec3(.045,.16,.28),vec3(1.3,.72,.30),daylight)*edge*.75;
        }
        float limbLight = max(0.,dot(normalize(q),normalize(light.xy)));
        float atmosphere = exp(-abs(r-1.)*230.) * pow(limbLight,3.);
        color += vec3(.22,.50,.78)*atmosphere*.65;
        color += vec3(1.7,.90,.40)*atmosphere*pow(limbLight,6.);
        // Local optical glow at the horizon, rather than a flare across the menu.
        float outside = smoothstep(.995,1.004,r);
        color += vec3(.65,.25,.065)*exp(-sunDistance*19.)*outside;
        color += vec3(4.,2.8,1.4)*exp(-sunDistance*sunDistance*65000.)*outside;
        float vignette = 1.-.23*pow(length(vUv-.5),1.4);
        color *= vignette;
        float grain = (hash(gl_FragCoord.xy)-.5)*.0015;
        gl_FragColor = vec4(max(vec3(0.),color+grain),1.);
      }
    `,
  });
  readonly mesh = new THREE.Mesh(this.geometry, this.material);

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;
    this.mesh.visible = false;
  }

  update(elapsed: number): void {
    this.material.uniforms.uTime!.value = elapsed;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
