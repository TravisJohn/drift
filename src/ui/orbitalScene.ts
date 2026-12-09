import * as THREE from 'three';
import { shipLayout } from '../content/shipLayout';
import { mulberry32 } from '../core/random';
import { ShipExterior } from '../world/space/shipExterior';
import './orbitalScene.css';

/** Only the vessel needs WebGL. Its transparent canvas is the size of the ship in the shot. */
function mountHull(host: HTMLElement) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
  } catch {
    return; // The menu, planet, and pre-rendered exterior still work on a device without WebGL.
  }
  renderer.setClearColor(0, 0);
  renderer.setSize(416, 260, false);
  const scene = new THREE.Scene();
  const hull = new ShipExterior(shipLayout);
  const pivot = new THREE.Group();
  const { min, max } = hull.bounds();
  hull.group.position.set(-(min.x + max.x) / 2, -(min.y + max.y) / 2, -(min.z + max.z) / 2);
  pivot.add(hull.group);
  scene.add(pivot);
  const width = (max.z - min.z) * 1.24;
  const height = (width * 260) / 416;
  const camera = new THREE.OrthographicCamera(
    -width / 2,
    width / 2,
    height / 2,
    -height / 2,
    1,
    400,
  );
  camera.position.z = 150;
  const sunlight = new THREE.DirectionalLight(0xffe4ad, 3.7);
  sunlight.position.set(3, 3, -0.5);
  scene.add(sunlight, new THREE.HemisphereLight(0xc0d6e9, 0x282732, 1.1));
  hull.setEngineIntensity(0);
  host.append(renderer.domElement);
  return {
    draw(t: number) {
      pivot.rotation.set(
        0.46 + 0.075 * Math.sin(t * 0.11),
        -1.03 + 0.12 * Math.sin(t * 0.081),
        0.28 + 0.055 * Math.sin(t * 0.16),
      );
      hull.update(t);
      renderer.render(scene, camera);
    },
    dispose() {
      hull.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

export function mountOrbitalScene(root: HTMLElement): () => void {
  const stage = root.querySelector<HTMLElement>('.nebula-scene')!;
  stage.innerHTML =
    '<div class="orbit-horizon"></div><div class="orbit-dust"></div><div class="orbit-vessel"></div>';
  const horizon = stage.querySelector<HTMLElement>('.orbit-horizon')!;
  const dust = stage.querySelector<HTMLElement>('.orbit-dust')!;
  const vessel = stage.querySelector<HTMLElement>('.orbit-vessel')!;
  const hull = mountHull(vessel);
  const random = mulberry32(1087);
  for (let i = 0; i < 38; i++) {
    const mote = document.createElement('i');
    mote.style.left = `${random() * 100}%`;
    mote.style.top = `${random() * 100}%`;
    mote.style.opacity = String(0.13 + random() * 0.38);
    dust.append(mote);
  }
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const motion = root.querySelector<HTMLButtonElement>('.orbit-motion')!;
  let moving = !preference.matches;
  let time = 0,
    last = 0,
    frame = 0;
  let pointerX = 0,
    pointerY = 0,
    easedX = 0,
    easedY = 0;
  function paint(): void {
    const x = Math.sin(time * 0.057);
    const y = Math.sin(time * 0.078);
    horizon.style.transform = `translate3d(${1.7 * x + 2 * easedX}px, ${1.4 * y + 1.5 * easedY}px, 0)`;
    dust.style.transform = `translate3d(${10 * Math.sin(time * 0.09) + 6 * easedX}px, ${7 * y + 4 * easedY}px, 0)`;
    vessel.style.transform = `translate3d(${17 * Math.sin(time * 0.12) + 9 * easedX}px, ${11 * Math.sin(time * 0.17) + 6 * easedY}px, 0)`;
    hull?.draw(time);
  }
  function tick(now: number): void {
    frame = requestAnimationFrame(tick);
    if (last && now - last < 32) return;
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    time += dt;
    const ease = 1 - Math.exp(-dt * 2.4);
    easedX += (pointerX - easedX) * ease;
    easedY += (pointerY - easedY) * ease;
    paint();
  }
  function sync(): void {
    cancelAnimationFrame(frame);
    last = 0;
    motion.textContent = moving ? 'Pause motion' : 'Resume motion';
    if (moving && !document.hidden) frame = requestAnimationFrame(tick);
  }
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  root.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      pointerX = (2 * event.clientX) / window.innerWidth - 1;
      pointerY = (2 * event.clientY) / window.innerHeight - 1;
    },
    options,
  );
  root.addEventListener(
    'pointerleave',
    () => {
      pointerX = pointerY = 0;
    },
    options,
  );
  motion.addEventListener(
    'click',
    () => {
      moving = !moving;
      sync();
    },
    options,
  );
  preference.addEventListener(
    'change',
    () => {
      moving = !preference.matches;
      sync();
    },
    options,
  );
  document.addEventListener('visibilitychange', sync, options);
  paint();
  sync();
  return () => {
    cancelAnimationFrame(frame);
    listeners.abort();
    hull?.dispose();
  };
}
