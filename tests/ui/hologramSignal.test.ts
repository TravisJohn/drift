import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HologramSignal } from '../../src/ui/learning/hologramSignal';

describe('terminal signal lifetime', () => {
  let root: HTMLElement;
  let button: HTMLButtonElement;
  let signal: HologramSignal;
  let motion: EventTarget & { matches: boolean };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    motion = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', () => motion);
    root = document.createElement('div');
    root.innerHTML =
      '<div class="panel holo"><span>44 incidents</span></div><button>Test signal</button>';
    document.body.append(root);
    button = root.querySelector('button')!;
    signal = new HologramSignal(root, button);
  });
  afterEach(() => {
    signal.dispose();
    root.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it('clears a preview burst without changing the report and leaves no timers after disposal', () => {
    button.click();
    expect(root.querySelector('.signal-glitch')).not.toBeNull();
    expect(root.querySelector('span')!.textContent).toBe('44 incidents');
    vi.advanceTimersByTime(340);
    expect(root.querySelector('.signal-glitch')).toBeNull();
    signal.dispose();
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(30000);
    expect(root.querySelector('.signal-glitch')).toBeNull();
  });
  it('stops immediately when reduced motion is enabled and prevents further previews', () => {
    signal.preview();
    motion.matches = true;
    motion.dispatchEvent(new Event('change'));
    expect(button.disabled).toBe(true);
    expect(root.querySelector('.signal-glitch')).toBeNull();
    signal.preview();
    vi.advanceTimersByTime(30000);
    expect(root.querySelector('.signal-glitch')).toBeNull();
  });
  it('keeps room view steady and clears an active burst when the tab becomes hidden', () => {
    root.classList.add('terminal-room-only');
    signal.preview();
    expect(root.querySelector('.signal-glitch')).toBeNull();
    root.classList.remove('terminal-room-only');
    signal.preview();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(root.querySelector('.signal-glitch')).toBeNull();
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
