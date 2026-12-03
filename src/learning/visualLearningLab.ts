import { chartLessons } from '../content/training/charts';
import { ChartPuzzle } from './chartPuzzle';
import { ParetoPuzzle } from './paretoPuzzle';
import type { PuzzleHost, PuzzleModule } from './puzzleModule';

export const chartLibrary = [
  { id: 'pareto', name: 'Pareto chart' },
  ...chartLessons.map((lesson) => ({ id: lesson.id, name: lesson.name })),
] as const;

/** One terminal and camera, ten independently mounted activities. Stable registry id. */
export class VisualLearningLab implements PuzzleModule {
  readonly id = 'visual-pareto';
  readonly title = 'Visual Learning Lab';
  private body: HTMLElement | null = null;
  private active: PuzzleModule | null = null;
  private index = 0;

  mount(body: HTMLElement, host: PuzzleHost): void {
    if (this.body) throw new Error('VisualLearningLab: already mounted');
    this.body = body;
    this.index = 0;
    body.classList.add('chart-library-host');
    const nav = document.createElement('nav');
    nav.className = 'chart-library';
    nav.setAttribute('aria-label', 'Chart library navigation');
    const label = document.createElement('label');
    label.textContent = 'CHART LIBRARY';
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Chart library');
    chartLibrary.forEach((chart, i) => {
      const option = document.createElement('option');
      option.value = chart.id;
      option.textContent = `${String(i + 1).padStart(2, '0')} / ${chart.name}`;
      select.append(option);
    });
    label.append(select);
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.textContent = '‹';
    previous.setAttribute('aria-label', 'Previous chart');
    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = '›';
    next.setAttribute('aria-label', 'Next chart');
    const count = document.createElement('output');
    count.className = 'chart-library-count';
    count.setAttribute('aria-live', 'polite');
    const lessonBody = document.createElement('div');
    lessonBody.className = 'chart-lesson-body visual-learning';
    const show = (index: number) => {
      this.active?.unmount();
      this.index = index;
      this.active = index === 0 ? new ParetoPuzzle() : new ChartPuzzle(chartLessons[index - 1]!);
      select.value = chartLibrary[index]!.id;
      count.textContent = `${String(index + 1).padStart(2, '0')} / ${chartLibrary.length}`;
      previous.disabled = index === 0;
      next.disabled = index === chartLibrary.length - 1;
      this.active.mount(lessonBody, host);
    };
    select.addEventListener('change', () =>
      show(chartLibrary.findIndex((chart) => chart.id === select.value)),
    );
    previous.addEventListener('click', () => {
      if (this.index > 0) show(this.index - 1);
    });
    next.addEventListener('click', () => {
      if (this.index < chartLibrary.length - 1) show(this.index + 1);
    });
    nav.append(label, previous, count, next);
    body.append(nav, lessonBody);
    show(0);
  }
  unmount(): void {
    this.active?.unmount();
    this.active = null;
    this.body?.replaceChildren();
    this.body?.classList.remove('chart-library-host');
    this.body = null;
  }
}
