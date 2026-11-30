/**
 * AscentScene - the Hadal climb's world, built once: rock and platforms,
 * their lit tops, checkpoint markers, the surface, a dim backdrop of rock
 * columns, marine snow, and the lights (B4, the dark-sea look).
 *
 * The robot's eye-lamp is the main light deep down: a spot light that
 * follows the robot and points the way it faces. Daylight from above and
 * the water's colour grow with depth (seaLook.ts), so the floor is
 * near-black and the surface opens up blue.
 *
 * Built for integrated graphics: every tile layer is one instanced mesh
 * with its shading baked into instance colours, the snow is one points
 * mesh, and there are three lights in all. Nothing is allocated per frame.
 */
import * as THREE from 'three';
import { gameConfig } from '../config/gameConfig';
import type { AscentLevel } from './ascentLevel';
import {
  type LookTuning,
  MarineSnow,
  ambientLevel,
  depthT,
  exposedTops,
  hash2,
  tileTint,
  waterColor,
} from './seaLook';

/** What the scene needs to know each frame. */
export interface SceneFrame {
  readonly robotX: number;
  readonly robotY: number;
  readonly facing: number;
  readonly cameraX: number;
  readonly cameraY: number;
  /** Checkpoints up to this index show as reached. */
  readonly checkpoint: number;
  /** Climb time in seconds (drives the snow). */
  readonly time: number;
}

const ROCK = new THREE.Color(0x5f6f7c);
const PLATFORM = new THREE.Color(0xb7996a);
const ROCK_TOP = new THREE.Color(0x8c9f96);
/** Platform tops glow dimly (guide lights), so the next place to land shows in the dark. */
const PLATFORM_GLOW = new THREE.Color(0x8a6c3a);
const BACKDROP = new THREE.Color(0x24323d);
const MARKER_IDLE = new THREE.Color(0x56626e);
const MARKER_REACHED = new THREE.Color(0xf2b45a);
/**
 * Tile depth along z: rock is a deep block, a platform a shallower one.
 * Both fill their whole tile, because both are solid across the whole
 * tile; a thin slab would let the robot bump into water that looks open.
 * Front faces line up at z = 0.5, so rock and platforms read as one wall.
 */
const ROCK_DEPTH = 2;
const PLATFORM_DEPTH = 1.2;
const FRONT_Z = 0.5;
/** Thickness of the lit layer on a tile's top. */
const TOP_THICKNESS = 0.08;
/** The longest the snow moves in one frame, so a pause never makes it jump. */
const MAX_SNOW_STEP = 0.1;

export class AscentScene {
  readonly scene = new THREE.Scene();
  /** The colour of the water here: background, fog and clear colour. */
  readonly water = new THREE.Color();
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly headlamp: THREE.SpotLight;
  private readonly markers: THREE.InstancedMesh;
  private readonly snow: MarineSnow;
  private readonly snowGeometry: THREE.BufferGeometry;
  private markersShown = -1;
  private lastTime: number | null = null;

  constructor(
    private readonly level: AscentLevel,
    private readonly look: LookTuning = gameConfig.ascent.look,
  ) {
    const cam = gameConfig.ascent.camera;
    this.scene.background = this.water;
    this.scene.fog = new THREE.Fog(this.water, cam.distance - 2, cam.distance + 14);

    this.hemisphere = new THREE.HemisphereLight(0x9ccfe8, 0x0a1018, 1.6);
    this.sun = new THREE.DirectionalLight(0xbfe6ff, 1.1);
    this.sun.position.set(0.3, 1, 0.6);
    const lamp = look.headlamp;
    this.headlamp = new THREE.SpotLight(
      lamp.color,
      lamp.intensity,
      lamp.range,
      lamp.angle,
      lamp.penumbra,
      1.2,
    );
    this.scene.add(this.hemisphere, this.sun, this.headlamp, this.headlamp.target);

    this.scene.add(this.buildTiles('rock', ROCK, ROCK_DEPTH));
    this.scene.add(this.buildTiles('platform', PLATFORM, PLATFORM_DEPTH));
    this.scene.add(this.buildTops('rock'));
    this.scene.add(this.buildTops('platform'));
    this.scene.add(this.buildBackdrop());
    this.markers = this.buildMarkers();
    this.scene.add(this.markers);
    this.scene.add(this.buildSurface());

    this.snow = new MarineSnow(look.snow, look.snowBox);
    this.snowGeometry = new THREE.BufferGeometry();
    this.snowGeometry.setAttribute('position', new THREE.BufferAttribute(this.snow.positions, 3));
    const flakes = new THREE.Points(
      this.snowGeometry,
      new THREE.PointsMaterial({
        color: 0xbfd8de,
        size: look.snow.size,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    // The flakes move every frame and always surround the camera.
    flakes.frustumCulled = false;
    this.scene.add(flakes);
  }

  /** Bring the lights, water and snow up to this frame. */
  update(frame: SceneFrame): void {
    const t = depthT(frame.cameraY, this.level.height);
    const water = waterColor(t, this.look);
    // The palette is written as sRGB hex colours, like every colour in the game.
    this.water.setRGB(water.r, water.g, water.b, THREE.SRGBColorSpace);
    (this.scene.fog as THREE.Fog).color.copy(this.water);
    const daylight = ambientLevel(t, this.look);
    this.hemisphere.intensity = 1.6 * daylight;
    this.sun.intensity = 1.1 * daylight;

    // The lamp sits at the robot's eyes, a little toward the camera so it
    // lights the faces the camera sees, and points ahead and slightly down.
    const { range, tilt } = this.look.headlamp;
    this.headlamp.position.set(frame.robotX + frame.facing * 0.25, frame.robotY + 0.3, 1.8);
    this.headlamp.target.position.set(
      frame.robotX + frame.facing * Math.cos(tilt) * range * 0.5,
      frame.robotY + Math.sin(tilt) * range * 0.5,
      0,
    );
    this.headlamp.target.updateMatrixWorld();

    const dt = this.lastTime === null ? 0 : frame.time - this.lastTime;
    this.lastTime = frame.time;
    this.snow.update(Math.min(MAX_SNOW_STEP, Math.max(0, dt)), frame.cameraX, frame.cameraY);
    const position = this.snowGeometry.getAttribute('position') as THREE.BufferAttribute;
    position.needsUpdate = true;

    this.showMarkers(frame.checkpoint);
  }

  /** Is this part of the look switched on? (For measuring its cost.) */
  setPartVisible(part: 'headlamp' | 'snow' | 'backdrop' | 'rockTops', visible: boolean): void {
    const find: Record<typeof part, THREE.Object3D | undefined> = {
      headlamp: this.headlamp,
      snow: this.scene.children.find((o) => o instanceof THREE.Points),
      backdrop: this.scene.getObjectByName('backdrop'),
      rockTops: this.scene.getObjectByName('rockTops'),
    };
    const object = find[part];
    if (object) object.visible = visible;
  }

  private cellsOf(kind: 'rock' | 'platform'): { col: number; row: number }[] {
    const cells: { col: number; row: number }[] = [];
    for (let row = 0; row < this.level.height; row += 1) {
      for (let col = 0; col < this.level.width; col += 1) {
        if (this.level.tileAt(col, row) === kind) cells.push({ col, row });
      }
    }
    return cells;
  }

  private buildTiles(kind: 'rock' | 'platform', base: THREE.Color, depth: number): THREE.Mesh {
    const cells = this.cellsOf(kind);
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, depth),
      new THREE.MeshLambertMaterial(),
      Math.max(1, cells.length),
    );
    mesh.count = cells.length;
    const place = new THREE.Matrix4();
    const color = new THREE.Color();
    cells.forEach(({ col, row }, i) => {
      mesh.setMatrixAt(i, place.makeTranslation(col + 0.5, row + 0.5, -depth / 2 + FRONT_Z));
      mesh.setColorAt(i, color.copy(base).multiplyScalar(tileTint(col, row)));
    });
    return mesh;
  }

  /**
   * A layer on every top with open water above: pale sediment on rock (lit
   * like the rock), and a dim glowing strip on platforms (unlit, so it
   * shows in the dark).
   */
  private buildTops(kind: 'rock' | 'platform'): THREE.Mesh {
    const tops = exposedTops(this.level).filter((t) => this.level.tileAt(t.col, t.row) === kind);
    const material =
      kind === 'rock' ? new THREE.MeshLambertMaterial() : new THREE.MeshBasicMaterial();
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, TOP_THICKNESS, 1),
      material,
      Math.max(1, tops.length),
    );
    mesh.name = `${kind}Tops`;
    mesh.count = tops.length;
    const place = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const color = new THREE.Color();
    const rock = kind === 'rock';
    tops.forEach(({ col, row }, i) => {
      const depth = (rock ? ROCK_DEPTH : PLATFORM_DEPTH) + 0.02;
      at.set(col + 0.5, row + 1 - TOP_THICKNESS / 2 + 0.01, -depth / 2 + FRONT_Z + 0.01);
      mesh.setMatrixAt(i, place.compose(at, turn, scale.set(1, 1, depth)));
      const base = rock ? ROCK_TOP : PLATFORM_GLOW;
      mesh.setColorAt(i, color.copy(base).multiplyScalar(0.85 + 0.25 * hash2(row, col)));
    });
    return mesh;
  }

  /**
   * Dim rock columns well behind the play plane, so the climb has a far
   * wall: stacks of uneven pillars, mostly swallowed by the fog.
   */
  private buildBackdrop(): THREE.Mesh {
    const { z, spacing } = this.look.backdrop;
    const pieces: { x: number; y: number; w: number; h: number; d: number }[] = [];
    const reach = 16;
    for (let x = -reach, i = 0; x < this.level.width + reach; x += spacing, i += 1) {
      for (let band = 0; band * 10 < this.level.height + 10; band += 1) {
        const roll = hash2(i, band);
        if (roll < 0.45) continue; // gaps let the water show through
        pieces.push({
          x,
          y: band * 10 + hash2(band, i) * 4,
          w: spacing * (0.7 + 0.5 * hash2(i + 7, band)),
          h: 4 + roll * 9,
          d: 1 + 2 * hash2(band + 3, i),
        });
      }
    }
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      // Unlit: far shapes in the fog need no lighting, and lighting them
      // per pixel cost about 2 ms a frame on the Intel P630 (measured).
      new THREE.MeshBasicMaterial(),
      pieces.length,
    );
    mesh.name = 'backdrop';
    const place = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    const color = new THREE.Color();
    pieces.forEach((p, i) => {
      mesh.setMatrixAt(
        i,
        place.compose(at.set(p.x, p.y + p.h / 2, z), turn, size.set(p.w, p.h, p.d)),
      );
      mesh.setColorAt(i, color.copy(BACKDROP).multiplyScalar(0.7 + 0.6 * hash2(i, 11)));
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
