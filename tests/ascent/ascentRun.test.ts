import { describe, expect, it } from 'vitest';
import { parseAscentLevel } from '../../src/ascent/ascentLevel';
import { type AscentEvent, AscentRun, getHadalLevel } from '../../src/ascent/ascentRun';
import type { RobotInput } from '../../src/ascent/robotController';
import { gameConfig } from '../../src/config/gameConfig';

const DT = 1 / 60;
const IDLE: RobotInput = { move: 0, jump: false };

// A small climb: start on the floor, a checkpoint shelf on the right (row 6),
// open water to the left of it for falling, and the surface on top.
const small = parseAscentLevel([
  'EEEEEEEEEE', // 12
  '..........', // 11
  '..........', // 10
  '..........', // 9
  '..........', // 8
  '..........', // 7
  '.......C..', // 6
  '......####', // 5
  '..........', // 4
  '..........', // 3
  '..........', // 2
  '.S........', // 1
  '##########', // 0
]);

function run(steps: number, r: AscentRun, input: RobotInput = IDLE): AscentEvent[] {
  const events: AscentEvent[] = [];
  for (let i = 0; i < steps; i += 1) events.push(...r.step(DT, input));
  return events;
}

describe('AscentRun', () => {
  it('starts climbing, standing at the start, with checkpoint 0 and the full depth below the surface', () => {
    const r = new AscentRun(small);
    expect(r.mode).toBe('climbing');
    expect(r.checkpoint.index).toBe(0);
    expect(r.robot.feet).toBe(1);
    expect(r.robot.body.x).toBe(1.5);
    expect(r.depth).toBe(12);
  });

  it('marks a checkpoint the first time the robot passes it, and only moves forward', () => {
    const r = new AscentRun(small);
    r.robot.placeAt(7.5, 6);
    const events = run(1, r);
    expect(events).toContainEqual({ type: 'checkpoint', index: 1 });
    expect(r.checkpoint.index).toBe(1);
    // Walking back over the start marker does not move progress back.
    r.robot.placeAt(1.5, 1);
    expect(run(1, r).some((e) => e.type === 'checkpoint')).toBe(false);
  });

  it('catches a long fall below the last checkpoint and winches the robot back to it', () => {
    const r = new AscentRun(small);
    r.robot.placeAt(7.5, 6);
    run(1, r); // checkpoint 1, feet at 6
    r.robot.placeAt(3.5, 6.5); // over open water, left of the shelf
    r.robot.grounded = false;
    const events = run(120, r);
    expect(events).toContainEqual({ type: 'caught', checkpoint: 1 });
    expect(r.robot.body.x).toBe(7.5);
    expect(r.robot.feet).toBeCloseTo(6, 6);
  });

  it('lets a fall from the start simply land: no tether below checkpoint 0 ground', () => {
    const r = new AscentRun(small);
    r.robot.placeAt(4.5, 2.9);
    r.robot.grounded = false;
    const events = run(60, r);
    expect(events.some((e) => e.type === 'caught')).toBe(false);
    expect(r.robot.grounded).toBe(true);
  });

  it('reports a fall when a landing is far below the peak', () => {
    const tall = parseAscentLevel([
      'E.....',
      ...Array.from({ length: 8 }, () => '......'),
      '.C....',
      '.#....',
      '......',
      '......',
      '......',
      '......',
      '......',
      'S.....',
      '######',
    ]);
    const r = new AscentRun(tall, { ...gameConfig.ascent, tetherCatchTiles: 100 });
    r.robot.placeAt(3.5, 7);
    r.robot.grounded = false;
    const events = run(400, r); // underwater sinking is slow
    const fell = events.find((e) => e.type === 'fell');
    expect(fell).toBeDefined();
    expect(fell?.type === 'fell' && fell.tiles).toBeCloseTo(6, 1);
  });

  it('surfaces when the robot reaches the exit, then stops the clock and ignores input', () => {
    const r = new AscentRun(small);
    r.robot.placeAt(4.5, 11.5);
    r.robot.grounded = false;
    const events = run(1, r, { move: 0, jump: false });
    // Not yet in the exit row: give it a jump into it.
    r.robot.placeAt(4.5, 10);
    const more = run(30, r, { move: 0, jump: true });
    const surfaced = [...events, ...more].find((e) => e.type === 'surfaced');
    expect(surfaced).toBeDefined();
    expect(r.mode).toBe('surfaced');
    const time = r.time;
    expect(run(10, r, { move: 1, jump: true })).toEqual([]);
    expect(r.time).toBe(time);
  });

  it('recalls to the last checkpoint on request, but not once surfaced', () => {
    const r = new AscentRun(small);
    r.robot.placeAt(5.5, 1);
    expect(r.recall()).toEqual([{ type: 'recalled', checkpoint: 0 }]);
    expect(r.robot.body.x).toBe(1.5);
    r.mode = 'surfaced';
    expect(r.recall()).toEqual([]);
  });

  it('refuses a level whose checkpoint floats over open water, at construction', () => {
    const bad = parseAscentLevel(['E...', '..C.', '....', '.S..', '####']);
    expect(() => new AscentRun(bad)).toThrow(/nothing to stand on/);
  });

  it('builds the real Hadal climb', () => {
    const r = new AscentRun(getHadalLevel());
    expect(r.checkpoint.index).toBe(0);
    expect(r.level.checkpoints.length).toBeGreaterThanOrEqual(4);
  });
});
