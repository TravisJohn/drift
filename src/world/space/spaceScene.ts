/**
 * SpaceScene - everything outside the windows (M4, D2).
 *
 * Rendered first each frame from a camera that only copies the interior
 * camera's rotation (position stays at the origin), then the interior is
 * drawn on top with depth cleared - so space shows through the window
 * openings. The ship never moves: the TravelDirector's view drives the
 * starfield drift and the celestial bodies instead.
 */
import * as THREE from 'three';
import type { LocationSpec } from '../../content/destinations';
import type { ShipLayout } from '../../content/shipLayout';
import type { Vec3 } from '../../physics/vec3';
import type { TravelView } from '../../travel/travelDirector';
import { WarpTrails } from './warpTrails';
import { Starfield } from './starfield';
import { SkyDome } from './skyDome';
import { CelestialBodies } from './celestialBodies';
import { ShipExterior } from './shipExterior';
import { createSpaceUniforms } from './bodyMaterials';
import { projectionScale } from './starLook';
import { OpeningBackdrop } from './openingBackdrop';

/**
 * Where the key light sits. Chosen so a docked body, seen from the ship,
 * shows a little over half its lit face with the terminator in view.
 */
const KEY_LIGHT_DIRECTION = new THREE.Vector3(0.75, 0.45, -0.5).normalize();

export class SpaceScene {
  readonly scene = new THREE.Scene();

  private readonly sky: SkyDome;
  private readonly starfield: Starfield;
  private readonly warp = new WarpTrails();
  private elapsed = 0;
  private readonly bodies: CelestialBodies;
  private readonly exterior: ShipExterior;
  private readonly openingBackdrop = new OpeningBackdrop();
  private opening = false;
  private readonly key = new THREE.DirectionalLight(0xdfe8f5, 3.0);

  constructor(specs: readonly LocationSpec[], layout: ShipLayout) {
    this.sky = new SkyDome();
    this.starfield = new Starfield();
    this.bodies = new CelestialBodies(specs, createSpaceUniforms(KEY_LIGHT_DIRECTION));
    this.exterior = new ShipExterior(layout);
    this.exterior.group.visible = false; // only shown in the cinematic shot

    // A cold key light plus faint fill so bodies and hull read in the dark.
    this.key.position.copy(KEY_LIGHT_DIRECTION);
    this.scene.add(this.key, new THREE.AmbientLight(0x1a2030, 1.2));

    this.scene.add(
      this.sky.group,
      this.starfield.points,
      this.warp.mesh,
      this.bodies.group,
      this.exterior.group,
      this.openingBackdrop.mesh,
    );
  }

  /**
   * One-off startup work that needs the renderer: paint the static nebula
   * into the scene background (see SkyDome.bakeNebula).
   */
  prepare(renderer: THREE.WebGLRenderer): void {
    this.scene.background = this.sky.bakeNebula(renderer);
  }

  /** Keep star sizes true to the viewport; call on every resize. */
  setViewport(heightPx: number, fovDegrees: number): void {
    const scale = projectionScale(heightPx, fovDegrees);
    this.sky.setProjectionScale(scale);
    this.starfield.setProjectionScale(scale);
  }

  /** Advance the drift and re-place bodies (called once per fixed update). */
  update(dt: number, view: TravelView): void {
    this.elapsed += dt;
    if (this.opening) this.openingBackdrop.update(this.elapsed);
    const drive = this.opening ? 0 : view.driftSpeed;
    // Hand the sky over to flowing trails before cruise, then reveal it again on approach.
    const points = 1 - THREE.MathUtils.smoothstep(drive, 0.18, 0.84);
    this.sky.setStarVisibility(this.opening ? 0 : points);
    this.starfield.update(dt, drive, points);
    this.warp.update(dt, drive);
    this.bodies.update(this.elapsed);
    if (this.opening) this.bodies.showOpening();
    else this.bodies.apply(view);
    this.exterior.setEngineIntensity(this.opening ? 0.15 : view.engineIntensity);
    if (this.exterior.group.visible) this.exterior.update(this.elapsed);
  }

  /**
   * Show the hull only while it is seen from outside: the cinematic shot,
   * or the drone's camera out in space.
   */
  setExteriorVisible(visible: boolean): void {
    this.exterior.group.visible = visible;
  }

  /** A title-only horizon behind the actual ship. Never changes journey state. */
  showOpening(): void {
    this.opening = true;
    this.key.color.setHex(0xffead0);
    this.key.position.set(0.4, 0.8, -0.6);
    this.key.intensity = 4.2;
    this.openingBackdrop.mesh.visible = true;
    this.sky.group.visible = false;
    this.starfield.points.visible = false;
    this.bodies.group.visible = false;
    this.bodies.showOpening();
    this.setExteriorVisible(true);
  }

  /** Restore actual travel before either guided or free entry draws the cabin. */
  restoreJourney(view: TravelView): void {
    this.opening = false;
    this.key.color.setHex(0xdfe8f5);
    this.key.position.copy(KEY_LIGHT_DIRECTION);
    this.key.intensity = 3;
    this.openingBackdrop.mesh.visible = false;
    this.sky.group.visible = true;
    this.bodies.group.visible = true;
    this.setExteriorVisible(false);
    this.update(0, view);
  }

  /** The box around the whole hull (the drone's tether is measured from it). */
  hullBounds(): { min: Vec3; max: Vec3 } {
    return this.exterior.bounds();
  }

  /** True when `point` (ship coordinates) is inside the hull. */
  hullContains(point: Vec3): boolean {
    return this.exterior.contains(point);
  }

  dispose(): void {
    this.sky.dispose();
    this.starfield.dispose();
    this.warp.dispose();
    this.bodies.dispose();
    this.exterior.dispose();
    this.openingBackdrop.dispose();
  }
}
