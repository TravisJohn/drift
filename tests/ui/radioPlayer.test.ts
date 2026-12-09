import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnboardRadio, type RadioMedia } from '../../src/audio/onboardRadio';
import { RadioPlayer } from '../../src/ui/radioPlayer';
import { AtmospherePanel } from '../../src/ui/dashboard/atmospherePanel';
import { ShipAtmosphere } from '../../src/state/shipAtmosphere';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});
describe('radio and atmosphere controls', () => {
  it('shows a brief Now Playing transmission per song and retains the roaming transport', () => {
    vi.useFakeTimers();
    const media = new EventTarget() as EventTarget & RadioMedia;
    media.play = () => Promise.resolve();
    media.pause = vi.fn();
    const radio = new OnboardRadio(() => media);
    radio.setStation({
      name: 'Drift FM',
      tracks: [{ id: '1', title: 'Blue Nebula', artist: 'Traveller', url: '/one.mp3' }],
    });
    const player = new RadioPlayer(radio);
    expect(player.element.hidden).toBe(true);
    radio.toggle();
    media.dispatchEvent(new Event('playing'));
    const toast = document.querySelector<HTMLElement>('.radio-transmission')!;
    expect(toast.hidden).toBe(false);
    expect(toast.textContent).toContain('NOW PLAYING');
    expect(toast.textContent).toContain('Blue Nebula');
    vi.advanceTimersByTime(6600);
    expect(toast.hidden).toBe(true);
    expect(player.element.hidden).toBe(false);
    radio.toggle();
    radio.toggle();
    media.dispatchEvent(new Event('playing'));
    expect(toast.hidden).toBe(true);
    media.dispatchEvent(new Event('ended'));
    media.dispatchEvent(new Event('playing'));
    expect(toast.hidden).toBe(false);
    player.dispose();
    radio.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('adjusts a selected room, presets, independent mutes and background listening without starting radio', () => {
    const atmosphere = new ShipAtmosphere(null);
    const factory = vi.fn();
    const radio = new OnboardRadio(factory);
    const selectRoom = vi.fn();
    const panel = new AtmospherePanel(atmosphere, radio, selectRoom);
    document.body.append(panel.element);
    const buttons = Array.from(panel.element.querySelectorAll('button'));
    panel.element.querySelector<HTMLButtonElement>('[aria-label="Adjust lighting in Main Corridor"]')!.click();
    expect(selectRoom).toHaveBeenLastCalledWith('corridor');
    const slider = panel.element.querySelector<HTMLInputElement>(
      '[aria-label="Cabin brightness"]',
    )!;
    slider.value = '23';
    slider.dispatchEvent(new Event('input'));
    expect(atmosphere.settings.lights.corridor.brightness).toBe(0.23);
    expect(atmosphere.settings.lights.bridge.brightness).toBe(1);
    const mute = panel.element.querySelector<HTMLButtonElement>('[aria-label="Mute Ship hum"]')!;
    expect(mute.closest('[hidden]')).not.toBeNull();
    panel.showPage('mixer');
    expect(mute.closest('[hidden]')).toBeNull();
    expect(slider.closest('[hidden]')).not.toBeNull();
    mute.click();
    expect(atmosphere.settings.hum).toBe(0);
    expect(atmosphere.settings.air).toBe(1);
    mute.click();
    expect(atmosphere.settings.hum).toBe(1);
    panel.showPage('presets');
    buttons.find((b) => b.textContent === 'Quiet Study')!.click();
    expect(atmosphere.settings.steady).toBe(true);
    expect(factory).not.toHaveBeenCalled();
    panel.dispose();
    radio.dispose();
  });
});
