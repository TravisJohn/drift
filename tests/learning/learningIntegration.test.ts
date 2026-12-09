import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Game } from '../../src/game';
import { EventBus } from '../../src/core/events';
import { PlayerMode } from '../../src/state/playerMode';
import { PuzzleRegistry } from '../../src/learning/puzzleRegistry';
import { VisualLearningLab } from '../../src/learning/visualLearningLab';
import { DbtLab } from '../../src/learning/dbtLab';
import { PuzzleOverlay } from '../../src/ui/puzzleOverlay';

// Exercise the real game entry/exit wiring without requiring a WebGL/audio
// device in jsdom. The ship loop and sound managers remain owned by Game.
function terminalHarness() {
  const puzzles = new PuzzleRegistry();
  puzzles.register(new VisualLearningLab());
  puzzles.register(new DbtLab(null));
  const overlay = new PuzzleOverlay();
  const mode = new PlayerMode();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(-7, 2, -3);
  const audio = { playLoop: vi.fn(), stopLoop: vi.fn(), pause: vi.fn() };
  const drone = {
    snapshot: {
      position: { x: -7.6, y: 1.15, z: -4.5 },
      velocity: { x: 0, y: 0, z: 0 },
      tetherStrain: 0,
    },
  };
  const cabinPower = { level: 1 };
  const game = Object.assign(
    Object.create(Game.prototype) as {
      openTerminal(id: string, moduleId?: string): void;
      terminalView: unknown;
    },
    {
      events: new EventBus(),
      playerMode: mode,
      puzzles,
      puzzleOverlay: overlay,
      camera,
      terminalView: null,
      audio,
      drone,
      cabinPower,
      shipState: { phase: 'docked', locationId: 'anchorage' },
      progress: { snapshot: { companions: [] } },
      interaction: { clear: () => null },
      input: { release: vi.fn() },
      hud: { setPrompt: vi.fn() },
      narrative: { trigger: vi.fn() },
    },
  );
  return { game, overlay, mode, audio, drone, cabinPower };
}

describe('learning station game integration', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('opens in the lab and exits to roaming without restarting or stopping ship loops', () => {
    vi.useFakeTimers();
    const { game, overlay, mode, audio } = terminalHarness();
    game.openTerminal('terminal-lab');
    expect(game.input.release).toHaveBeenCalledOnce();
    expect(mode.mode).toBe('atTerminal');
    expect(game.terminalView).not.toBeNull();
    expect(document.querySelector('#puzzle h2')!.textContent).toBe('Visual Learning Lab');
    expect(document.querySelectorAll('select[aria-label="Chart library"] option')).toHaveLength(10);
    document.querySelector<HTMLButtonElement>('.holo-close')!.click();
    expect(mode.mode).toBe('roaming');
    expect(game.terminalView).toBeNull();
    expect(overlay.isOpen).toBe(false);
    for (const action of Object.values(audio)) expect(action).not.toHaveBeenCalled();
  });

  it('also opens through the command deck without applying a lab camera pose to the bridge', () => {
    vi.useFakeTimers();
    const { game, overlay, mode } = terminalHarness();
    game.openTerminal('dashboard', 'visual-pareto');
    expect(mode.mode).toBe('atTerminal');
    expect(game.terminalView).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(mode.mode).toBe('roaming');
    expect(overlay.isOpen).toBe(false);
  });

  it('opens dbt over the live ship and returns to roaming without touching audio', () => {
    vi.useFakeTimers();
    const { game, overlay, mode, audio } = terminalHarness();
    game.openTerminal('dashboard', 'dbt-lab');
    expect(mode.mode).toBe('atTerminal');
    expect(document.querySelector('.coding-location')!.textContent).toContain('ANCHORAGE POINT');
    expect(document.querySelector('textarea')).not.toBeNull();
    document.querySelector<HTMLButtonElement>('.coding-close')!.click();
    expect(mode.mode).toBe('roaming');
    expect(overlay.isOpen).toBe(false);
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
    for (const action of Object.values(audio)) expect(action).not.toHaveBeenCalled();
  });

  it('refreshes actual ship and drone readings, then tears down polling and signal timers', () => {
    vi.useFakeTimers();
    const { game, overlay, drone, cabinPower } = terminalHarness();
    game.openTerminal('terminal-lab');
    const reading = (key: string): string | null =>
      document.querySelector(`[data-reading="${key}"]`)!.textContent;
    expect(reading('power')).toBe('100%');
    expect(reading('altitude')).toBe('1.15 m');
    expect(reading('location')).toBe('ANCHORAGE POINT');
    cabinPower.level = 0.045;
    drone.snapshot.position.y = 1.7;
    vi.advanceTimersByTime(500);
    expect(reading('power')).toBe('5%');
    expect(reading('altitude')).toBe('1.70 m');
    overlay.close();
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(30000);
    expect(document.querySelector('#puzzle')).toBeNull();
  });
});
