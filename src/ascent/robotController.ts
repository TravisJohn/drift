/**
 * RobotController - how the diving robot moves underwater: run, jump,
 * swim strokes, sinking. Pure TypeScript; one `step` is one fixed step.
 *
 * - Jump: pressing Space on a platform jumps (free). A press is remembered
 *   for a moment (jump buffer), and a jump is still allowed a moment after
 *   walking off a ledge (coyote time).
 * - Swim: each tap of Space in open water is one stroke upward. There are
 *   only a few strokes per charge, and they refill only while standing, so
 *   the climb is a search for the next platform. Taps very close together
 *   count once, so a double tap never wastes a stroke.
 * - Sink: with no stroke, the water's weak pull draws the robot slowly
 *   down to a low top speed. Holding Space does nothing extra.
 * - Aim: while aiming the extractor the robot sinks extra slowly, never
 *   stopping, and drifts at a fraction of its speed, so a shot must lead.
 */
import { gameConfig } from '../config/gameConfig';
import type { Widen } from '../config/widen';
import type { AscentLevel } from './ascentLevel';
import { type Body, moveBody } from './tilePhysics';

export interface RobotInput {
  /** -1 left .. 1 right. */
  readonly move: number;
  /** Is the Space key held? Taps are found by comparing steps. */
  readonly jump: boolean;
  /** Aiming the extractor: sink extra slowly and drift slowly (the fight). */
  readonly aiming?: boolean;
}

export type RobotEvent =
  | { readonly type: 'jumped' }
  /** `left`: strokes remaining after this one. */
  | { readonly type: 'stroke'; readonly left: number }
  /** The last stroke of the charge was just used. */
  | { readonly type: 'strokesEmpty' }
  /** `drop`: tiles from the highest point since leaving the ground. */
  | { readonly type: 'landed'; readonly drop: number };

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
  /** Swim strokes left in this charge. */
  strokes: number;
  /** Seconds since the last stroke (Infinity before any): drives the thruster glow. */
  sinceStroke = Infinity;
  /** Which way the robot last moved: 1 right, -1 left. */
  facing: 1 | -1 = 1;
  private coyote = 0;
  private buffer = 0;
  private cooldown = 0;
  private refill = 0;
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
    this.strokes = cfg.swim.strokes;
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
    this.coyote = 0;
    this.buffer = 0;
    this.cooldown = 0;
    this.airPeak = feetY;
  }

  step(dt: number, input: RobotInput): RobotEvent[] {
    const cfg = this.cfg;
    const events: RobotEvent[] = [];
    const pressed = input.jump && !this.jumpWasHeld;
    this.jumpWasHeld = input.jump;
    this.coyote = this.grounded ? cfg.coyoteSeconds : Math.max(0, this.coyote - dt);
    this.buffer = Math.max(0, this.buffer - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.sinceStroke += dt;

    const move = Math.max(-1, Math.min(1, input.move));
    if (move !== 0) this.facing = move > 0 ? 1 : -1;
    const { fight } = cfg;
    const aiming = input.aiming === true;
    const accel = this.grounded ? cfg.groundAccel : cfg.airAccel;
    const speed = cfg.runSpeed * (aiming ? fight.aimMoveScale : 1);
    this.vx = approach(this.vx, move * speed, accel * dt);

    if (pressed) this.onPress(events);
    if (this.buffer > 0 && this.coyote > 0) this.jump(events);

    // The water's pull: slow to start, and capped at a gentle sink (gentler
    // still while aiming; a faster sink eases down to it, not stopping dead).
    const sinkCap = aiming ? fight.aimSinkSpeed : cfg.sinkSpeed;
    if (this.vy < -sinkCap) {
      this.vy += (-sinkCap - this.vy) * Math.min(1, fight.aimSettleRate * dt);
    } else {
      this.vy = Math.max(this.vy - cfg.gravity * dt, -sinkCap);
    }

    const result = moveBody(this.level, this.body, this.vx * dt, this.vy * dt);
    if (result.hitWall) this.vx = 0;
    if (result.hitCeiling && this.vy > 0) this.vy = 0;
    const wasGrounded = this.grounded;
    this.grounded = result.landed;

    if (this.grounded) {
      this.vy = 0;
      if (!wasGrounded) events.push({ type: 'landed', drop: this.airPeak - this.feet });
      this.airPeak = this.feet;
      this.refillStrokes(dt);
    } else {
      this.refill = 0;
      this.airPeak = Math.max(this.airPeak, this.feet);
    }
    return events;
  }

  /** Knocked by something (an enemy bump): thrown off whatever it stood on. */
  knock(vx: number, vy: number): void {
    this.vx = vx;
    this.vy = vy;
    this.grounded = false;
    this.coyote = 0;
  }

  /** Lose a stroke to a bump (none to lose is fine). */
  spendStroke(): void {
    this.strokes = Math.max(0, this.strokes - 1);
  }

  /** A full charge at once: the reward for extracting an enemy's energy. */
  refillAll(): void {
    this.strokes = this.cfg.swim.strokes;
    this.refill = 0;
  }

  /** A tap of Space: jump if standing (or just stepped off), else swim. */
  private onPress(events: RobotEvent[]): void {
    if (this.coyote > 0) {
      this.jump(events);
      return;
    }
    if (this.cooldown > 0) return;
    if (this.strokes > 0) {
      this.stroke(events);
      return;
    }
    // Out of strokes: remember the press in case a platform is just below.
    this.buffer = this.cfg.jumpBufferSeconds;
  }

  private jump(events: RobotEvent[]): void {
    this.vy = this.cfg.jumpSpeed;
    this.buffer = 0;
    this.coyote = 0;
    // A tap right after the jump should not be spent as a stroke.
    this.cooldown = this.cfg.swim.strokeCooldown;
    this.grounded = false;
    events.push({ type: 'jumped' });
  }

  private stroke(events: RobotEvent[]): void {
    const { strokeSpeed, maxRiseSpeed, strokeCooldown } = this.cfg.swim;
    // A stroke lifts from where the robot is: it cancels a sink outright and
    // adds to a rise, up to the fastest a swimmer can go.
    this.vy = Math.min(maxRiseSpeed, Math.max(this.vy, 0) + strokeSpeed);
    this.strokes -= 1;
    this.cooldown = strokeCooldown;
    this.sinceStroke = 0;
    events.push({ type: 'stroke', left: this.strokes });
    if (this.strokes === 0) events.push({ type: 'strokesEmpty' });
  }

  private refillStrokes(dt: number): void {
    const { strokes, refillSeconds } = this.cfg.swim;
    if (this.strokes >= strokes) {
      this.refill = 0;
      return;
    }
    this.refill += dt;
    while (this.refill >= refillSeconds && this.strokes < strokes) {
      this.refill -= refillSeconds;
      this.strokes += 1;
    }
  }
}
