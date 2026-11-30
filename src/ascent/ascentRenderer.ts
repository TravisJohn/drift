/**
 * AscentRenderer - draws the Hadal climb through the game's own
 * WebGLRenderer (one GL context for the whole game; ARCHITECTURE 6c).
 *
 * The world (tiles, lights, water, snow, backdrop) is AscentScene; the
 * robot is the frog-legged RobotModel, posed from the frame, blinking
 * while safe after a bump; the fight is FightVisuals. This class places
 * the camera, poses what moves, and hands the shared renderer back with
 * the ship's clear colour.
 */
import * as THREE from 'three';
import { gameConfig } from '../config/gameConfig';
import { disposeObject3D } from '../rendering/dispose';
import type { AscentLevel } from './ascentLevel';
import { AscentScene, type SceneFrame } from './ascentScene';
import { type FightFrame, FightVisuals } from './fightVisuals';
import { RobotModel } from './robotModel';
import type { RobotPose } from './robotPose';

/** Everything the renderer needs for one frame, already interpolated. */
export interface AscentFrame extends FightFrame, SceneFrame {
  /** Centre of the robot's box. */
  readonly robotX: number;
  readonly robotY: number;
  readonly facing: number;
  /** Legs, body and lamps (robotPose.ts). */
  readonly pose: RobotPose;
  /** Thruster glow after a swim stroke, 0..1. */
  readonly thrust: number;
  /** Hide the robot this frame (it blinks while safe after a bump). */
  readonly blink: boolean;
}

export class AscentRenderer {
  /** The world; public so a dev check can switch parts off to measure them. */
  readonly world: AscentScene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly robot = new RobotModel();
  private readonly fight: FightVisuals;
  private readonly size = new THREE.Vector2();
  private readonly shipClear = new THREE.Color();

  constructor(level: AscentLevel) {
    const cam = gameConfig.ascent.camera;
    this.camera = new THREE.PerspectiveCamera(cam.fov, 16 / 9, 0.5, cam.distance + 40);
    this.world = new AscentScene(level);
    this.world.scene.add(this.robot.root);
    this.fight = new FightVisuals(level.enemies.length);
    this.world.scene.add(this.fight.group);
  }

  render(renderer: THREE.WebGLRenderer, frame: AscentFrame): void {
    renderer.getSize(this.size);
    this.camera.aspect = this.size.x / Math.max(1, this.size.y);
    this.camera.position.set(frame.cameraX, frame.cameraY, gameConfig.ascent.camera.distance);
    this.camera.updateProjectionMatrix();

    this.world.update(frame);
    // The model stands on the bottom of the robot's box.
    this.robot.root.position.set(frame.robotX, frame.robotY - gameConfig.ascent.halfHeight, 0);
    this.robot.apply(frame.pose, frame.facing, frame.thrust);
    this.robot.root.visible = !frame.blink;
    this.fight.update(frame);

    // The renderer is shared with the ship view: hand its clear colour back.
    renderer.getClearColor(this.shipClear);
    const shipAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.world.water, 1);
    renderer.clear();
    renderer.render(this.world.scene, this.camera);
    renderer.setClearColor(this.shipClear, shipAlpha);
  }

  dispose(): void {
    disposeObject3D(this.world.scene);
    this.world.scene.clear();
  }
}
