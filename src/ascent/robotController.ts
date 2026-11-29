/**
 * RobotController - how the diving robot moves: run, jump, float, battery.
 * Pure TypeScript; one call to `step` is one fixed simulation step.
 *
 * - Jump: a press is remembered for a moment (jump buffer), and a jump is
 *   still allowed a moment after walking off a ledge (coyote time).
 *   Letting go while rising cuts the jump short, so taps make small hops.
 * - Float: holding jump while falling slows the fall to a gentle drift,
 *   which carries the robot across wide gaps. It drains the battery;
 *   standing on anything recharges it.
 */
import { gameConfig } from '../config/gameConfig';
import type { Widen } from '../config/widen';
import type { AscentLevel } from './ascentLevel';
import { type Body, moveBody } from './tilePhysics';

export interface RobotInput {
  /** -1 left .. 1 right. */
  readonly move: number;
  /** Is the jump key held? Presses and releases are found by comparing steps. */
  readonly jump: boolean;
}

export type RobotEvent =
  | { readonly type: 'jumped' }
  /** `drop`: tiles from the highest point since leaving the ground. */
  | { readonly type: 'landed'; readonly drop: number }
  | { readonly type: 'floatStarted' }
  | { readonly type: 'floatStopped' }
  | { readonly type: 'batteryEmpty' };

/** The climb's tuning (gameConfig.ascent), loosened so tests can pass their own. */
export type AscentTuning = Widen<typeof gameConfig.ascent>;

/** Move `value` toward `target` by at most `step`. */
function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(value + step, target) : Math.max(value - step, target);
}

export class RobotController {
  readonly body: Body;
  vx = 0;
  vy = 0;
  grounded = false;
  floating = false;
  /** 0..1. */
  battery = 1;
  /** Which way the robot last moved: 1 right, -1 left. */
  facing: 1 | -1 = 1;
  private coyote = 0;
  private buffer = 0;
  private jumpWasHeld = false;
  /** Highest feet height since the robot last stood on something. */
  private airPeak: number;

  constructor(
    private readonly level: AscentLevel,
    feetX: number,
    feetY: number,
    private readonly cfg: AscentTuning = gameConfig.ascent,
  ) {
    this.body = { x: feetX, y: 0, halfWidth: cfg.halfWidth, halfHeight: cfg.halfHeight };
    this.airPeak = feetY;
    this.placeAt(feetX, feetY);
  }

  /** Height of the robot's feet. */
  get feet(): number {
    return this.body.y - this.body.halfHeight;
  }

  /** Put the robot down, standing still, with its feet at (x, feetY). */
  placeAt(x: number, feetY: number): void {
    this.body.x = x;
    this.body.y = feetY + this.body.halfHeight;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.floating = false;
    this.coyote = 0;
    this.buffer = 0;
    this.airPeak = feetY;
  }

  step(dt: number, input: RobotInput): RobotEvent[] {
    const cfg = this.cfg;
    const events: RobotEvent[] = [];
    const pressed = input.jump && !this.jumpWasHeld;
    const released = !input.jump && this.jumpWasHeld;
    this.jumpWasHeld = input.jump;
    this.buffer = pressed ? cfg.jumpBufferSeconds : Math.max(0, this.buffer - dt);
    this.coyote = this.grounded ? cfg.coyoteSeconds : Math.max(0, this.coyote - dt);

    const move = Math.max(-1, Math.min(1, input.move));
    if (move !== 0) this.facing = move > 0 ? 1 : -1;
    const accel = this.grounded ? cfg.groundAccel : cfg.airAccel;
    this.vx = approach(this.vx, move * cfg.runSpeed, accel * dt);

    if (this.buffer > 0 && this.coyote > 0) {
      this.vy = cfg.jumpSpeed;
      this.buffer = 0;
      this.coyote = 0;
      this.grounded = false;
      events.push({ type: 'jumped' });
    } else if (released && this.vy > 0) {
      this.vy *= cfg.jumpCut;
    }

    this.updateFloat(dt, input.jump, events);
    if (!this.floating) this.vy = Math.max(this.vy - cfg.gravity * dt, -cfg.maxFallSpeed);

    const result = moveBody(this.level, this.body, this.vx * dt, this.vy * dt);
    if (result.hitWall) this.vx = 0;
    if (result.hitCeiling && this.vy > 0) this.vy = 0;
    const wasGrounded = this.grounded;
    this.grounded = result.landed;

    if (this.grounded) {
      this.vy = 0;
      if (!wasGrounded) events.push({ type: 'landed', drop: this.airPeak - this.feet });
      this.airPeak = this.feet;
      this.battery = Math.min(1, this.battery + cfg.float.rechargePerSecond * dt);
      this.setFloating(false, events);
    } else {
      this.airPeak = Math.max(this.airPeak, this.feet);
    }
    return events;
  }

  private updateFloat(dt: number, jumpHeld: boolean, events: RobotEvent[]): void {
    const { float } = this.cfg;
    const wants = !this.grounded && jumpHeld && this.vy <= 0 && this.battery > 0;
    this.setFloating(wants, events);
    if (!wants) return;
    // Floating replaces gravity: sink at up to the float speed, and ease a
    // fast fall down to it rather than stopping dead.
    if (this.vy > -float.fallSpeed) {
      this.vy = Math.max(this.vy - this.cfg.gravity * dt, -float.fallSpeed);
    } else {
      this.vy += (-float.fallSpeed - this.vy) * Math.min(1, float.grip * dt);
    }
    this.battery = Math.max(0, this.battery - float.drainPerSecond * dt);
    if (this.battery === 0) {
      events.push({ type: 'batteryEmpty' });
      this.setFloating(false, events);
    }
  }

  private setFloating(on: boolean, events: RobotEvent[]): void {
    if (on === this.floating) return;
    this.floating = on;
    events.push({ type: on ? 'floatStarted' : 'floatStopped' });
  }
}
