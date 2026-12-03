import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ParetoPuzzle } from '../../src/learning/paretoPuzzle';
import { correctParetoSelection, cumulativeShares } from '../../src/content/training/pareto';

describe('Pareto learning station', () => {
  let puzzle: ParetoPuzzle;
  let body: HTMLElement;
  const host = { complete: vi.fn(), close: vi.fn() };
  const click = (text: string): void => {
    const button = [...body.querySelectorAll('button')].find((node) => node.textContent === text);
    if (!button) throw new Error(`Missing button: ${text}`);
    button.click();
  };
  const reveal = (): void => click('Reveal message');
  const pick = (id: string): HTMLButtonElement =>
    body.querySelector<HTMLButtonElement>(`button[data-fault="${id}"]`)!;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    body = document.createElement('div');
    document.body.append(body);
    puzzle = new ParetoPuzzle();
    puzzle.mount(body, host);
  });
  afterEach(() => {
    puzzle.unmount();
    body.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('introduces the station, streams one message and supports instant reveal', () => {
    expect(body.querySelector('.computer-message')!.textContent).toBe('');
    vi.advanceTimersByTime(48);
    expect(body.querySelector('.computer-message')!.textContent).toBe('Welcome ');
    reveal();
    expect(body.querySelector('[role="status"]')!.textContent).toContain('Welcome aboard');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('teaches three ideas in order without advancing itself', () => {
    click('Learn the basics');
    reveal();
    expect(body.querySelector('svg')!.dataset.focus).toBe('bars');
    vi.advanceTimersByTime(30000);
    expect(body.querySelector('h3')!.textContent).toBe('Read the bars');
    click('Continue');
    reveal();
    expect(body.querySelector('svg')!.dataset.focus).toBe('order');
    click('Continue');
    reveal();
    expect(body.querySelector('svg')!.dataset.focus).toBe('line');
    expect(body.querySelector('.computer-message')!.textContent).toContain('68%');
    click('Try the activity');
    expect(body.querySelector('.selection-count')!.textContent).toBe('0 of 2 selected');
  });

  it('accepts exactly two selections through chart or equivalent buttons, with retry and hints', () => {
    click('Try the activity');
    pick('sensors').click();
    body
      .querySelector<SVGElement>('g[data-fault="comms"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    pick('power').click();
    expect(body.querySelector('.selection-count')!.textContent).toBe('2 of 2 selected');
    click('Check answer');
    reveal();
    expect(body.querySelector('.computer-message')!.textContent).toContain('missing');
    expect(host.complete).not.toHaveBeenCalled();
    click('Give me a hint');
    reveal();
    expect(body.querySelector('.computer-message')!.textContent).toContain('two tallest');
    pick('comms').click();
    pick('cooling').click();
    expect(body.querySelector('g[data-fault="cooling"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    click('Check answer');
    reveal();
    expect(body.querySelector('.computer-message')!.textContent).toContain('68 of the 100');
    expect(body.querySelector('.computer-message')!.textContent).toContain(
      'dangerous or expensive',
    );
    expect(host.complete).not.toHaveBeenCalled();
    click('Return to the room');
    expect(host.complete).toHaveBeenCalledOnce();
  });

  it('cancels all streaming on navigation and unmount, and starts a fresh visit', () => {
    click('Learn the basics');
    // Flush jsdom's zero-delay focus/selector bookkeeping, leaving the stream.
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(1);
    puzzle.unmount();
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(body.childElementCount).toBe(0);
    vi.advanceTimersByTime(20000);
    expect(body.childElementCount).toBe(0);
    puzzle.mount(body, host);
    expect(body.querySelector('h3')!.textContent).toBe('Reading a Pareto chart');
  });

  it('reveals messages immediately when reduced motion is requested', () => {
    puzzle.unmount();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    puzzle.mount(body, host);
    expect(body.querySelector('.computer-message')!.textContent).toContain('Welcome aboard');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Pareto calculations', () => {
  it('calculates cumulative percentages from counts rather than a fixed percentage rule', () => {
    expect(cumulativeShares([44, 24, 16, 10, 6])).toEqual([44, 68, 84, 94, 100]);
    expect(cumulativeShares([3, 1])).toEqual([75, 100]);
    expect(correctParetoSelection(new Set(['cooling', 'sensors']))).toBe(true);
    expect(correctParetoSelection(new Set(['cooling', 'comms']))).toBe(false);
    expect(correctParetoSelection(new Set(['sensors']))).toBe(false);
  });
  it('rejects missing, negative or non-finite data', () => {
    for (const counts of [[], [0, 0], [-1, 2], [NaN], [Infinity]]) {
      expect(() => cumulativeShares(counts)).toThrow();
    }
  });
});
