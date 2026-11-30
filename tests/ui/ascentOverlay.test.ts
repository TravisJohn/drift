import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import type { AscentFrame } from '../../src/ascent/ascentRenderer';
import { standingSpot } from '../../src/ascent/ascentLevel';
import {
  AscentOverlay,
  type AscentCallbacks,
  formatClimbTime,
  thrustGlow,
} from '../../src/ui/ascentOverlay';

const DT = 1 / 60;

function press(code: string, options: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { code, cancelable: true, ...options });
  document.dispatchEvent(event);
  return event;
}

function release(code: string): void {
  document.dispatchEvent(new KeyboardEvent('keyup', { code }));
}

const RIGHT_BUTTON = 2;
const LEFT_BUTTON = 0;

/** A mouse button going down on the overlay at a screen point (CSS pixels). */
function mouseDown(button: number, x = 800, y = 450): MouseEvent {
  const root = document.getElementById('ascent');
  if (!root) throw new Error('overlay closed');
  const event = new MouseEvent('mousedown', {
    button,
    clientX: x,
    clientY: y,
    bubbles: true,
    cancelable: true,
  });
  root.dispatchEvent(event);
  return event;
}

function mouseUp(button: number): void {
  window.dispatchEvent(new MouseEvent('mouseup', { button }));
}

function mouseMove(x: number, y: number): void {
  document
    .getElementById('ascent')
    ?.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
}

describe('AscentOverlay', () => {
  let overlay: AscentOverlay;
  let onEnd: ReturnType<typeof vi.fn<AscentCallbacks['onEnd']>>;
  let frames: AscentFrame[];
  let disposed: number;

  beforeEach(() => {
    frames = [];
    disposed = 0;
    // No WebGL in jsdom: a drawer that records what it was asked to draw.
    overlay = new AscentOverlay({
      makeDrawer: () => ({
        render: (_renderer, frame) => frames.push(frame),
        dispose: () => {
          disposed += 1;
        },
      }),
      viewSize: () => ({ width: 1600, height: 900 }),
    });
    onEnd = vi.fn<AscentCallbacks['onEnd']>();
    overlay.open({ onEnd });
  });

  afterEach(() => overlay.close());

  const run = () => {
    const state = overlay.state;
    if (!state) throw new Error('overlay closed');
    return state;
  };

  it('opens the HUD with the start depth, every stroke ready and marker 0', () => {
    const root = document.getElementById('ascent');
    expect(root).not.toBeNull();
    expect(root?.querySelector('.depth')?.textContent).toMatch(/ m$/);
    expect(root?.querySelector('.strokes')?.getAttribute('aria-valuenow')).toBe('5');
    expect(root?.querySelectorAll('.strokes i.spent')).toHaveLength(0);
    expect(root?.querySelector('.marker')?.textContent).toMatch(/^Marker 0 \/ \d+$/);
  });

  it('moves the robot with the keys it owns, and lets go when the key comes up', () => {
    const x0 = run().robot.body.x;
    press('KeyD');
    for (let i = 0; i < 20; i += 1) overlay.update(DT);
    expect(run().robot.body.x).toBeGreaterThan(x0);
    release('KeyD');
    for (let i = 0; i < 30; i += 1) overlay.update(DT);
    expect(run().robot.vx).toBe(0);
  });

  it('swallows Space so the page does not scroll, and jumps on it', () => {
    const event = press('Space');
    expect(event.defaultPrevented).toBe(true);
    overlay.update(DT);
    expect(run().robot.vy).toBeGreaterThan(0);
  });

  it('never loses a quick tap: down and up between two steps still swims', () => {
    const r = run();
    r.robot.placeAt(10.5, 60);
    r.robot.grounded = false;
    overlay.update(DT);
    press('Space');
    release('Space'); // both before the next step, as when frames drop
    overlay.update(DT);
    expect(r.robot.strokes).toBe(4);
    expect(r.robot.vy).toBeGreaterThan(0);
    // The tap is used once, not again on the following steps.
    for (let i = 0; i < 30; i += 1) overlay.update(DT);
    expect(r.robot.strokes).toBe(4);
  });

  it('aims while the right button is held: the arc points at the pointer, and the sink slows', () => {
    const r = run();
    r.robot.placeAt(10.5, 60);
    r.robot.grounded = false;
    mouseMove(1600, 450); // far right of the screen, level with the camera
    mouseDown(RIGHT_BUTTON, 1600, 450);
    for (let i = 0; i < 90; i += 1) overlay.update(DT);
    overlay.render({} as THREE.WebGLRenderer, 1);
    const frame = frames.at(-1);
    expect(frame?.aim?.x).toBeGreaterThan(0.5);
    expect(r.robot.vy).toBeCloseTo(-0.5, 2);
    mouseUp(RIGHT_BUTTON);
    overlay.update(DT);
    overlay.render({} as THREE.WebGLRenderer, 1);
    expect(frames.at(-1)?.aim).toBeNull();
  });

  it('fires the extractor on a left click while aiming, and not without aiming', () => {
    const r = run();
    mouseDown(LEFT_BUTTON);
    overlay.update(DT);
    expect(r.extractor.bolt).toBeNull();
    mouseDown(RIGHT_BUTTON);
    mouseDown(LEFT_BUTTON); // a chorded click: right is still held
    overlay.update(DT);
    expect(r.extractor.bolt).not.toBeNull();
  });

  it('keeps the browser menu away from a right click', () => {
    const root = document.getElementById('ascent');
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    root?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('stops aiming on pause, so the robot is not left aiming on resume', () => {
    mouseDown(RIGHT_BUTTON);
    press('Escape');
    press('Escape');
    overlay.update(DT);
    overlay.render({} as THREE.WebGLRenderer, 1);
    expect(frames.at(-1)?.aim).toBeNull();
  });

  it('passes the enemies to the drawer and notices a refill when one is drained', () => {
    const r = run();
    overlay.render({} as THREE.WebGLRenderer, 1);
    expect(frames.at(-1)?.enemies).toHaveLength(r.level.enemies.length);
    const enemy = r.enemies.enemies[0];
    if (!enemy) throw new Error('the climb has no enemies');
    // Put the robot just left of the first enemy, level with it, and fire right.
    r.robot.placeAt(enemy.x - 1.6, enemy.y - 0.42);
    r.robot.grounded = false;
    r.robot.strokes = 0;
    const bolts = r.extractor;
    bolts.fire(enemy.x - 1.6, enemy.y, 1, 0);
    for (let i = 0; i < 20; i += 1) overlay.update(DT);
    expect(r.robot.strokes).toBe(5);
    expect(document.querySelector('#ascent .notice')?.textContent).toMatch(/Energy extracted/);
  });

  it('draws the legs kicking out on a swim stroke (the pose reaches the drawer)', () => {
    const r = run();
    r.robot.placeAt(10.5, 60);
    r.robot.grounded = false;
    for (let i = 0; i < 30; i += 1) overlay.update(DT);
    overlay.render({} as THREE.WebGLRenderer, 1);
    const hanging = frames.at(-1)?.pose.legs[0].hip ?? 0;
    press('Space');
    for (let i = 0; i < 7; i += 1) overlay.update(DT); // the top of the kick, 0.1 s in
    release('Space');
    overlay.render({} as THREE.WebGLRenderer, 1);
    const kicked = frames.at(-1)?.pose.legs[0].hip ?? 0;
    expect(kicked).toBeLessThan(hanging - 0.3); // thigh swung back
  });

  it('greys out one pip per swim stroke, and says so when the strokes run out', () => {
    const r = run();
    r.robot.placeAt(10.5, 60);
    r.robot.grounded = false;
    for (let i = 0; i < 5; i += 1) {
      press('Space');
      overlay.update(DT);
      release('Space');
      for (let s = 0; s < 20; s += 1) overlay.update(DT);
      expect(document.querySelectorAll('#ascent .strokes i.spent')).toHaveLength(i + 1);
    }
    expect(document.querySelector('#ascent .strokes')?.classList.contains('low')).toBe(true);
    const notice = document.querySelector<HTMLElement>('#ascent .notice');
    expect(notice?.hidden).toBe(false);
    expect(notice?.textContent).toMatch(/Out of strokes/);
  });

  it('pauses on Esc: the climb stands still until resumed', () => {
    press('Escape');
    expect(overlay.isPaused).toBe(true);
    press('KeyD');
    const x = run().robot.body.x;
    for (let i = 0; i < 20; i += 1) overlay.update(DT);
    expect(run().robot.body.x).toBe(x);
    press('Escape');
    expect(overlay.isPaused).toBe(false);
  });

  it('returns to the ship from the pause on Q, as abandoned, and cleans up', () => {
    for (let i = 0; i < 30; i += 1) overlay.update(DT);
    press('Escape');
    press('KeyQ');
    expect(onEnd).toHaveBeenCalledWith('abandoned', expect.closeTo(0.5, 5));
    expect(overlay.isOpen).toBe(false);
    expect(document.getElementById('ascent')).toBeNull();
    expect(disposed).toBe(1);
    // Keys no longer reach a closed overlay.
    expect(() => press('KeyD')).not.toThrow();
  });

  it('winches back to the last checkpoint on R and says so', () => {
    const r = run();
    r.robot.placeAt(10.5, 30);
    press('KeyR');
    const start = standingSpot(r.level, r.level.start);
    expect(r.robot.body.x).toBe(start.x);
    const notice = document.querySelector<HTMLElement>('#ascent .notice');
    expect(notice?.hidden).toBe(false);
    expect(notice?.textContent).toMatch(/marker 0/);
  });

  it('shows the climb time on surfacing, and Enter returns to the ship as surfaced', () => {
    const r = run();
    const [exit] = r.level.exits;
    if (!exit) throw new Error('the climb has no exit');
    r.robot.placeAt(exit.col + 0.5, exit.row - 1.6);
    r.robot.grounded = true;
    press('Space');
    for (let i = 0; i < 40 && r.mode === 'climbing'; i += 1) overlay.update(DT);
    expect(r.mode).toBe('surfaced');
    const results = [...document.querySelectorAll<HTMLElement>('#ascent .panel')].find((p) =>
      p.textContent?.includes('Surfaced'),
    );
    expect(results?.hidden).toBe(false);
    press('Enter');
    expect(onEnd).toHaveBeenCalledWith('surfaced', expect.any(Number));
    expect(overlay.isOpen).toBe(false);
  });

  it('draws between the last two steps, so motion is smooth at any frame rate', () => {
    press('KeyD');
    for (let i = 0; i < 20; i += 1) overlay.update(DT);
    const before = run().robot.body.x;
    overlay.update(DT);
    const after = run().robot.body.x;
    overlay.render({} as THREE.WebGLRenderer, 0.5);
    const frame = frames.at(-1);
    expect(frame?.robotX).toBeCloseTo((before + after) / 2, 9);
  });

  it('pauses itself when the page is hidden', () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(overlay.isPaused).toBe(true);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });
});

describe('formatClimbTime', () => {
  it('shows minutes and zero-padded seconds', () => {
    expect(formatClimbTime(0)).toBe('0:00');
    expect(formatClimbTime(65.9)).toBe('1:05');
    expect(formatClimbTime(600)).toBe('10:00');
  });
});

describe('thrustGlow', () => {
  it('is full at a stroke, fades out, and stays dark before any stroke', () => {
    expect(thrustGlow(0)).toBe(1);
    expect(thrustGlow(0.1)).toBeGreaterThan(0);
    expect(thrustGlow(0.1)).toBeLessThan(1);
    expect(thrustGlow(1)).toBe(0);
    expect(thrustGlow(Infinity)).toBe(0);
  });
});
