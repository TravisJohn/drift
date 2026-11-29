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

// A wide flat floor (row 0) with open water above it.
const flat = parseAscentLevel([
  '..........E.........',
  ...Array.from({ length: 14 }, () => '....................'),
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

/** Jump and keep holding until the robot lands again; returns the peak feet height. */
function fullJump(robot: RobotController, input: RobotInput = { move: 0, jump: true }): number {
  let peak = robot.feet;
  robot.step(DT, input);
  for (let i = 0; i < 600 && !robot.grounded; i += 1) {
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

describe('RobotController - jumping', () => {
  it('rises a little over three tiles on a held jump, so a 3-row step is reachable', () => {
    const robot = standing();
    robot.battery = 0; // no float, a plain jump
    const rise = fullJump(robot) - 1;
    expect(rise).toBeGreaterThan(3.1);
    expect(rise).toBeLessThan(3.6);
  });

  it('makes a smaller hop when jump is tapped (released while rising)', () => {
    const tapped = standing();
    tapped.step(DT, { move: 0, jump: true });
    let peak = tapped.feet;
    for (let i = 0; i < 200 && !(tapped.grounded && i > 0); i += 1) {
      tapped.step(DT, IDLE);
      peak = Math.max(peak, tapped.feet);
    }
    expect(peak - 1).toBeLessThan(1.5);
  });

  it('cannot jump again in mid-water', () => {
    const robot = standing();
    robot.battery = 0;
    robot.step(DT, { move: 0, jump: true });
    hold(robot, IDLE, 10);
    const events = hold(robot, { move: 0, jump: true }, 1);
    expect(events.some((e) => e.type === 'jumped')).toBe(false);
  });

  it('remembers a press made just before landing (jump buffer)', () => {
    const robot = standing();
    robot.battery = 0;
    robot.placeAt(10.5, 1.15); // a few frames above the floor
    robot.grounded = false;
    robot.step(DT, { move: 0, jump: true });
    const events = hold(robot, { move: 0, jump: true }, 10);
    expect(events.map((e) => e.type)).toContain('jumped');
  });

  it('still jumps a moment after walking off a ledge (coyote time), but not long after', () => {
    const ledge = parseAscentLevel(['E.......', '........', '........', '.S......', '###.....']);
    const late = new RobotController(ledge, 2.6, 1);
    late.battery = 0;
    hold(late, { move: 1, jump: false }, 30); // well past the edge at x = 3
    expect(hold(late, { move: 1, jump: true }, 1).some((e) => e.type === 'jumped')).toBe(false);

    const quick = new RobotController(ledge, 2.6, 1);
    quick.battery = 0;
    let steps = 0;
    while (quick.grounded && steps < 60) {
      quick.step(DT, { move: 1, jump: false });
      steps += 1;
    }
    expect(quick.grounded).toBe(false);
    expect(hold(quick, { move: 1, jump: true }, 1).some((e) => e.type === 'jumped')).toBe(true);
  });

  it('reports the drop from the peak when it lands', () => {
    const robot = standing();
    robot.battery = 0;
    robot.step(DT, { move: 0, jump: true });
    const events = hold(robot, { move: 0, jump: true }, 200);
    const landed = events.find((e) => e.type === 'landed');
    expect(landed).toBeDefined();
    expect(landed?.type === 'landed' && landed.drop).toBeGreaterThan(3);
  });
});

describe('RobotController - float and battery', () => {
  it('slows a fall to the float speed while jump is held, and drains the battery', () => {
    const robot = standing();
    robot.placeAt(10.5, 14);
    robot.grounded = false;
    const events = hold(robot, { move: 0, jump: true }, 60);
    expect(events.map((e) => e.type)).toContain('floatStarted');
    expect(robot.floating).toBe(true);
    expect(robot.vy).toBeCloseTo(-cfg.float.fallSpeed, 2);
    expect(robot.battery).toBeCloseTo(1 - cfg.float.drainPerSecond, 2);
  });

  it('falls at full speed without the jump key held', () => {
    const robot = standing();
    robot.placeAt(10.5, 14);
    robot.grounded = false;
    hold(robot, IDLE, 30);
    expect(robot.floating).toBe(false);
    expect(robot.vy).toBeLessThan(-cfg.float.fallSpeed * 3);
  });

  it('stops floating when the battery runs out, and says so', () => {
    const robot = standing();
    robot.placeAt(10.5, 14);
    robot.grounded = false;
    robot.battery = 0.05;
    const events = hold(robot, { move: 0, jump: true }, 30);
    const types = events.map((e) => e.type);
    expect(types).toContain('batteryEmpty');
    expect(types).toContain('floatStopped');
    expect(robot.floating).toBe(false);
    expect(robot.battery).toBe(0);
  });

  it('carries the robot much further across than a plain jump', () => {
    const plain = standing();
    plain.battery = 0;
    fullJump(plain, { move: 1, jump: true });
    const plainReach = plain.body.x - 10.5;

    const raised = parseAscentLevel([
      'E...................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '.S..................................',
      '##..................................',
      '....................................',
      '....................................',
      '....................................',
      '####################################',
    ]);
    const floater = new RobotController(raised, 1.5, 5);
    fullJump(floater, { move: 1, jump: true });
    expect(floater.body.x - 1.5).toBeGreaterThan(plainReach * 2);
  });

  it('recharges the battery while standing', () => {
    const robot = standing();
    robot.battery = 0.2;
    hold(robot, IDLE, 60);
    expect(robot.battery).toBe(1);
  });
});
