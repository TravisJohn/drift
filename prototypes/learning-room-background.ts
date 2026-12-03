/** The actual DRIFT scene behind the separate interface study. No Game/save/input instance. */
import * as THREE from 'three';
import { gameConfig } from '../src/config/gameConfig';
import { shipLayout } from '../src/content/shipLayout';
import { locations } from '../src/content/destinations';
import { buildShip } from '../src/world/ship/shipBuilder';
import { learningStationPose } from '../src/world/ship/learningStation';
import { SpaceScene } from '../src/world/space/spaceScene';
import { DroneController } from '../src/player/droneController';
import { DroneVisual } from '../src/player/droneVisual';
import { createInteriorEnvironment } from '../src/rendering/environment';
import { RenderPipeline } from '../src/rendering/renderPipeline';
import { computeTravelView } from '../src/travel/travelDirector';
import { connectArt } from '../src/art/surfaceArt';

const container = document.getElementById('ship-background');
const status = document.getElementById('background-state');
if (!container) throw new Error('Missing ship background container');

try {
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(1, window.devicePixelRatio));
  renderer.setClearColor(0x05060a);
  renderer.autoClear = false;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05060a, 0.03);
  const ship = buildShip(shipLayout, 'warm-retro');
  scene.add(ship.group);
  const environment = createInteriorEnvironment(renderer);
  scene.environment = environment.texture;
  scene.environmentIntensity = gameConfig.rendering.environmentIntensity;
  // Match optional surface art installed in this checkout, just as the game does.
  void connectArt(
    (surface, art) => ship.applySurfaceArt(surface, art),
    gameConfig.art.derivedNormalStrength,
  );

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const terminal = shipLayout.props.find((prop) => prop.id === 'terminal-lab')!;
  const pose = learningStationPose(terminal.center);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);

  const space = new SpaceScene(locations, shipLayout);
  const spaceCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
  spaceCamera.quaternion.copy(camera.quaternion);
  const pipeline = new RenderPipeline(
    renderer,
    { scene: space.scene, camera: spaceCamera },
    { scene, camera },
  );
  space.prepare(renderer);
  const view = computeTravelView({
    phase: 'docked',
    phaseProgress: 0,
    locationId: 'anchorage',
    destinationId: null,
  });
  const drone = new DroneVisual();
  const controller = new DroneController({ x: -7.6, y: 1.15, z: -4.5 });
  scene.add(drone.group, drone.groundShadow);

  const resize = (): void => {
    const width = window.innerWidth,
      height = window.innerHeight;
    renderer.setSize(width, height);
    camera.aspect = spaceCamera.aspect = width / height;
    camera.updateProjectionMatrix();
    spaceCamera.updateProjectionMatrix();
    space.setViewport(height, camera.fov);
    pipeline.setSize(width, height, renderer.getPixelRatio());
  };
  resize();
  window.addEventListener('resize', resize);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let previous = -Infinity;
  let elapsed = 0;
  renderer.setAnimationLoop((now) => {
    if (document.hidden || now - previous < (reducedMotion.matches ? 1000 : 1000 / 30)) return;
    const dt = Number.isFinite(previous) ? Math.min(0.1, (now - previous) / 1000) : 0;
    previous = now;
    elapsed += reducedMotion.matches ? 0 : dt;
    ship.update(elapsed);
    drone.apply(controller.snapshot, 1, elapsed);
    space.update(reducedMotion.matches ? 0 : dt, view);
    pipeline.render(true);
    container.dataset.ready = 'true';
    if (status) status.hidden = true;
  });
  window.addEventListener(
    'pagehide',
    () => {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', resize);
      ship.dispose();
      drone.dispose();
      space.dispose();
      pipeline.dispose();
      environment.dispose();
      renderer.dispose();
    },
    { once: true },
  );
} catch (error) {
  if (status)
    status.textContent =
      'Ship view unavailable. Open this study using the local DRIFT preview server.';
  console.error('DRIFT prototype background:', error);
}
