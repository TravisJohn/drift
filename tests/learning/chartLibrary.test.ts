import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chartLessons } from '../../src/content/training/charts';
import { VisualLearningLab, chartLibrary } from '../../src/learning/visualLearningLab';
import { renderLearningChart } from '../../src/learning/chartRenderer';

describe('ten-chart learning archive', () => {
  let lab: VisualLearningLab;
  let body: HTMLElement;
  const host = { complete: vi.fn(), close: vi.fn() };
  const click = (text: string) => {
    const found = [...body.querySelectorAll('button')].find((b) => b.textContent === text);
    if (!found) throw new Error(`Missing button: ${text}`);
    found.click();
  };
  const selectChart = (id: string) => {
    const select = body.querySelector('select')!;
    select.value = id;
    select.dispatchEvent(new Event('change'));
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    body = document.createElement('div');
    document.body.append(body);
    lab = new VisualLearningLab();
    lab.mount(body, host);
  });
  afterEach(() => {
    lab.unmount();
    body.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('navigates all ten distinct charts directly and through bounded previous/next controls', () => {
    expect(chartLibrary).toHaveLength(10);
    expect(new Set(chartLibrary.map((c) => c.id)).size).toBe(10);
    expect(body.querySelectorAll('option')).toHaveLength(10);
    const previous = body.querySelector<HTMLButtonElement>('[aria-label="Previous chart"]')!;
    const next = body.querySelector<HTMLButtonElement>('[aria-label="Next chart"]')!;
    expect(previous.disabled).toBe(true);
    next.click();
    expect(body.querySelector('svg')!.dataset.chart).toBe('learning-curve');
    expect(body.querySelector('output')!.textContent).toBe('02 / 10');
    previous.click();
    expect(body.querySelector('.pareto-chart')).not.toBeNull();
    for (const l of chartLessons) {
      selectChart(l.id);
      expect(body.querySelector('svg')!.dataset.chart).toBe(l.chart.kind);
    }
    expect(next.disabled).toBe(true);
    expect(previous.disabled).toBe(false);
    expect(host.complete).not.toHaveBeenCalled();
  });

  it.each([
    ['learning-curve', 'gap', '13 percentage-point gap'],
    ['confusion-matrix', 'missed', '2 missed hazards'],
    ['roc', 'left', 'Top left'],
    ['precision-recall', 'warnings', '40 in every 100 warnings'],
    ['residual', 'under', '12 L'],
    ['box', 'a', '28 minutes'],
    ['correlation', 'fuel', '+0.90'],
    ['calibration', 'over', '70% predicted versus 45% observed'],
    ['importance', 'vibration', '12 percentage points'],
  ])(
    'teaches, retries and explains %s without prematurely closing the station',
    (id, answer, explanation) => {
      selectChart(id);
      click('Learn the basics');
      expect(body.querySelector('.lesson-meta')!.textContent).toContain('1 / 3');
      click('Continue');
      click('Continue');
      expect(body.querySelector('.lesson-meta')!.textContent).toContain('3 / 3');
      click('Try the activity');
      const check = body.querySelector<HTMLButtonElement>('[data-action="check"]')!;
      expect(check.disabled).toBe(true);
      body
        .querySelector<HTMLButtonElement>(`[data-answer]:not([data-answer="${answer}"])`)!
        .click();
      click('Check answer');
      expect(body.querySelector('.lesson-heading')!.textContent).not.toBe('You read the signal');
      click('Give me a hint');
      expect(body.querySelector('.computer-message')!.textContent).not.toBe('');
      body.querySelector<HTMLButtonElement>(`[data-answer="${answer}"]`)!.click();
      click('Check answer');
      expect(body.querySelector('.lesson-heading')!.textContent).toBe('You read the signal');
      expect(body.querySelector('.computer-message')!.textContent).toContain(explanation);
      expect(host.complete).not.toHaveBeenCalled();
      click('Return to the room');
      expect(host.complete).toHaveBeenCalledOnce();
    },
  );

  it('cancels the old streaming message on chart switches and releases all lesson timers on exit', () => {
    lab.unmount();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    lab.mount(body, host);
    selectChart('calibration');
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(1);
    selectChart('confusion-matrix');
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(1);
    lab.unmount();
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(30000);
    expect(body.childElementCount).toBe(0);
  });
});

describe('numeric chart meaning', () => {
  it('plots the actual training/validation endpoints and keeps different ROC and calibration references', () => {
    const learning = renderLearningChart(chartLessons[0]!.chart);
    expect(
      learning
        .querySelector('[data-series="training"] circle:last-of-type')!
        .getAttribute('data-y'),
    ).toBe('11');
    expect(
      learning
        .querySelector('[data-series="validation"] circle:last-of-type')!
        .getAttribute('data-y'),
    ).toBe('24');
    const roc = renderLearningChart(chartLessons.find((l) => l.id === 'roc')!.chart);
    const calibration = renderLearningChart(
      chartLessons.find((l) => l.id === 'calibration')!.chart,
    );
    expect(roc.getAttribute('aria-label')).toContain('random ranking');
    expect(calibration.getAttribute('aria-label')).toContain('perfect calibration');
  });
  it('keeps actual/predicted orientation, correlation symmetry and valid quartile/whisker ordering', () => {
    const matrix = chartLessons.find((l) => l.id === 'confusion-matrix')!.chart;
    if (matrix.kind !== 'confusion') throw new Error('Wrong chart kind');
    expect(matrix.values.flat().reduce((sum, n) => sum + n, 0)).toBe(100);
    const svg = renderLearningChart(matrix, 'missed');
    expect(svg.querySelector('[data-cell="1-0"]')!.getAttribute('aria-label')).toBe(
      'Hazard, Normal: 2',
    );
    const correlation = chartLessons.find((l) => l.id === 'correlation')!.chart;
    if (correlation.kind !== 'correlation') throw new Error('Wrong chart kind');
    correlation.values.forEach((row, r) =>
      row.forEach((value, c) => expect(value).toBe(correlation.values[c]![r])),
    );
    const box = chartLessons.find((l) => l.id === 'box')!.chart;
    if (box.kind !== 'box') throw new Error('Wrong chart kind');
    for (const g of box.groups) {
      expect([g.low, g.q1, g.median, g.q3, g.high]).toEqual(
        [g.low, g.q1, g.median, g.q3, g.high].sort((a, b) => a - b),
      );
      expect(
        g.outliers.every((v) => v > g.q3 + 1.5 * (g.q3 - g.q1) || v < g.q1 - 1.5 * (g.q3 - g.q1)),
      ).toBe(true);
    }
  });
});
