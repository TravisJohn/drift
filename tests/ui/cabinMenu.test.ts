import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showCabinMenu } from '../../src/ui/cabinMenu';
import { PROGRESS_KEY } from '../../src/state/gameProgress';

describe('cabin landing', () => {
  let dispose: (() => void) | undefined;
  let reduced: MediaQueryList;
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    frames = new Map();
    nextFrame = 0;
    reduced = Object.assign(new EventTarget(), { matches: false }) as MediaQueryList;
    vi.stubGlobal('matchMedia', () => reduced);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.set(++nextFrame, cb);
      return nextFrame;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    vi.stubGlobal(
      'Audio',
      vi.fn(() => {
        throw new Error('Unexpected autoplay');
      }),
    );
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  });
  afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });
  it('keeps the saved voyage and launches free exploration from the gesture, cleaning up motion', () => {
    const saved = JSON.stringify({ locationId: 'cinder', vesperRecovered: false, companions: [] });
    localStorage.setItem(PROGRESS_KEY, saved);
    const launch = vi.fn();
    dispose = showCabinMenu(launch);
    expect(document.querySelector('.begin')?.textContent).toBe('Continue voyage');
    expect(localStorage.getItem(PROGRESS_KEY)).toBe(saved);
    expect(Audio).not.toHaveBeenCalled();
    expect(frames.size).toBe(1);
    document.querySelector<HTMLButtonElement>('.begin')!.click();
    expect(launch).toHaveBeenCalledExactlyOnceWith('free');
    expect(document.querySelector('.cabin-menu')).toBeNull();
    expect(frames.size).toBe(0);
    document.dispatchEvent(new Event('visibilitychange'));
    reduced.dispatchEvent(new Event('change'));
    expect(frames.size).toBe(0);
    expect(localStorage.getItem(PROGRESS_KEY)).toBe(saved);
  });
  it.each([
    [0.1, 'stars'],
    [0.5, 'nebula'],
    [0.9, 'planet'],
  ] as const)(
    'chooses %s on a fresh visit, ignoring an old saved window choice',
    (sample, expected) => {
      localStorage.setItem('drift.cabin-window.v1', 'planet');
      vi.spyOn(Math, 'random').mockReturnValue(sample);
      dispose = showCabinMenu(vi.fn());
      expect(document.querySelector<HTMLElement>('.cabin-menu')!.dataset.windowView).toBe(expected);
      document.querySelector<HTMLButtonElement>('[data-view="stars"]')!.click();
      expect(document.querySelector<HTMLElement>('.cabin-menu')!.dataset.windowView).toBe('stars');
      // The next opening samples again; the visit's manual selection is not persisted.
      dispose();
      dispose = showCabinMenu(vi.fn());
      expect(document.querySelector<HTMLElement>('.cabin-menu')!.dataset.windowView).toBe(expected);
    },
  );
  it('honours reduced motion before the first frame and while the preference changes', () => {
    Object.assign(reduced, { matches: true });
    dispose = showCabinMenu(vi.fn());
    const motion = document.querySelector<HTMLButtonElement>('.cabin-motion')!;
    expect(motion.disabled).toBe(true);
    expect(frames.size).toBe(0);
    Object.assign(reduced, { matches: false });
    reduced.dispatchEvent(new Event('change'));
    expect(motion.disabled).toBe(false);
    expect(frames.size).toBe(1);
    Object.assign(reduced, { matches: true });
    reduced.dispatchEvent(new Event('change'));
    expect(frames.size).toBe(0);
    expect(
      document.querySelector<HTMLElement>('.cabin-menu')!.style.getPropertyValue('--cabin-x'),
    ).toBe('0px');
  });
  it('keeps a user pause across visibility changes and offers the guided entry', () => {
    const launch = vi.fn();
    dispose = showCabinMenu(launch);
    const motion = document.querySelector<HTMLButtonElement>('.cabin-motion')!;
    motion.click();
    expect(frames.size).toBe(0);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(frames.size).toBe(0);
    motion.click();
    expect(frames.size).toBe(1);
    document.querySelector<HTMLButtonElement>('.welcome-guided')!.click();
    expect(launch).toHaveBeenCalledExactlyOnceWith('guided');
    expect(frames.size).toBe(0);
  });
  it('keeps a usable menu after a boarding error and allows a retry', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const launch = vi.fn().mockImplementationOnce(() => {
      throw new Error('WebGL unavailable');
    });
    dispose = showCabinMenu(launch);
    document.querySelector<HTMLButtonElement>('.begin')!.click();
    expect(document.querySelector('.notice')?.textContent).toContain('could not start');
    expect(document.querySelector('.cabin-motion')).not.toBeNull();
    document.querySelector<HTMLButtonElement>('.begin')!.click();
    expect(launch).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.cabin-menu')).toBeNull();
    expect(frames.size).toBe(0);
  });
});
