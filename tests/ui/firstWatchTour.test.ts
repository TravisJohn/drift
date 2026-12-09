import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirstWatch } from '../../src/state/firstWatch';
import { FirstWatchTour, type TourContext } from '../../src/ui/firstWatchTour';
import type { WelcomeMedia } from '../../src/ui/titleScreen';

class Media extends EventTarget implements WelcomeMedia {
  volume = 1;
  preload: HTMLAudioElement['preload'] = '';
  currentTime = 0;
  paused = true;
  play = vi.fn(() => {
    this.paused = false;
    return Promise.resolve();
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
}
const context: TourContext = { suspended: false, blocked: false, level: 1, dashboardOpen: false };
const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};
const click = (name: string): void => {
  const button = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#first-watch button'),
  ).find((b) => b.textContent === name);
  expect(button, name).toBeDefined();
  button!.click();
};

describe('First Watch action gates', () => {
  it('waits for each real action, accumulates movement and never advances on time alone', () => {
    const state = new FirstWatch();
    state.start();
    expect(state.observe({})).toBe(false);
    state.observe({ deckOpen: true, learningOpen: true, movedMetres: 100 });
    expect(state.step?.id).toBe('look');
    state.observe({ lookPixels: 20 });
    state.observe({ lookPixels: 16 });
    expect(state.step?.id).toBe('move');
    state.observe({ movedMetres: 0.4 });
    state.observe({ movedMetres: 0.31 });
    expect(state.step?.id).toBe('deck');
    state.observe({ deckOpen: true });
    expect(state.step?.id).toBe('course');
    state.observe({ underway: false });
    expect(state.step?.id).toBe('course');
    state.observe({ underway: true });
    expect(state.step?.id).toBe('atmosphere');
    state.observe({ atmosphereOpen: true });
    expect(state.step?.id).toBe('logbook');
    state.observe({ logbookOpen: true });
    expect(state.step?.id).toBe('training');
    state.observe({ learningOpen: true });
    expect(state.step?.id).toBe('complete');
    expect(state.observe({ learningOpen: true })).toBe(false);
    state.close();
    expect(state.step).toBeNull();
  });
});

describe('First Watch guidance and audio lifecycle', () => {
  let tour: FirstWatchTour;
  let clips: Media[];
  const restore = vi.fn(),
    releaseKeys = vi.fn();
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    clips = [];
    tour = new FirstWatchTour(
      () => {
        const media = new Media();
        clips.push(media);
        return media;
      },
      restore,
      releaseKeys,
    );
  });
  afterEach(() => {
    tour.close();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('shows one caption and only advances by an observed action or explicit skip', async () => {
    tour.start();
    await flush();
    expect(tour.isSpeaking).toBe(true);
    expect(document.querySelector('.tour-caption')?.textContent).toContain('right mouse');
    clips[0]!.dispatchEvent(new Event('ended'));
    tour.update({}, context);
    expect(tour.state.step?.id).toBe('look');
    tour.update({ lookPixels: 40 }, context);
    await flush();
    expect(tour.state.step?.id).toBe('move');
    expect(clips[0]!.paused).toBe(true);
    click('Skip step');
    expect(tour.state.step?.id).toBe('deck');
    expect(restore).toHaveBeenCalledOnce();
  });
  it('respects saved announcement volume before creating audio, then permits text-only completion', () => {
    tour.start(document.body, { ...context, level: 0 });
    expect(clips).toHaveLength(0);
    for (let i = 0; i < 7; i++) click('Skip step');
    expect(tour.state.step?.id).toBe('complete');
    expect(tour.isActive).toBe(true);
    click('Explore the ship');
    expect(tour.isActive).toBe(false);
    expect(localStorage.getItem('drift.first-watch.v1')).toBe('completed');
  });
  it('keeps manual voice mute across steps, priority interruptions and replaying the tour', async () => {
    tour.start();
    await flush();
    click('Voice on');
    tour.update({ lookPixels: 40 }, context);
    tour.interrupt();
    tour.update({}, context);
    await flush();
    expect(tour.isSpeaking).toBe(false);
    expect(clips).toHaveLength(1);
    tour.start();
    expect(clips).toHaveLength(1);
    expect(document.querySelector('.tour-status')?.textContent).toContain('Voice off');
    click('Voice off');
    await flush();
    expect(tour.isSpeaking).toBe(true);
  });
  it('stops lower-priority cabin speech before starting or replaying a guide clip', () => {
    const order: string[] = [];
    const media = new Media();
    media.play.mockImplementation(() => {
      order.push('guide');
      return Promise.resolve();
    });
    tour.close();
    tour = new FirstWatchTour(
      () => media,
      undefined,
      undefined,
      () => order.push('pause cabin'),
    );
    tour.start();
    expect(order).toEqual(['pause cabin', 'guide']);
    click('Replay voice');
    expect(order).toEqual(['pause cabin', 'guide', 'pause cabin', 'guide']);
  });

  it('pauses for operational speech and resumes at its existing position', async () => {
    tour.start();
    await flush();
    clips[0]!.currentTime = 2;
    tour.interrupt();
    expect(clips[0]!.paused).toBe(true);
    tour.update({}, { ...context, blocked: true });
    expect(document.querySelector('.tour-status')?.textContent).toContain('Ship announcement');
    tour.update({}, context);
    await flush();
    expect(clips[0]!.currentTime).toBe(2);
    expect(tour.isSpeaking).toBe(true);
    click('Replay voice');
    expect(clips[0]!.currentTime).toBe(0);
  });
  it('cannot start a deferred clip after mute, close, or a step replacement', async () => {
    let resolve!: () => void;
    const delayed = new Media();
    delayed.play.mockImplementation(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    tour.close();
    tour = new FirstWatchTour(() => delayed);
    tour.start();
    expect(tour.hasVoice).toBe(true);
    expect(tour.isSpeaking).toBe(false);
    click('Voice on');
    resolve();
    await flush();
    expect(delayed.paused).toBe(true);
    click('Voice off');
    const finish = resolve;
    tour.close();
    finish();
    await flush();
    expect(delayed.paused).toBe(true);
    tour = new FirstWatchTour(() => delayed);
    tour.start();
    const old = resolve;
    click('Skip step');
    old();
    await flush();
    expect(tour.state.step?.id).toBe('move');
    tour.close();
  });
  it('pauses on hide and pause, ignores actions while suspended, then resumes explicitly', async () => {
    tour.start();
    await flush();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clips[0]!.paused).toBe(true);
    expect(document.querySelector<HTMLElement>('#first-watch')!.hidden).toBe(true);
    tour.update({ lookPixels: 100 }, { ...context, suspended: true });
    expect(tour.state.step?.id).toBe('look');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    tour.update({}, context);
    await flush();
    expect(tour.isSpeaking).toBe(true);
    tour.suspend();
    expect(tour.isSpeaking).toBe(false);
  });
  it('falls back to captions on rejected playback, and Replay can recover', async () => {
    const failed = new Media();
    failed.play.mockRejectedValueOnce(new Error('offline'));
    tour.close();
    tour = new FirstWatchTour(() => failed);
    tour.start();
    await flush();
    expect(tour.hasVoice).toBe(false);
    expect(document.querySelector('.tour-status')?.textContent).toContain('Voice unavailable');
    expect(document.querySelector('.tour-caption')?.textContent).toContain('look around');
    click('Replay voice');
    await flush();
    expect(tour.isSpeaking).toBe(true);
  });
  it('mounts in the active modal, highlights its tab, and removes decorations/listeners on close', () => {
    const modal = document.createElement('div');
    const tab = document.createElement('button');
    tab.id = 'dashboard-tab-navigation';
    modal.append(tab);
    document.body.append(modal);
    tour.start();
    for (let i = 0; i < 3; i++) click('Skip step');
    tour.update({}, { ...context, dashboardOpen: true, host: modal });
    expect(modal.contains(document.querySelector('#first-watch'))).toBe(true);
    expect(tab.classList.contains('first-watch-target')).toBe(true);
    tour.suspend();
    expect(tab.classList.contains('first-watch-target')).toBe(false);
    tour.close();
    expect(document.documentElement.classList.contains('on-first-watch')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--first-watch-height')).toBe('');
    const pauses = clips[0]!.pause.mock.calls.length;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clips[0]!.pause).toHaveBeenCalledTimes(pauses);
  });
  it('minimises without stopping the tour, prevents control-key leaks and retains native Tab/Escape', () => {
    const keyListener = vi.fn();
    document.addEventListener('keydown', keyListener);
    tour.start();
    click('Minimise guide');
    expect(document.querySelector('#first-watch')?.classList.contains('tour-compact')).toBe(true);
    click('Expand guide');
    const button = document.querySelector<HTMLButtonElement>('#first-watch button')!;
    button.focus();
    expect(releaseKeys).toHaveBeenCalled();
    button.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    expect(keyListener).not.toHaveBeenCalled();
    button.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', bubbles: true }));
    button.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
    expect(keyListener).toHaveBeenCalledTimes(2);
    button.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
    expect(keyListener).toHaveBeenCalledTimes(3);
    const modal = document.createElement('div');
    document.body.append(modal);
    tour.update({}, { ...context, dashboardOpen: true, host: modal });
    button.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
    expect(keyListener).toHaveBeenCalledTimes(3);
    document.removeEventListener('keydown', keyListener);
    click('Skip guide');
    expect(localStorage.getItem('drift.first-watch.v1')).toBeNull();
  });
});
