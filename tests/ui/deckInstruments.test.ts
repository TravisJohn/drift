import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeckInstruments } from '../../src/ui/dashboard/deckInstruments';

describe('decorative dashboard Python playback', () => {
  let instruments: DeckInstruments;
  let media: MediaQueryList;
  beforeEach(() => {
    vi.useFakeTimers();
    media = Object.assign(new EventTarget(), { matches: false }) as MediaQueryList;
    vi.stubGlobal('matchMedia', () => media);
    instruments = new DeckInstruments('RV DRIFT');
  });
  afterEach(() => {
    instruments.dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('plays silently while active, and releases its timer on close', () => {
    expect(instruments.element.getAttribute('aria-hidden')).toBe('true');
    expect(instruments.element.textContent).toContain('PLAYBACK');
    const code = instruments.element.querySelector('.deck-code-lines')!;
    const initial = code.textContent;
    instruments.setActive(true);
    vi.advanceTimersByTime(1500);
    expect(code.textContent).not.toBe(initial);
    instruments.setActive(false);
    const stopped = code.textContent;
    vi.advanceTimersByTime(1500);
    expect(code.textContent).toBe(stopped);
    instruments.setActive(true);
    instruments.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pauses in background tabs and responds to changes in reduced motion', () => {
    instruments.setActive(true);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(1);
    Object.defineProperty(media, 'matches', { value: true, configurable: true });
    media.dispatchEvent(new Event('change'));
    expect(vi.getTimerCount()).toBe(0);
    expect(instruments.element.textContent).toContain('yield packet.signal');
  });

  it('keeps independent streams and reuses their rows during prolonged playback', () => {
    const codes = [...instruments.element.querySelectorAll('.deck-code-lines')];
    expect(codes).toHaveLength(3);
    const rows = [...instruments.element.querySelectorAll('.deck-code-lines > div')];
    const before = codes.map((code) => code.textContent);
    instruments.setActive(true);
    vi.advanceTimersByTime(20000);
    for (const [i, code] of codes.entries()) expect(code.textContent).not.toBe(before[i]);
    expect([...instruments.element.querySelectorAll('.deck-code-lines > div')]).toEqual(rows);
    expect(instruments.element.querySelectorAll('button, input, textarea')).toHaveLength(0);
  });
});
