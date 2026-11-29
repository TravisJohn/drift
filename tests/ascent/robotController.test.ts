import { describe, expect, it } from 'vitest';
import { parseAscentLevel } from '../../src/ascent/ascentLevel';
import {
  type RobotEvent,
  type RobotInput,
  RobotController,
} from '../../src/ascent/robotController';
import { gameConfig } from '../../src/config/gameConfig';

const cfg = gameConfig.ascent;
const DT = 1 / 60;
const IDLE: RobotInput = { move: 0, jump: false };
const SPACE: RobotInput = { move: 0, jump: true };

// A wide flat floor (row 0) with deep open water above it.
const flat = parseAscentLevel([
  '..........E.........',
  ...Array.from({ length: 30 }, () => '....................'),
  '..........S.........',
  '####################',
]);

function standing(): RobotController {
  return new RobotController(flat, 10.5, 1);
}

/** Run steps with one input, collecting every event. */
function hold(robot: RobotController, input: RobotInput, steps: number): RobotEvent[] {
  const events: RobotEvent[] = [];
  for (let i = 0; i < steps; i += 1) events.push(...robot.step(DT, input));
  return events;
}

/** One tap of Space: pressed for a step, then released for a step. */
function tap(robot: RobotController, move = 0): RobotEvent[] {
  return [...robot.step(DT, { move, jump: true }), ...robot.step(DT, { move, jump: false })];
}

/** Put the robot in open water, still, with no ground under it this step. */
function inWater(feet: number): RobotController {
  const robot = standing();
  robot.placeAt(10.5, feet);
  robot.grounded = false;
  return robot;
}

/** Highest feet height until the robot lands (or a time limit). */
function peakUntilLanded(robot: RobotController, input: RobotInput = IDLE): number {
  let peak = robot.feet;
  for (let i = 0; i < 1200 && !(robot.grounded && i > 0); i += 1) {
    robot.step(DT, input);
    peak = Math.max(peak, robot.feet);
  }
  return peak;
}

describe('RobotController - standing and running', () => {
  it('stays put on the floor with no input', () => {
    const robot = standing();
    hold(robot, IDLE, 60);
    expect(robot.grounded).toBe(true);
    expect(robot.feet).toBeCloseTo(1, 9);
    expect(robot.body.x).toBeCloseTo(10.5, 9);
  });

  it('accelerates to run speed rather than starting at it, and faces its direction', () => {
    const robot = standing();
    robot.step(DT, { move: -1, jump: false });
    expect(robot.vx).toBeLessThan(0);
    expect(Math.abs(robot.vx)).toBeLessThan(cfg.runSpeed);
    hold(robot, { move: -1, jump: false }, 30);
    expect(robot.vx).toBeCloseTo(-cfg.runSpeed, 9);
    expect(robot.facing).toBe(-1);
  });
});

describe('RobotController - jumping off a platform', () => {
  it('jumps about three tiles, and the jump costs no strokes', () => {
    const robot = standing();
    const events = tap(robot);
    expect(events.map((e) => e.type)).toContain('jumped');
    expect(robot.strokes).toBe(cfg.swim.strokes);
    const rise = peakUntilLanded(robot) - 1;
    expect(rise).toBeGreaterThan(2.9);
    expect(rise).toBeLessThan(3.4);
  });

  it('remembers a press made just before landing when out of strokes (jump buffer)', () => {
    const robot = inWater(1.05);
    robot.strokes = 0;
    robot.vy = -cfg.sinkSpeed;
    const events = [...tap(robot), ...hold(robot, IDLE, 10)];
    expect(events.map((e) => e.type)).toContain('jumped');
  });

  it('still jumps a moment after walking off a ledge (coyote time)', () => {
    const ledge = parseAscentLevel(['E.......', '........', '........', '.S......', '###.....']);
    const quick = new RobotController(ledge, 2.6, 1);
    let steps = 0;
    while (quick.grounded && steps < 60) {
      quick.step(DT, { move: 1, jump: false });
      steps += 1;
    }
    expect(quick.grounded).toBe(false);
    const events = tap(quick, 1);
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['jumped']));
    expect(quick.strokes).toBe(cfg.swim.strokes);
  });
});

describe('RobotController - sinking underwater', () => {
  it('sinks slowly with no input, never faster than the sink speed', () => {
    const robot = inWater(25);
    hold(robot, IDLE, 120);
    expect(robot.vy).toBeCloseTo(-cfg.sinkSpeed, 9);
    // Two seconds of sinking covers only a few tiles.
    expect(25 - robot.feet).toBeLessThan(cfg.sinkSpeed * 2);
  });

  it('gives holding Space no effect beyond the first tap', () => {
    const held = inWater(25);
    const tapped = inWater(25);
    hold(held, SPACE, 90);
    tap(tapped);
    hold(tapped, IDLE, 88);
    expect(held.strokes).toBe(cfg.swim.strokes - 1);
    expect(held.feet).toBeCloseTo(tapped.feet, 9);
  });
});

describe('RobotController - swim strokes', () => {
  it('turns a tap in open water into an upward stroke that uses one stroke', () => {
    const robot = inWater(20);
    hold(robot, IDLE, 30); // sinking
    const events = tap(robot);
    expect(events).toContainEqual({ type: 'stroke', left: cfg.swim.strokes - 1 });
    expect(robot.vy).toBeGreaterThan(0);
    expect(robot.sinceStroke).toBeLessThan(0.05);
  });

  it('lifts about two tiles per well-timed stroke', () => {
    const robot = inWater(20);
    tap(robot);
    const peak = peakUntilLanded(robot) - 20;
    expect(peak).toBeGreaterThan(1.8);
    expect(peak).toBeLessThan(2.4);
  });

  it('counts a double tap as one stroke', () => {
    const robot = inWater(20);
    tap(robot);
    tap(robot);
    expect(robot.strokes).toBe(cfg.swim.strokes - 1);
  });

  it('runs out after the charge is spent, and says so on the last stroke', () => {
    const robot = inWater(20);
    const events: RobotEvent[] = [];
    for (let i = 0; i < cfg.swim.strokes + 2; i += 1) {
      events.push(...tap(robot));
      events.push(...hold(robot, IDLE, 20));
    }
    expect(events.filter((e) => e.type === 'stroke')).toHaveLength(cfg.swim.strokes);
    expect(events.filter((e) => e.type === 'strokesEmpty')).toHaveLength(1);
    expect(robot.strokes).toBe(0);
  });

  it('climbs about thirteen tiles on a jump plus a full charge', () => {
    const robot = standing();
    tap(robot);
    let peak = robot.feet;
    // Tap again each time the rise has slowed to a stop.
    for (let i = 0; i < 1200; i += 1) {
      const atTop = robot.vy <= 0 && !robot.grounded;
      robot.step(DT, { move: 0, jump: atTop && robot.strokes > 0 && i % 2 === 0 });
      peak = Math.max(peak, robot.feet);
      if (robot.grounded && i > 10) break;
    }
    const rise = peak - 1;
    expect(rise).toBeGreaterThan(12);
    expect(rise).toBeLessThan(14);
  });

  it('refills strokes while standing, one at a time, and not in open water', () => {
    const robot = standing();
    robot.strokes = 0;
    hold(robot, IDLE, 9); // 0.15 s: one stroke back, not all
    expect(robot.strokes).toBeGreaterThan(0);
    expect(robot.strokes).toBeLessThan(cfg.swim.strokes);
    hold(robot, IDLE, 60);
    expect(robot.strokes).toBe(cfg.swim.strokes);

    const swimmer = inWater(20);
    swimmer.strokes = 1;
    hold(swimmer, IDLE, 60);
    expect(swimmer.strokes).toBe(1);
  });

  it('reports the drop from the peak when it lands', () => {
    const robot = inWater(10);
    tap(robot);
    const events = hold(robot, IDLE, 600);
    const landed = events.find((e) => e.type === 'landed');
    expect(landed?.type === 'landed' && landed.drop).toBeGreaterThan(10);
  });
});

describe('RobotController - aiming the extractor', () => {
  const fight = cfg.fight;
  const AIM: RobotInput = { move: 0, jump: false, aiming: true };

  it('sinks extra slowly while aiming, but never comes to a stop', () => {
    const robot = inWater(25);
    hold(robot, AIM, 120);
    expect(robot.vy).toBeCloseTo(-fight.aimSinkSpeed, 6);
    expect(robot.feet).toBeLessThan(25);
  });

  it('eases a normal sink down to the aiming sink instead of stopping dead', () => {
    const robot = inWater(25);
    hold(robot, IDLE, 120); // full sinking speed
    robot.step(DT, AIM);
    expect(robot.vy).toBeLessThan(-fight.aimSinkSpeed);
    expect(robot.vy).toBeGreaterThan(-cfg.sinkSpeed);
    hold(robot, AIM, 60);
    expect(robot.vy).toBeCloseTo(-fight.aimSinkSpeed, 3);
  });

  it('drifts sideways at only a share of run speed while aiming', () => {
    const robot = standing();
    hold(robot, { move: 1, jump: false, aiming: true }, 60);
    expect(robot.vx).toBeCloseTo(cfg.runSpeed * fight.aimMoveScale, 9);
  });

  it('still swims on a tap while aiming', () => {
    const robot = inWater(25);
    robot.step(DT, AIM);
    robot.step(DT, { move: 0, jump: true, aiming: true });
    expect(robot.vy).toBeGreaterThan(0);
    expect(robot.strokes).toBe(cfg.swim.strokes - 1);
  });

  it('sinks slower than before in general: at most 1.5 tiles a second', () => {
    expect(cfg.sinkSpeed).toBeLessThanOrEqual(1.5);
    expect(fight.aimSinkSpeed).toBeLessThan(cfg.sinkSpeed);
    expect(fight.aimSinkSpeed).toBeGreaterThan(0);
  });
});

describe('RobotController - knocks, lost strokes, refills', () => {
  it('is thrown off a platform by a knock', () => {
    const robot = standing();
    robot.knock(-5, 3);
    robot.step(DT, IDLE);
    expect(robot.grounded).toBe(false);
    expect(robot.body.x).toBeLessThan(10.5);
    expect(robot.vy).toBeGreaterThan(0);
  });

  it('loses one stroke at a time, never below zero', () => {
    const robot = standing();
    robot.spendStroke();
    expect(robot.strokes).toBe(cfg.swim.strokes - 1);
    robot.strokes = 0;
    robot.spendStroke();
    expect(robot.strokes).toBe(0);
  });

  it('refills every stroke at once, even in open water', () => {
    const robot = inWater(25);
    robot.strokes = 0;
    robot.refillAll();
    expect(robot.strokes).toBe(cfg.swim.strokes);
  });
});
