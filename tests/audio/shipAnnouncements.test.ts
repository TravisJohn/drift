import { describe, expect, it, vi } from 'vitest';
import { WarpIntercom } from '../../src/audio/warpIntercom';
import { PowerCountdown } from '../../src/audio/powerCountdown';
import { announcementRecordings, type RecordedMedia } from '../../src/audio/announcementRecordings';
import {
  shipVoice,
  voiceCaption,
  WARP_ENGAGE_SECONDS,
  COOLDOWN_DIM_SECONDS,
} from '../../src/content/shipVoice';
import { locations } from '../../src/content/destinations';
import { gameConfig } from '../../src/config/gameConfig';
import { CabinPowerCycle, COUNTDOWN_SECONDS } from '../../src/world/ship/cabinLighting';

class Recording implements RecordedMedia {
  volume = 1;
  currentTime = 0;
  preload: HTMLAudioElement['preload'] = 'none';
  paused = true;
  ended = false;
  error: { readonly code: number } | null = null;
  readyState = 2;
  play = vi.fn(() => {
    this.paused = false;
    return Promise.resolve();
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
}
function travelVoice() {
  const media = new Map<string, Recording>();
  const voice = new WarpIntercom((url) => {
    const clip = new Recording();
    media.set(url, clip);
    return clip;
  });
  return {
    voice,
    media,
    clip: (key: keyof typeof announcementRecordings) => media.get(announcementRecordings[key])!,
  };
}

describe('Vector ship recordings', () => {
  it('reserves announcement priority while loading and releases it at end or failure', async () => {
    const { voice, clip } = travelVoice();
    clip('departed').play.mockImplementationOnce(() => new Promise<void>(() => undefined));
    voice.play('departed');
    expect(voice.isSpeaking).toBe(false);
    expect(voice.hasPriority).toBe(true);
    voice.pause();
    expect(voice.hasPriority).toBe(true);
    clip('departed').ended = true;
    expect(voice.hasPriority).toBe(false);
    clip('departed').ended = false;
    clip('departed').error = { code: 3 };
    expect(voice.hasPriority).toBe(false);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    clip('cinder').play.mockRejectedValueOnce(new Error('decode'));
    voice.play('arrived', 'cinder');
    await Promise.resolve();
    expect(voice.hasPriority).toBe(false);
    voice.dispose();
    warning.mockRestore();
  });
  it('bundles a distinct clip and matching location caption for every destination', () => {
    const urls = new Set<string>();
    for (const location of locations) {
      const key = location.id as keyof typeof announcementRecordings;
      const data = shipVoice[key];
      expect(announcementRecordings[key]).toContain(`vector-${key}.mp3`);
      expect(data.captions.map((cue) => cue.text).join(' ')).toContain(location.name);
      expect(data.duration).toBeGreaterThan(data.captions.at(-1)!.at);
      urls.add(announcementRecordings[key]);
    }
    expect(urls.size).toBe(locations.length);
  });
  it('reaches full warp on the recorded engage line and dims on the low-power line', () => {
    expect(gameConfig.travel.departDuration).toBe(WARP_ENGAGE_SECONDS);
    expect(voiceCaption('departed', gameConfig.travel.departDuration)).toBe('Warp drive engaged.');
    expect(COUNTDOWN_SECONDS).toBe(COOLDOWN_DIM_SECONDS);
    expect(voiceCaption('cooldown', COUNTDOWN_SECONDS)).toBe('Entering low-power mode.');
  });
  it('selects only the destination that actually arrived and interrupts previous travel comms', () => {
    const { voice, clip } = travelVoice();
    voice.play('departed');
    expect(clip('departed').play).toHaveBeenCalledOnce();
    voice.play('arrived', 'aurelia');
    expect(clip('departed').paused).toBe(true);
    expect(clip('aurelia').play).toHaveBeenCalledOnce();
    expect(clip('vesper').play).not.toHaveBeenCalled();
    clip('aurelia').currentTime = 3.3;
    expect(voice.subtitle).toContain('Aurelia');
    voice.play('arrived', 'missing');
    expect(voice.isSpeaking).toBe(false);
    expect(clip('anchorage').play).not.toHaveBeenCalled();
    voice.dispose();
  });
  it('resumes the same sentence after pause, corrects departure drift and honours mute', () => {
    const { voice, clip } = travelVoice();
    voice.play('departed');
    clip('departed').currentTime = 2;
    voice.pause();
    expect(voice.isSpeaking).toBe(false);
    voice.resume();
    expect(clip('departed').currentTime).toBe(2);
    voice.syncDeparture(6.014);
    expect(clip('departed').currentTime).toBe(6.014);
    expect(voice.subtitle).toBe('Four.');
    voice.setLevel(0.4);
    expect(clip('departed').volume).toBeCloseTo(0.34);
    voice.setLevel(0);
    expect(voice.isSpeaking).toBe(false);
    voice.play('arrived', 'cinder');
    expect(clip('cinder').play).not.toHaveBeenCalled();
    voice.setLevel(1);
    voice.resume();
    expect(voice.isSpeaking).toBe(false);
    voice.dispose();
  });
  it('releases failed travel playback instead of blocking cooldown indefinitely', async () => {
    const { voice, clip } = travelVoice();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    clip('departed').play.mockRejectedValueOnce(new Error('decode failed'));
    voice.play('departed');
    await Promise.resolve();
    expect(voice.isSpeaking).toBe(false);
    expect(voice.subtitle).toBeNull();
    voice.dispose();
    warning.mockRestore();
  });
  it('advances captions by recorded sentence timing and clears them at the end', () => {
    expect(voiceCaption('departed', 4)).toBe('Stand by for jump.');
    expect(voiceCaption('departed', 4.853)).toBe('Five.');
    expect(voiceCaption('departed', shipVoice.departed.duration)).toBeNull();
  });
});

describe('Vector power cooldown', () => {
  it('finishes the low-power sentence while cabin lighting starts to dim', () => {
    const power = new CabinPowerCycle();
    const clip = new Recording();
    const voice = new PowerCountdown(() => clip);
    power.advance(gameConfig.interior.powerSave.intervalSeconds - COUNTDOWN_SECONDS);
    voice.update(power.voiceOffset);
    expect(clip.currentTime).toBe(0);
    power.advance(COUNTDOWN_SECONDS + 0.5);
    voice.update(power.voiceOffset);
    expect(clip.paused).toBe(false);
    expect(power.level).toBeLessThan(1);
    expect(voice.subtitle).toBe('Entering low-power mode.');
    power.advance(2);
    voice.update(power.voiceOffset);
    expect(power.voiceOffset).toBeNull();
    expect(clip.paused).toBe(true);
    voice.dispose();
  });
  it('defers a pending cooldown around travel comms and restarts from its opening line', () => {
    const power = new CabinPowerCycle();
    power.advance(115, true);
    expect(power.level).toBe(1);
    expect(power.voiceOffset).toBe(0);
    power.advance(12, true);
    expect(power.level).toBe(1);
    expect(power.voiceOffset).toBe(0);
    power.advance(2);
    expect(power.voiceOffset).toBe(2);
    power.advance(COUNTDOWN_SECONDS - 2 + 0.1);
    expect(power.level).toBeLessThan(1);
  });
  it('does not freeze a cooldown that was already dimming when travel comms began', () => {
    const power = new CabinPowerCycle();
    power.advance(124);
    power.advance(20, true);
    expect(power.level).toBe(1);
  });
  it('pauses, resumes at the cabin clock, and never plays while muted', () => {
    const clip = new Recording();
    const voice = new PowerCountdown(() => clip);
    voice.update(2);
    expect(clip.currentTime).toBe(2);
    voice.update(null);
    expect(clip.paused).toBe(true);
    voice.update(2);
    expect(clip.play).toHaveBeenCalledTimes(2);
    voice.setLevel(0);
    voice.update(3);
    expect(clip.play).toHaveBeenCalledTimes(2);
    voice.setLevel(0.6);
    voice.update(3);
    expect(clip.currentTime).toBe(3);
    expect(clip.volume).toBeCloseTo(0.45);
    voice.dispose();
    expect(clip.paused).toBe(true);
  });
  it('bounds missing-file playback attempts until the next cycle', async () => {
    const clip = new Recording();
    const voice = new PowerCountdown(() => clip);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    clip.play.mockRejectedValueOnce(new Error('missing'));
    voice.update(0);
    await Promise.resolve();
    voice.update(0.1);
    voice.update(0.2);
    expect(clip.play).toHaveBeenCalledOnce();
    voice.update(null);
    voice.update(0);
    expect(clip.play).toHaveBeenCalledTimes(2);
    voice.dispose();
    warning.mockRestore();
  });
});
