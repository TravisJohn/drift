import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TitleScreen, type WelcomeMedia } from '../../src/ui/titleScreen';
import { welcomeBriefing } from '../../src/content/welcomeBriefing';

class Media extends EventTarget implements WelcomeMedia {
  volume = 1;
  preload: HTMLAudioElement['preload'] = '';
  currentTime = 0;
  play = vi.fn<() => Promise<void>>(() => Promise.resolve());
  pause = vi.fn();
  at(seconds: number): void {
    this.currentTime = seconds;
    this.dispatchEvent(new Event('timeupdate'));
  }
}
const button = (selector: string): HTMLButtonElement => document.querySelector(selector)!;
const text = (selector: string): string | null | undefined =>
  document.querySelector(selector)?.textContent;
const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('TitleScreen', () => {
  let screen: TitleScreen;
  let media: Media;
  let factory: ReturnType<typeof vi.fn<(url: string) => WelcomeMedia>>;
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    media = new Media();
    factory = vi.fn(() => media);
    screen = new TitleScreen(factory);
  });
  afterEach(() => {
    screen.close();
    vi.restoreAllMocks();
  });

  it('explains the experience and offers optional audio without creating or playing media', () => {
    screen.show({ onBegin: vi.fn() });
    expect(text('#title h1')).toBe('DRIFT');
    expect(text('.tagline')).toMatch(/crew sleeps/i);
    expect(text('.welcome-purpose')).toMatch(/explore.*learn/i);
    expect(text('.welcome-description')).toMatch(/autopilot/);
    expect(button('.begin').textContent).toBe('Explore freely');
    expect(button('.welcome-brief').textContent).toBe('Hear the welcome');
    expect(document.querySelector<HTMLElement>('.welcome-player')!.hidden).toBe(true);
    expect(factory).not.toHaveBeenCalled();
    expect(media.play).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button('.begin'));
  });
  it('enters synchronously from the gesture after removing the overlay, without loading audio', () => {
    const begin = vi.fn(() => expect(screen.isOpen).toBe(false));
    screen.show({ onBegin: begin });
    const enter = button('.begin');
    enter.click();
    enter.click();
    expect(begin).toHaveBeenCalledOnce();
    expect(factory).not.toHaveBeenCalled();
  });
  it('eases cursor motion, settles on exit, and ignores touch scrolling', () => {
    screen.show({ onBegin: vi.fn() });
    const root = document.querySelector<HTMLElement>('#title')!;
    const move = (x: number, y: number, pointerType = 'mouse'): void => {
      const event = new MouseEvent('pointermove', { clientX: x, clientY: y });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      root.dispatchEvent(event);
    };
    move(window.innerWidth, window.innerHeight);
    screen.updateMotion(1 / 60, false);
    expect(screen.parallax.x).toBeGreaterThan(0);
    expect(screen.parallax.x).toBeLessThan(0.1);
    for (let i = 0; i < 180; i++) screen.updateMotion(1 / 60, false);
    expect(screen.parallax.x).toBeCloseTo(1, 3);
    root.dispatchEvent(new Event('pointerleave'));
    for (let i = 0; i < 180; i++) screen.updateMotion(1 / 60, false);
    expect(screen.parallax.x).toBeCloseTo(0, 3);
    move(0, 0, 'touch');
    screen.updateMotion(1 / 60, false);
    expect(screen.parallax.x).toBeCloseTo(0, 3);
  });
  it('stops parallax immediately for reduced motion and removes listeners on close', () => {
    screen.show({ onBegin: vi.fn() });
    const root = document.querySelector<HTMLElement>('#title')!;
    const move = new MouseEvent('pointermove', { clientX: window.innerWidth, clientY: 0 });
    root.dispatchEvent(move);
    screen.updateMotion(0.1, false);
    expect(screen.parallax.x).toBeGreaterThan(0);
    screen.updateMotion(0.1, true);
    expect(screen.parallax).toEqual({ x: 0, y: 0 });
    const main = root.querySelector<HTMLElement>('.welcome-main')!;
    expect(main.style.getPropertyValue('--opening-x')).toBe('0px');
    screen.close();
    root.dispatchEvent(move);
    screen.updateMotion(0.1, false);
    expect(screen.parallax).toEqual({ x: 0, y: 0 });
    screen.show({ onBegin: vi.fn() });
    screen.updateMotion(0.1, false);
    expect(screen.parallax).toEqual({ x: 0, y: 0 });
  });
  it('keeps the explanation for returning players and displays their checkpoint', () => {
    screen.show({ onBegin: vi.fn(), dockedAt: 'Vesper Station' });
    expect(text('.welcome-checkpoint')).toContain('Vesper Station');
    expect(text('.welcome-purpose')).toMatch(/explore/i);
    expect(button('.begin').textContent).toBe('Continue voyage');
    expect(button('.welcome-brief').textContent).toBe('Hear the welcome');
  });
  it('preserves graphics notices and the readable transcript', () => {
    screen.show({ onBegin: vi.fn(), notice: 'Graphics acceleration is off.' });
    expect(text('.notice')).toBe('Graphics acceleration is off.');
    expect(document.querySelector('.notice')?.getAttribute('role')).toBe('alert');
    expect(text('.welcome-transcript')).toContain('Make yourself at home.');
  });
  it('starts the bundled original recording only on Hear the welcome and keeps the game waiting', async () => {
    const begin = vi.fn();
    screen.show({ onBegin: begin });
    button('.welcome-brief').click();
    await flush();
    expect(factory).toHaveBeenCalledWith(expect.stringContaining('drift-welcome.mp3'));
    expect(media.play).toHaveBeenCalledOnce();
    expect(begin).not.toHaveBeenCalled();
    expect(screen.isOpen).toBe(true);
    expect(button('.begin').textContent).toBe('Explore freely');
    expect(text('.welcome-caption')).toBe('Welcome aboard the Drift.');
    expect(document.querySelector('#title')?.classList.contains('briefing-playing')).toBe(true);
  });
  it('aligns captions, elapsed time and progress to the recording clock', () => {
    screen.show({ onBegin: vi.fn() });
    button('.welcome-brief').click();
    media.at(8.5);
    expect(text('.welcome-caption')).toMatch(/command deck/);
    expect(text('.welcome-time')).toBe('08 / 22 SEC');
    expect(document.querySelector<HTMLProgressElement>('progress')!.value).toBe(8.5);
    media.at(13.5);
    expect(text('.welcome-caption')).toMatch(/learning lab/);
    expect(text('.welcome-time')).toBe('13 / 22 SEC');
    expect(document.querySelector<HTMLProgressElement>('progress')!.value).toBe(13.5);
  });
  it.each(['button', 'Escape'])('stops the briefing before entering by %s', (action) => {
    const begin = vi.fn(() => {
      expect(screen.isOpen).toBe(false);
      expect(media.pause).toHaveBeenCalled();
    });
    screen.show({ onBegin: begin });
    button('.welcome-brief').click();
    if (action === 'button') button('.begin').click();
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(begin).toHaveBeenCalledOnce();
    expect(document.querySelector('#title')).toBeNull();
  });
  it('pauses on hiding and resumes at the same position, but respects manual pause', async () => {
    screen.show({ onBegin: vi.fn() });
    button('.welcome-brief').click();
    await flush();
    media.at(9);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(media.pause).toHaveBeenCalledOnce();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(media.play).toHaveBeenCalledTimes(2);
    expect(media.currentTime).toBe(9);
    button('.welcome-pause').click();
    expect(button('.welcome-pause').textContent).toBe('Resume briefing');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(media.play).toHaveBeenCalledTimes(2);
    button('.welcome-pause').click();
    expect(media.play).toHaveBeenCalledTimes(3);
    expect(media.currentTime).toBe(9);
  });
  it('finishes without entering automatically, and replays from the start', () => {
    const begin = vi.fn();
    screen.show({ onBegin: begin });
    button('.welcome-brief').click();
    media.at(welcomeBriefing.duration);
    media.dispatchEvent(new Event('ended'));
    expect(begin).not.toHaveBeenCalled();
    expect(text('.welcome-caption')).toBe('Make yourself at home.');
    expect(text('.welcome-status')).toMatch(/complete/);
    expect(button('.begin').textContent).toBe('Explore freely');
    expect(button('.welcome-brief').hidden).toBe(false);
    button('.welcome-brief').click();
    expect(media.currentTime).toBe(0);
    expect(media.play).toHaveBeenCalledTimes(2);
  });
  it('offers a transcript and working entry if playback is blocked or fails', async () => {
    media.play.mockRejectedValueOnce(new Error('blocked'));
    const begin = vi.fn();
    screen.show({ onBegin: begin });
    button('.welcome-brief').click();
    await flush();
    expect(text('.welcome-status')).toMatch(/Voice unavailable/);
    expect(document.querySelector<HTMLDetailsElement>('details')!.open).toBe(true);
    expect(button('.welcome-brief').textContent).toBe('Try briefing again');
    button('.begin').click();
    expect(begin).toHaveBeenCalledOnce();
  });
  it('cleans up and ignores late media events and pending playback when disposed', async () => {
    let reject!: (error: Error) => void;
    media.play.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, fail) => {
          reject = fail;
        }),
    );
    const begin = vi.fn();
    screen.show({ onBegin: begin });
    button('.welcome-brief').click();
    screen.close();
    reject(new Error('interrupted'));
    await flush();
    media.at(15);
    media.dispatchEvent(new Event('ended'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(begin).not.toHaveBeenCalled();
    expect(media.play).toHaveBeenCalledOnce();
    expect(document.querySelector('#title')).toBeNull();
  });
  it('does not turn an interrupted playback promise into an error after manual pause', async () => {
    let reject!: (error: Error) => void;
    media.play.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, fail) => {
          reject = fail;
        }),
    );
    screen.show({ onBegin: vi.fn() });
    button('.welcome-brief').click();
    button('.welcome-pause').click();
    reject(new Error('interrupted'));
    await flush();
    expect(text('.welcome-status')).toBe('Transmission paused');
    expect(document.querySelector<HTMLDetailsElement>('.welcome-transcript')!.open).toBe(false);
  });
  it('keeps keyboard focus within the welcome dialog', () => {
    screen.show({ onBegin: vi.fn() });
    const summary = document.querySelector<HTMLElement>('summary')!;
    button('.begin').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(summary);
    summary.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(button('.begin'));
  });
  it('blocks movement keys from reaching the game and removes that handler on close', () => {
    const gameKey = vi.fn();
    window.addEventListener('keydown', gameKey);
    try {
      screen.show({ onBegin: vi.fn() });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
      expect(gameKey).not.toHaveBeenCalled();
      screen.close();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
      expect(gameKey).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener('keydown', gameKey);
    }
  });

  it('keeps the unavailable tour and newcomer preview out of the live entry flow', () => {
    screen.show({ onBegin: vi.fn(), dockedAt: 'Anchorage Point' });
    expect(button('.welcome-guided').hidden).toBe(true);
    expect(document.querySelector('.welcome-preview')).toBeNull();
    expect(text('.welcome-description')).not.toContain('First Watch');
  });

  it('supports a future guided entry without loading welcome audio, and closes first', () => {
    const onBegin = vi.fn();
    const onFirstWatch = vi.fn(() => {
      expect(screen.isOpen).toBe(false);
      expect(document.documentElement.classList.contains('at-opening')).toBe(false);
    });
    screen.show({ onBegin, onFirstWatch });
    const guided = button('.welcome-guided');
    expect(guided.hidden).toBe(false);
    expect(document.activeElement).toBe(guided);
    guided.click();
    guided.click();
    expect(onFirstWatch).toHaveBeenCalledOnce();
    expect(onBegin).not.toHaveBeenCalled();
    expect(factory).not.toHaveBeenCalled();
  });

  it('previews newcomer labels without altering the save, including after welcome playback', () => {
    const checkpoint = JSON.stringify({
      locationId: 'vesper',
      vesperRecovered: true,
      companions: [1],
    });
    localStorage.setItem('drift.checkpoint.v1', checkpoint);
    try {
      screen.show({ onBegin: vi.fn(), onFirstWatch: vi.fn(), dockedAt: 'Vesper Station' });
      button('.welcome-preview').click();
      expect(button('.begin').textContent).toBe('Explore freely');
      expect(text('.welcome-checkpoint')).toContain('Your saved voyage is kept');
      button('.welcome-brief').click();
      media.at(welcomeBriefing.duration);
      media.dispatchEvent(new Event('ended'));
      expect(button('.begin').textContent).toBe('Explore freely');
      button('.welcome-preview').click();
      expect(button('.begin').textContent).toBe('Continue voyage');
      expect(text('.welcome-checkpoint')).toContain('Vesper Station');
      expect(localStorage.getItem('drift.checkpoint.v1')).toBe(checkpoint);
    } finally {
      localStorage.removeItem('drift.checkpoint.v1');
    }
  });

  it('keeps newcomer preview active after an audio error and supports initial preview mode', async () => {
    screen.show({
      onBegin: vi.fn(),
      onFirstWatch: vi.fn(),
      dockedAt: 'Vesper Station',
      previewFirstTime: true,
    });
    expect(button('.begin').textContent).toBe('Explore freely');
    media.play.mockRejectedValueOnce(new Error('offline'));
    button('.welcome-brief').click();
    await flush();
    expect(button('.begin').textContent).toBe('Explore freely');
  });

  it('pauses when About is collapsed and waits for explicit resume after reopening it', async () => {
    screen.show({ onBegin: vi.fn() });
    button('.welcome-brief').click();
    await flush();
    const about = document.querySelector<HTMLDetailsElement>('.welcome-about')!;
    media.at(7);
    about.open = false;
    about.dispatchEvent(new Event('toggle'));
    expect(media.pause).toHaveBeenCalledOnce();
    expect(text('.welcome-status')).toBe('Transmission paused');
    about.open = true;
    about.dispatchEvent(new Event('toggle'));
    expect(media.play).toHaveBeenCalledOnce();
    button('.welcome-pause').click();
    expect(media.play).toHaveBeenCalledTimes(2);
    expect(media.currentTime).toBe(7);
  });

  it('keeps focus in the dialog when nested details are expanded or collapsed', () => {
    screen.show({ onBegin: vi.fn() });
    const about = document.querySelector<HTMLDetailsElement>('.welcome-about')!;
    const transcript = document.querySelector<HTMLDetailsElement>('.welcome-transcript')!;
    const first = button('.begin');
    about.open = true;
    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(transcript.querySelector('summary'));
    transcript
      .querySelector('summary')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(first);
    about.open = false;
    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(about.querySelector('summary'));
  });

  it('does not play until the document is visible, and removes opening state on disposal', async () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    screen.show({ onBegin: vi.fn() });
    button('.welcome-brief').click();
    expect(media.play).not.toHaveBeenCalled();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(media.play).toHaveBeenCalledOnce();
    screen.close();
    expect(document.documentElement.classList.contains('at-opening')).toBe(false);
  });
});
