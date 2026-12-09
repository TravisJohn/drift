import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioManager, type AudioElementLike } from '../../src/audio/audioManager';
import { Game } from '../../src/game';
import { AppState } from '../../src/state/appState';

describe('inactive page audio', () => {
  afterEach(() => vi.restoreAllMocks());
  it('pauses immediately, keeps track position, and resumes only wanted loops on returning', () => {
    const elements = new Map<
      string,
      Omit<AudioElementLike, 'play' | 'pause'> & {
        play: ReturnType<typeof vi.fn>;
        pause: ReturnType<typeof vi.fn>;
      }
    >();
    const manager = new AudioManager(
      [
        {
          key: 'music',
          folder: 'music',
          fallbackFolder: null,
          category: 'music',
          loop: true,
          volume: 0.5,
        },
        {
          key: 'blip',
          folder: 'blip',
          fallbackFolder: null,
          category: 'sfx',
          loop: false,
          volume: 0.4,
        },
      ],
      (url) => {
        const element = {
          volume: 0,
          loop: false,
          currentTime: 0,
          play: vi.fn(),
          pause: vi.fn(),
          addEventListener: vi.fn(),
        };
        elements.set(url, element);
        return element;
      },
    );
    manager.setLibrary({ music: ['music/one.mp3'], blip: ['blip/one.wav'] });
    manager.unlock();
    manager.playLoop('music');
    manager.update(5);
    const music = elements.get('music/one.mp3')!;
    music.currentTime = 37;
    expect(music.volume).toBe(0.5);
    expect(music.play).toHaveBeenCalledOnce();
    manager.setSuspended(true);
    expect(music.pause).toHaveBeenCalledOnce();
    manager.playOnce('blip');
    manager.playLoop('music');
    manager.setLibrary({ music: ['music/one.mp3'], blip: ['blip/one.wav'] });
    manager.update(5);
    expect(elements.get('blip/one.wav')!.play).not.toHaveBeenCalled();
    expect(music.play).toHaveBeenCalledOnce();
    manager.setSuspended(false);
    expect(music.play).toHaveBeenCalledTimes(2);
    expect(music.currentTime).toBe(37);
    expect(music.volume).toBe(0.5);
    manager.setSuspended(true);
    manager.stopLoop('music');
    manager.setSuspended(false);
    expect(music.play).toHaveBeenCalledTimes(2);
    manager.dispose();
  });

  it('does not unlock a new hidden page and suspends synthesized/static sound as well as recordings', () => {
    const appState = new AppState();
    const voices = () => ({ resume: vi.fn(), suspend: vi.fn() });
    const intercom = voices(),
      hum = voices(),
      warningBeep = voices(),
      combatSounds = voices(),
      salvageSounds = voices();
    const audio = { setSuspended: vi.fn() };
    const radio = { visibility: vi.fn(), setDucked: vi.fn() };
    const powerCountdown = { update: vi.fn() },
      warpIntercom = { pause: vi.fn(), resume: vi.fn() };
    const game = Object.assign(Object.create(Game.prototype) as { applyPageVisibility(): void }, {
      appState,
      playerMode: { mode: 'atTerminal' },
      audio,
      radio,
      intercom,
      hum,
      warningBeep,
      combatSounds,
      salvageSounds,
      powerCountdown,
      warpIntercom,
      firstWatch: { suspend: vi.fn() },
      releaseControls: vi.fn(),
    });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    game.applyPageVisibility();
    expect(hum.resume).not.toHaveBeenCalled();
    expect(intercom.resume).not.toHaveBeenCalled();
    appState.start();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    game.applyPageVisibility();
    expect(audio.setSuspended).toHaveBeenLastCalledWith(true);
    expect(radio.visibility).toHaveBeenLastCalledWith(true);
    for (const voice of [intercom, hum, warningBeep, combatSounds, salvageSounds])
      expect(voice.suspend).toHaveBeenCalledOnce();
    expect(powerCountdown.update).toHaveBeenCalledWith(null);
    expect(warpIntercom.pause).toHaveBeenCalledOnce();
    expect(game.firstWatch.suspend).toHaveBeenCalledOnce();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    game.applyPageVisibility();
    expect(audio.setSuspended).toHaveBeenLastCalledWith(false);
    expect(radio.visibility).toHaveBeenLastCalledWith(false);
    expect(intercom.resume).toHaveBeenCalledOnce();
    expect(hum.resume).toHaveBeenCalledOnce();
    expect(appState.isPlaying).toBe(true);
    expect(salvageSounds.resume).not.toHaveBeenCalled();
  });
});
