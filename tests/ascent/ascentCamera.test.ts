import { describe, expect, it } from 'vitest';
import { AscentCamera } from '../../src/ascent/ascentCamera';
import { gameConfig } from '../../src/config/gameConfig';

const cfg = gameConfig.ascent.camera;
const DT = 1 / 60;
const WIDE = 40;

describe('AscentCamera', () => {
  it('starts above the robot by the upward lean', () => {
    const cam = new AscentCamera(WIDE, { x: 20, y: 30, facing: 1 });
    expect(cam.y).toBeCloseTo(30 + cfg.lean, 9);
  });

  it('eases toward a moving robot instead of jumping to it', () => {
    const cam = new AscentCamera(WIDE, { x: 20, y: 30, facing: 1 });
    cam.update(DT, { x: 20, y: 34, facing: 1 }, 1);
    expect(cam.y).toBeGreaterThan(30 + cfg.lean);
    expect(cam.y).toBeLessThan(34 + cfg.lean);
    for (let i = 0; i < 600; i += 1) cam.update(DT, { x: 20, y: 34, facing: 1 }, 1);
    expect(cam.y).toBeCloseTo(34 + cfg.lean, 3);
  });

  it('settles ahead of the way the robot faces', () => {
    const cam = new AscentCamera(WIDE, { x: 20, y: 30, facing: 1 });
    for (let i = 0; i < 900; i += 1) cam.update(DT, { x: 20, y: 30, facing: -1 }, 1);
    expect(cam.x).toBeCloseTo(20 - cfg.lookAhead, 3);
  });

  it('never shows past the side walls', () => {
    const cam = new AscentCamera(WIDE, { x: 1, y: 30, facing: -1 });
    const aspect = 1;
    cam.snap({ x: 1, y: 30, facing: -1 }, aspect);
    const { halfWidth } = cam.halfView(aspect);
    expect(cam.x).toBeCloseTo(halfWidth, 9);
    cam.snap({ x: 39, y: 30, facing: 1 }, aspect);
    expect(cam.x).toBeCloseTo(WIDE - halfWidth, 9);
  });

  it('centres on a level narrower than the view', () => {
    const cam = new AscentCamera(10, { x: 2, y: 30, facing: 1 });
    cam.snap({ x: 2, y: 30, facing: 1 }, 16 / 9);
    expect(cam.x).toBe(5);
  });

  it('does not sink below the sea floor', () => {
    const cam = new AscentCamera(WIDE, { x: 20, y: 0.4, facing: 1 });
    cam.snap({ x: 20, y: 0.4, facing: 1 }, 1);
    const { halfHeight } = cam.halfView(1);
    expect(cam.y - halfHeight).toBeGreaterThanOrEqual(-1.5 - 1e-9);
  });
});

describe('AscentCamera.screenToWorld', () => {
  it('maps the screen centre to the camera point and the edges to the visible half-view', () => {
    const cam = new AscentCamera(WIDE, { x: 20, y: 30, facing: 1 });
    const aspect = 16 / 9;
    const { halfWidth, halfHeight } = cam.halfView(aspect);
    expect(cam.screenToWorld(0, 0, aspect)).toEqual({ x: cam.x, y: cam.y });
    const corner = cam.screenToWorld(1, -1, aspect);
    expect(corner.x).toBeCloseTo(cam.x + halfWidth, 9);
    expect(corner.y).toBeCloseTo(cam.y - halfHeight, 9);
  });
});
