import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../../src/game';
import { FirstWatchTour } from '../../src/ui/firstWatchTour';
import { AppState } from '../../src/state/appState';
import { PlayerMode } from '../../src/state/playerMode';
import { ShipState } from '../../src/state/shipState';
import { GameProgress, PROGRESS_KEY } from '../../src/state/gameProgress';
import { DroneController } from '../../src/player/droneController';
import { FollowCamera } from '../../src/player/followCamera';
import { InputManager } from '../../src/core/input';
import { CabinPowerCycle } from '../../src/world/ship/cabinLighting';
import { vec3 } from '../../src/physics/vec3';
import { shipLayout } from '../../src/content/shipLayout';
import type { WelcomeMedia } from '../../src/ui/titleScreen';
import { computeTravelView } from '../../src/travel/travelDirector';

/** Exercise the real Game wiring with render/audio boundaries stubbed, no WebGL. */
function rig() {
  const canvas = document.createElement('canvas');
  canvas.tabIndex = -1;
  document.body.append(canvas);
  const input = new InputManager();
  input.attach(window, canvas);
  const appState = new AppState();
  appState.start();
  const firstWatch = new FirstWatchTour(() => {
    throw new Error('Muted guide created audio');
  });
  const game = Object.assign(
    Object.create(Game.prototype) as {
      startFirstWatch(): void;
      beginSession(guided?: boolean): void;
      update(dt: number): void;
      updateFirstWatch(): void;
      returnGuideFocus(): void;
    },
    {
      firstWatch,
      appState,
      input,
      renderer: { domElement: canvas },
      shipState: new ShipState('cinder', { departDuration: 15, arriveDuration: 4 }),
      playerMode: new PlayerMode(),
      progress: new GameProgress(),
      firstWatchBeacon: { update: vi.fn() },
      drone: new DroneController(vec3()),
      followCamera: new FollowCamera(),
      powerCountdown: { update: vi.fn(), isSpeaking: false, subtitle: null },
      warpIntercom: {
        hasPriority: false,
        isSpeaking: false,
        subtitle: null,
        syncDeparture: vi.fn(),
      },
      atmosphere: {
        settings: { announcements: 0, steady: true, lights: { whole: { brightness: 1 } } },
      },
      dashboard: {
        isOpen: false,
        guideHost: null,
        isAtmosphereOpen: false,
        activeTab: null as string | null,
        update: vi.fn(),
      },
      puzzleOverlay: { isOpen: false, guideHost: null, activeModuleId: null as string | null },
      menu: { isOpen: false },
      combat: { isOpen: false },
      salvage: { isOpen: false },
      ascent: { isOpen: false },
      pauseMenu: { isOpen: false },
      interaction: { update: vi.fn(() => null), clear: vi.fn(() => null), focused: null },
      hud: { setPrompt: vi.fn(), setSubtitle: vi.fn() },
      events: { emit: vi.fn() },
      reducedMotion: { matches: true },
      elapsed: 0,
      cabinPower: new CabinPowerCycle(),
      narrative: { update: vi.fn(() => null) },
      companions: { update: vi.fn() },
      companionTime: 0,
      hologram: { setMarker: vi.fn(), update: vi.fn() },
      ship: { colliders: [], sealedColliders: [], update: vi.fn() },
      scene: { environmentIntensity: 1 },
      radio: { setDucked: vi.fn() },
      spaceScene: { update: vi.fn(), restoreJourney: vi.fn() },
      travelView: computeTravelView({
        phase: 'docked',
        phaseProgress: 0,
        locationId: 'cinder',
        destinationId: null,
      }),
      refreshStatus: vi.fn(),
      updateTether: vi.fn(),
      updateAudio: vi.fn(),
      animateCabin: vi.fn(),
      hasLooked: true,
      interactables: [],
      lastOverlayOpen: false,
      bridgeRoom: shipLayout.rooms.find((room) => room.id === 'bridge')!,
      dashboardRefresh: 0,
      dashboardData: vi.fn(),
      travelTickMs: performance.now(),
      audio: { unlock: vi.fn() },
      intercom: { resume: vi.fn() },
      hum: { resume: vi.fn() },
      warningBeep: { resume: vi.fn() },
      combatSounds: { resume: vi.fn() },
      travellerLog: { ensurePreface: vi.fn() },
      learningStudy: true,
      logbookStudy: true,
      openTerminal: vi.fn(),
      openDashboard: vi.fn(),
      startAscent: vi.fn(),
    },
  );
  return game;
}
let game: ReturnType<typeof rig>;
beforeEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  localStorage.setItem(
    PROGRESS_KEY,
    JSON.stringify({ locationId: 'cinder', vesperRecovered: true, companions: [1, 2] }),
  );
  game = rig();
});
afterEach(() => {
  game.firstWatch.close();
  game.input.detach();
  vi.restoreAllMocks();
});

describe('Game First Watch integration', () => {
  it('defers cabin speech during pending guidance and ducks radio only after speech starts', async () => {
    class Clip extends EventTarget implements WelcomeMedia {
      volume = 1;
      currentTime = 0;
      preload: HTMLAudioElement['preload'] = '';
      pause = vi.fn();
      play = vi.fn(() => Promise.resolve());
    }
    game.firstWatch.close();
    game.firstWatch = new FirstWatchTour(() => new Clip());
    game.atmosphere.settings.announcements = 1;
    game.atmosphere.settings.steady = false;
    game.cabinPower.startNow();
    game.startFirstWatch();
    const cabin = (
      Game.prototype as unknown as { animateCabin(dt: number): void }
    ).animateCabin.bind(game);
    cabin(1 / 60);
    expect(game.powerCountdown.update).toHaveBeenLastCalledWith(null);
    expect(game.radio.setDucked).toHaveBeenLastCalledWith(false);
    await Promise.resolve();
    await Promise.resolve();
    cabin(1 / 60);
    expect(game.radio.setDucked).toHaveBeenLastCalledWith(true);
    game.firstWatch.suspend();
    cabin(1 / 60);
    expect(game.radio.setDucked).toHaveBeenLastCalledWith(false);
  });
  it('replays safely during a journey without changing the course, checkpoint or other stored data', () => {
    localStorage.setItem('journal-test', 'keep my notes');
    localStorage.setItem('radio-test', 'keep my station');
    game.shipState.beginTravel('aurelia', 60);
    const saved = { ...localStorage };
    const remaining = game.shipState.secondsToArrival;
    game.startFirstWatch();
    expect(game.firstWatch.isActive).toBe(true);
    expect(game.shipState.locationId).toBe('cinder');
    expect(game.shipState.destinationId).toBe('aurelia');
    expect(game.shipState.secondsToArrival).toBe(remaining);
    expect({ ...localStorage }).toEqual(saved);
    expect(game.progress.snapshot.companions).toEqual([1, 2]);
    expect(game.drone.snapshot.velocity).toEqual(vec3());
    expect(game.followCamera.yaw).toBe(0);
    expect(document.activeElement).toBe(game.renderer.domElement);
  });
  it('guided entry bypasses development study shortcuts, unguided entry retains them', () => {
    game.appState = new AppState();
    game.beginSession(true);
    expect(game.spaceScene.restoreJourney).toHaveBeenLastCalledWith(
      expect.objectContaining({ currentBodyId: 'cinder' }),
    );
    expect(game.firstWatch.isActive).toBe(true);
    expect(game.openTerminal).not.toHaveBeenCalled();
    game.firstWatch.close();
    game.appState = new AppState();
    game.beginSession();
    expect(game.openTerminal).toHaveBeenCalledWith('terminal-lab');
  });
  it('advances on actual look and powered movement, then observes real dashboard/module state', () => {
    game.startFirstWatch();
    for (let i = 0; i < 30; i++) game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('look');
    game.renderer.domElement.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
    const move = new MouseEvent('mousemove', { buttons: 2 });
    Object.defineProperties(move, { movementX: { value: 40 }, movementY: { value: 0 } });
    window.dispatchEvent(move);
    game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('move');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    for (let i = 0; i < 30; i++) game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('deck');
    game.input.release();
    game.dashboard.isOpen = true;
    game.playerMode.enterDashboard();
    game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('course');
    game.shipState.beginTravel('aurelia', 60);
    game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('atmosphere');
    game.dashboard.isAtmosphereOpen = true;
    game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('logbook');
    game.dashboard.activeTab = 'logbook';
    game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('training');
    game.puzzleOverlay.activeModuleId = 'unrelated';
    game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('training');
    game.puzzleOverlay.activeModuleId = 'visual-pareto';
    game.update(1 / 60);
    expect(game.firstWatch.state.step?.id).toBe('complete');
  });
});
