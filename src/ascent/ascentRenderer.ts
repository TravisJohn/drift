/**
 * AscentRenderer - draws the Hadal climb through the game's own
 * WebGLRenderer (one GL context for the whole game; ARCHITECTURE 6c).
 *
 * A1 grey boxes: rock and platforms are two instanced meshes built once,
 * tinted from near-black at the sea floor to blue near the surface (the
 * colour is baked per tile, not lit per frame). The robot is a plain box
 * with an eye showing which way it faces; it blinks while safe after a
 * bump. The fight is drawn by FightVisuals. A3 replaces this look.
 */
import * as THREE from 'three';
import { gameConfig } from '../config/gameConfig';
import { disposeObject3D } from '../rendering/dispose';
import type { AscentLevel } from './ascentLevel';
import { type FightFrame, FightVisuals } from './fightVisuals';

/** Everything the renderer needs for one frame, already interpolated. */
export interface AscentFrame extends FightFrame {
  /** Centre of the robot's box. */
  readonly robotX: number;
  readonly robotY: number;
  readonly facing: number;
  /** Thruster glow after a swim stroke, 0..1. */
  readonly thrust: number;
  /** Checkpoints up to this index show as reached. */
  readonly checkpoint: number;
  readonly cameraX: number;
  readonly cameraY: number;
  /** Hide the robot this frame (it blinks while safe after a bump). */
  readonly blink: boolean;
}

// A1 grey boxes are lit for readability, so the feel can be tuned; the
// real darkness (headlamp, fog) is the A3 look pass.
const DEEP = new THREE.Color(0x06111c);
const SHALLOW = new THREE.Color(0x0f4f78);
const ROCK_DEEP = new THREE.Color(0x4a5866);
const ROCK_SHALLOW = new THREE.Color(0x7d9aab);
const PLATFORM_DEEP = new THREE.Color(0x8a7a5c);
const PLATFORM_SHALLOW = new THREE.Color(0xc9b48a);
const MARKER_IDLE = new THREE.Color(0x56626e);
const THRUST = new THREE.Color(0x2fb7a8);
const MARKER_REACHED = new THREE.Color(0xf2b45a);
/**
 * Tile depth along z: rock is a deep block, a platform a shallower one.
 * Both fill their whole tile, because both are solid across the whole
 * tile; a thin slab would let the robot bump into water that looks open.
 */
const ROCK_DEPTH = 2;
const PLATFORM_DEPTH = 1.2;

export class AscentRenderer {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly robot = new THREE.Group();
  private readonly robotMaterial: THREE.MeshLambertMaterial;
  private readonly eye: THREE.Mesh;
  private readonly markers: THREE.InstancedMesh;
  private readonly fight: FightVisuals;
  private markersShown = -1;
  private readonly water = new THREE.Color();
  private readonly size = new THREE.Vector2();
  private readonly shipClear = new THREE.Color();

  constructor(private readonly level: AscentLevel) {
    const cam = gameConfig.ascent.camera;
    this.camera = new THREE.PerspectiveCamera(cam.fov, 16 / 9, 0.5, cam.distance + 40);
    this.scene.background = this.water;
    this.scene.fog = new THREE.Fog(DEEP, cam.distance - 2, cam.distance + 14);
    this.scene.add(new THREE.HemisphereLight(0x9ccfe8, 0x0a1018, 1.6));
    const sun = new THREE.DirectionalLight(0xbfe6ff, 1.1);
    sun.position.set(0.3, 1, 0.6);
    this.scene.add(sun);

    this.scene.add(this.buildTiles('rock', ROCK_DEEP, ROCK_SHALLOW));
    this.scene.add(this.buildTiles('platform', PLATFORM_DEEP, PLATFORM_SHALLOW));
    this.markers = this.buildMarkers();
    this.scene.add(this.markers);
    this.scene.add(this.buildSurface());

    const { halfWidth, halfHeight } = gameConfig.ascent;
    this.robotMaterial = new THREE.MeshLambertMaterial({ color: 0x4fd1c5 });
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(halfWidth * 2, halfHeight * 2, 0.6),
      this.robotMaterial,
    );
    this.eye = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.16, 0.62),
      new THREE.MeshBasicMaterial({ color: 0xfff1c4 }),
    );
    this.eye.position.y = halfHeight * 0.35;
    this.robot.add(hull, this.eye);
    this.scene.add(this.robot);

    this.fight = new FightVisuals(level.enemies.length);
    this.scene.add(this.fight.group);
  }

  render(renderer: THREE.WebGLRenderer, frame: AscentFrame): void {
    renderer.getSize(this.size);
    this.camera.aspect = this.size.x / Math.max(1, this.size.y);
    this.camera.position.set(frame.cameraX, frame.cameraY, gameConfig.ascent.camera.distance);
    this.camera.updateProjectionMatrix();

    // The water brightens toward the surface.
    const t = THREE.MathUtils.clamp(frame.cameraY / this.level.height, 0, 1);
    this.water.copy(DEEP).lerp(SHALLOW, t * t);
    (this.scene.fog as THREE.Fog).color.copy(this.water);

    this.robot.position.set(frame.robotX, frame.robotY, 0);
    this.eye.position.x = frame.facing * gameConfig.ascent.halfWidth * 0.55;
    this.robotMaterial.emissive.copy(THRUST).multiplyScalar(frame.thrust);
    this.robot.visible = !frame.blink;
    this.showMarkers(frame.checkpoint);
    this.fight.update(frame);

    // The renderer is shared with the ship view: hand its clear colour back.
    renderer.getClearColor(this.shipClear);
    const shipAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.water, 1);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setClearColor(this.shipClear, shipAlpha);
  }

  dispose(): void {
    disposeObject3D(this.scene);
    this.scene.clear();
  }

  private tileColor(row: number, deep: THREE.Color, shallow: THREE.Color): THREE.Color {
    const t = row / Math.max(1, this.level.height - 1);
    return deep.clone().lerp(shallow, t * t);
  }

  private buildTiles(kind: 'rock' | 'platform', deep: THREE.Color, shallow: THREE.Color) {
    const cells: { col: number; row: number }[] = [];
    for (let row = 0; row < this.level.height; row += 1) {
      for (let col = 0; col < this.level.width; col += 1) {
        if (this.level.tileAt(col, row) === kind) cells.push({ col, row });
      }
    }
    const depth = kind === 'rock' ? ROCK_DEPTH : PLATFORM_DEPTH;
    const geometry = new THREE.BoxGeometry(1, 1, depth);
    const mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshLambertMaterial(),
      Math.max(1, cells.length),
    );
    mesh.count = cells.length;
    const place = new THREE.Matrix4();
    cells.forEach(({ col, row }, i) => {
      // Front faces line up at z = 0.5, so rock and platforms read as one wall.
      mesh.setMatrixAt(i, place.makeTranslation(col + 0.5, row + 0.5, -depth / 2 + 0.5));
      mesh.setColorAt(i, this.tileColor(row, deep, shallow));
    });
    return mesh;
  }

  private buildMarkers(): THREE.InstancedMesh {
    const points = this.level.checkpoints;
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.12, 1.1, 0.12),
      new THREE.MeshBasicMaterial(),
      points.length,
    );
    const place = new THREE.Matrix4();
    points.forEach((p, i) => {
      mesh.setMatrixAt(i, place.makeTranslation(p.col + 0.5, p.row + 0.55, -0.45));
      mesh.setColorAt(i, MARKER_IDLE);
    });
    return mesh;
  }

  private showMarkers(reached: number): void {
    if (reached === this.markersShown) return;
    this.markersShown = reached;
    this.level.checkpoints.forEach((p, i) => {
      this.markers.setColorAt(i, p.index <= reached ? MARKER_REACHED : MARKER_IDLE);
    });
    if (this.markers.instanceColor) this.markers.instanceColor.needsUpdate = true;
  }

  private buildSurface(): THREE.Mesh {
    const lowest = Math.min(...this.level.exits.map((e) => e.row));
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(this.level.width + 40, 0.3),
      new THREE.MeshBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.6 }),
    );
    surface.position.set(this.level.width / 2, lowest + 0.15, -1);
    return surface;
  }
}
