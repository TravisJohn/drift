import { describe, expect, it } from 'vitest';
import { CHASE_RIG, aimPoint, chaseAim, chaseCamera } from '../../src/combat/chaseCamera';
import { bearing, toCamera } from '../../src/combat/cockpitCamera';
import { FORWARD } from '../../src/combat/combatTypes';
import { vec2 } from '../../src/combat/vec2';

const ship = vec2(100, 200);
const straightBehind = { x: 0, z: CHASE_RIG.back };

describe('chase camera: where the eye sits', () => {
  it('flying straight, the camera sits behind the ship and above the plane, looking along the hull', () => {
    const cam = chaseCamera(ship, 0, 0);
    expect(cam.heading).toBe(FORWARD);
    expect(cam.eye).toBe(CHASE_RIG.height);
    const q = toCamera(cam, ship);
    expect(q.x).toBeCloseTo(0);
    expect(q.z).toBeCloseTo(CHASE_RIG.back);
    expect(q.y).toBeLessThan(0); // the ship is seen from above
  });

  it('drifting right leaves the camera trailing to the left, so the ship slides right on screen', () => {
    const q = toCamera(chaseCamera(ship, 1, 0), ship);
    expect(q.x).toBeCloseTo(CHASE_RIG.sway);
  });

  it('boosting lets the ship pull away from the camera', () => {
    const calm = toCamera(chaseCamera(ship, 0, 0), ship).z;
    const boosting = toCamera(chaseCamera(ship, 0, 1), ship).z;
    expect(boosting).toBeCloseTo(calm + CHASE_RIG.boostPull);
  });
});

describe('chase camera: aiming from behind the ship', () => {
  it('the middle of the screen aims the guns dead ahead', () => {
    expect(chaseAim(0, straightBehind, CHASE_RIG.convergence)).toBeCloseTo(0);
  });

  it('right of the middle aims right, a little wider than seen from the camera (the ship is closer)', () => {
    const fromCamera = 0.3;
    const fromShip = chaseAim(fromCamera, straightBehind, CHASE_RIG.convergence);
    expect(fromShip).toBeGreaterThan(fromCamera);
    expect(fromShip).toBeLessThan(Math.PI / 2);
    expect(chaseAim(-fromCamera, straightBehind, CHASE_RIG.convergence)).toBeCloseTo(-fromShip);
  });

  it('the converged aim point lies back under the pointer, so the aim ring sits where the mouse is', () => {
    const cam = chaseCamera(ship, 0.6, 0.3);
    const offset = toCamera(cam, ship);
    for (const pointer of [-0.9, -0.4, 0, 0.25, 0.7]) {
      const aim = FORWARD + chaseAim(pointer, offset, CHASE_RIG.convergence);
      expect(bearing(cam, aimPoint(ship, aim))).toBeCloseTo(pointer, 6);
    }
  });

  it('the guns converge at the set range from the ship', () => {
    const at = aimPoint(ship, FORWARD + 0.4);
    expect(Math.hypot(at.x - ship.x, at.y - ship.y)).toBeCloseTo(CHASE_RIG.convergence);
  });
});
