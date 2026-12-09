import { describe, expect, it } from 'vitest';
import { gameConfig } from '../../src/config/gameConfig';
import { CombatSim } from '../../src/combat/combatSim';
import { rockCollisionTime } from '../../src/combat/rockCollision';
import {
  IDLE_COMBAT_INPUT,
  type DifficultyId,
  type PlayerShip,
  type Raider,
  type Rock,
  type Shot,
} from '../../src/combat/combatTypes';
import { mulberry32 } from '../../src/core/random';
import { vec2 } from '../../src/combat/vec2';

const DT = 1 / 60;
const rock = (x = 0, y = 0): Rock => ({
  pos: vec2(x, y),
  vel: vec2(),
  radius: 40,
  angle: 0,
  spin: 0,
  outline: [1, 1, 1, 1],
});
function rig(difficulty: DifficultyId = 'rookie', speed = 0): CombatSim {
  const config = structuredClone(gameConfig.combat);
  const sim = new CombatSim(difficulty, mulberry32(7), {
    ...config,
    rocks: { ...config.rocks, count: 0 },
    ship: { ...config.ship, forwardSpeeds: [speed, speed, speed] },
  });
  sim.begin();
  for (const r of sim.snapshot.raiders as Raider[]) {
    r.fireIn = r.missileIn = r.attackIn = 999;
  }
  return sim;
}
const addRock = (sim: CombatSim, value: Rock): void => {
  (sim.snapshot.rocks as Rock[]).push(value);
};

describe('continuous rock geometry', () => {
  it('finds first contact between frames, including a fast moving rock', () => {
    expect(rockCollisionTime(vec2(-200, 0), vec2(200, 0), 10, rock(), 1)).toBeCloseTo(0.375);
    const incoming = rock(200, 0);
    incoming.vel = vec2(-400, 0);
    expect(rockCollisionTime(vec2(), vec2(), 10, incoming, 1)).toBeCloseTo(0.375);
  });
  it('uses polygon edges/corners rather than killing a ship inside an invisible bounding circle', () => {
    expect(rockCollisionTime(vec2(30, 30), vec2(30, 30), 5, rock(), DT)).toBeNull();
    expect(rockCollisionTime(vec2(-100, 50.01), vec2(100, 50.01), 10, rock(), DT)).toBeNull();
    expect(rockCollisionTime(vec2(-100, 50), vec2(100, 50), 10, rock(), DT)).not.toBeNull();
    expect(rockCollisionTime(vec2(), vec2(), 5, rock(), DT)).toBe(0);
  });
  it('detects a rotating corner even when both endpoints are clear', () => {
    const spinning = { ...rock(), spin: Math.PI / 2 };
    const hit = rockCollisionTime(vec2(30, 30), vec2(30, 30), 5, spinning, 1);
    expect(hit).not.toBeNull();
    expect(hit!).toBeGreaterThan(0);
    expect(hit!).toBeLessThan(1);
  });
});

describe('fatal player asteroid collisions', () => {
  it.each(['rookie', 'ace'] as const)(
    'ends %s with full shields, exactly once, before firing/scoring',
    (level) => {
      const sim = rig(level);
      addRock(sim, rock());
      addRock(sim, rock(1, 0));
      const events = sim.step(DT, { ...IDLE_COMBAT_INPUT, fire: true, missile: true, boost: true });
      expect(events).toEqual([{ type: 'lost', score: 0, reason: 'collision' }]);
      expect(sim.snapshot.lossReason).toBe('collision');
      expect(sim.snapshot.player.shield).toBe(gameConfig.combat.defence.shieldMax);
      expect(sim.snapshot.player.hull).toBe(0);
      expect(sim.snapshot.player.boosting).toBe(false);
      const frozen = structuredClone(sim.snapshot);
      expect(sim.step(1, IDLE_COMBAT_INPUT)).toEqual([]);
      expect(sim.snapshot).toEqual(frozen);
    },
  );
  it('stops at the first rock on a boosted path instead of tunnelling through it', () => {
    const sim = rig('rookie', 1000);
    addRock(sim, rock(0, -400)); // Deliberately put the farther rock first.
    addRock(sim, rock(0, -250));
    expect(sim.step(0.5, { ...IDLE_COMBAT_INPUT, boost: true }).map((e) => e.type)).toEqual([
      'lost',
    ]);
    expect(sim.snapshot.player.pos.y).toBeCloseTo(-184);
  });
  it('survives a near miss at boost speed', () => {
    const sim = rig('rookie', 1000);
    addRock(sim, rock(66.01, -250));
    sim.step(0.5, { ...IDLE_COMBAT_INPUT, boost: true });
    expect(sim.isOver).toBe(false);
  });
  it('detects a fast incoming rock before out-of-range recycling can hide the collision', () => {
    const sim = rig();
    const incoming = rock(2000, 0);
    incoming.vel = vec2(-4000, 0);
    addRock(sim, incoming);
    sim.step(1, IDLE_COMBAT_INPUT);
    expect(sim.snapshot.lossReason).toBe('collision');
  });
  it('does not confuse projectile hits or raider rock avoidance with player collision', () => {
    const sim = rig();
    addRock(sim, rock(300, 0));
    const shot: Shot = {
      pos: vec2(200, 0),
      prev: vec2(200, 0),
      vel: vec2(200, 0),
      life: 2,
      owner: 'player',
      damage: 5,
      missile: false,
      targetId: null,
    };
    (sim.snapshot.shots as Shot[]).push(shot);
    const raider = sim.snapshot.raiders[0] as Raider;
    raider.pos = vec2(300, 0);
    const events = sim.step(0.5, IDLE_COMBAT_INPUT);
    expect(events).toContainEqual(expect.objectContaining({ type: 'hit', on: 'rock' }));
    expect(sim.isOver).toBe(false);
  });
  it('stops later shots, scores and wave processing as soon as damage is fatal', () => {
    const sim = rig();
    const player = sim.snapshot.player as PlayerShip;
    player.shield = 0;
    player.hull = 1;
    player.lastDamageAt = 0;
    const shot: Shot = {
      pos: vec2(),
      prev: vec2(),
      vel: vec2(),
      life: 2,
      owner: 'enemy',
      damage: 50,
      missile: false,
      targetId: null,
    };
    (sim.snapshot.shots as Shot[]).push({ ...shot }, { ...shot });
    const events = sim.step(DT, IDLE_COMBAT_INPUT);
    expect(events.map((e) => e.type)).toEqual(['playerDamaged', 'lost']);
    expect(sim.snapshot.lossReason).toBe('damage');
    expect(sim.snapshot.score).toBe(0);
  });
  it.each(['collision', 'damage'] as const)(
    'a fatal %s during the final wave pause cannot also award a win',
    (cause) => {
      const sim = new CombatSim('rookie', mulberry32(7), {
        ...gameConfig.combat,
        waves: [1],
        wavePause: 0.001,
        rocks: { ...gameConfig.combat.rocks, count: 0 },
      });
      sim.begin();
      (sim.snapshot.raiders[0] as Raider).dead = true;
      sim.step(DT, IDLE_COMBAT_INPUT);
      expect(sim.snapshot.phase).toBe('wavePause');
      if (cause === 'collision') addRock(sim, rock(0, sim.snapshot.player.pos.y));
      else {
        const player = sim.snapshot.player as PlayerShip;
        player.shield = 0;
        player.hull = 1;
        player.lastDamageAt = sim.snapshot.time;
        (sim.snapshot.shots as Shot[]).push({
          pos: { ...player.pos },
          prev: { ...player.pos },
          vel: vec2(),
          life: 1,
          owner: 'enemy',
          damage: 100,
          missile: false,
          targetId: null,
        });
      }
      const events = sim.step(DT, IDLE_COMBAT_INPUT);
      expect(events.filter((e) => e.type === 'lost')).toHaveLength(1);
      expect(events.some((e) => e.type === 'won' || e.type === 'waveCleared')).toBe(false);
      expect(sim.snapshot.phase).toBe('lost');
      expect(sim.snapshot.lossReason).toBe(cause);
      expect(sim.snapshot.score).toBe(0);
    },
  );

  it('keeps seeded spawns and recycled rocks clear of the player', () => {
    for (let seed = 0; seed < 40; seed++) {
      const sim = new CombatSim('rookie', mulberry32(seed));
      sim.begin();
      for (const value of sim.snapshot.rocks) {
        expect(
          rockCollisionTime(vec2(), vec2(0, -160), gameConfig.combat.ship.radius, value, 1),
        ).toBeNull();
      }
    }
    const sim = rig();
    const behind = rock(0, gameConfig.combat.fieldRadius + 100);
    addRock(sim, behind);
    sim.step(DT, IDLE_COMBAT_INPUT);
    expect(sim.isOver).toBe(false);
    expect(behind.pos.y).toBeLessThan(-300);
    expect(
      rockCollisionTime(vec2(), vec2(0, -160), gameConfig.combat.ship.radius, behind, 1),
    ).toBeNull();
  });
});
