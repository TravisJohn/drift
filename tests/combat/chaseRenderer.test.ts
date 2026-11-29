import { describe, expect, it } from 'vitest';
import { radarFrame, targetRange } from '../../src/combat/chaseRenderer';
import type { CombatSnapshot } from '../../src/combat/combatTypes';
import { isFlightView, nextView } from '../../src/combat/combatView';
import { vec2 } from '../../src/combat/vec2';

/** Just the parts of a fight that the range readout looks at. */
function fight(raiders: { id: number; x: number; dead?: boolean }[], targetId: number | null) {
  return {
    player: { pos: vec2(0, 0) },
    raiders: raiders.map((r) => ({ id: r.id, pos: vec2(r.x, 0), dead: r.dead ?? false })),
    lock: { targetId, progress: 0.5 },
  } as unknown as CombatSnapshot;
}

describe('chase view readouts', () => {
  it('RANGE shows the locked target even when another raider is nearer', () => {
    expect(
      targetRange(
        fight(
          [
            { id: 1, x: 200 },
            { id: 2, x: 640 },
          ],
          2,
        ),
      ),
    ).toBe(640);
  });

  it('with nothing locked, RANGE shows the nearest live raider, ignoring wrecks', () => {
    const view = fight(
      [
        { id: 1, x: 90, dead: true },
        { id: 2, x: 410 },
        { id: 3, x: -300 },
      ],
      null,
    );
    expect(targetRange(view)).toBe(300);
  });

  it('with no raiders left, RANGE has nothing to show', () => {
    expect(targetRange(fight([{ id: 1, x: 90, dead: true }], 1))).toBeNull();
  });

  it('the radar stays inside the lower left corner on small and large screens', () => {
    for (const [w, h] of [
      [640, 360],
      [1280, 720],
      [2560, 1440],
    ] as const) {
      const r = radarFrame(w, h);
      expect(r.cx - r.radius).toBeGreaterThan(0);
      expect(r.cy + r.radius).toBeLessThan(h);
      expect(r.cx).toBeLessThan(w / 2);
    }
  });
});

describe('switching views', () => {
  it('C cycles through all three views and comes back round', () => {
    expect(nextView('tactical')).toBe('cockpit');
    expect(nextView('cockpit')).toBe('chase');
    expect(nextView('chase')).toBe('tactical');
  });

  it('the cockpit and chase views steer like a pilot (held drift); the tactical view does not', () => {
    expect(isFlightView('cockpit')).toBe(true);
    expect(isFlightView('chase')).toBe(true);
    expect(isFlightView('tactical')).toBe(false);
  });
});
