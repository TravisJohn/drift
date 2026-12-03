import { correctParetoSelection, cumulativeShares, paretoLesson } from '../content/training/pareto';
import type { PuzzleHost, PuzzleModule } from './puzzleModule';

const SVG_NS = 'http://www.w3.org/2000/svg';
type Mode = 'welcome' | 'learn' | 'activity';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function button(text: string, action: () => void, className = ''): HTMLButtonElement {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

/** A single authored lesson. No network, score pressure, or generated tutoring. */
export class ParetoPuzzle implements PuzzleModule {
  readonly id = 'visual-pareto';
  readonly title = 'Visual Learning Lab';
  private body: HTMLElement | null = null;
  private host: PuzzleHost | null = null;
  private mode: Mode = 'welcome';
  private step = 0;
  private selected = new Set<string>();
  private solved = false;
  private timer: number | null = null;
  private reveal: (() => void) | null = null;

  mount(body: HTMLElement, host: PuzzleHost): void {
    if (this.body) throw new Error('ParetoPuzzle: already mounted');
    this.body = body;
    this.host = host;
    this.mode = 'welcome';
    this.step = 0;
    this.selected.clear();
    this.solved = false;
    this.render();
  }

  unmount(): void {
    this.stopStream();
    this.body?.replaceChildren();
    this.body = null;
    this.host = null;
  }

  private stopStream(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.reveal = null;
  }

  private go(mode: Mode): void {
    this.mode = mode;
    this.render();
    this.body?.querySelector<HTMLElement>('.lesson-heading')?.focus();
  }

  private render(): void {
    if (!this.body) return;
    this.stopStream();
    const body = this.body;
    body.replaceChildren();
    body.classList.add('visual-learning');
    const nav = el('nav', 'lesson-nav');
    nav.setAttribute('aria-label', 'Learning station');
    for (const [mode, label] of [
      ['welcome', 'Station'],
      ['learn', 'Learn'],
      ['activity', 'Activity'],
    ] as const) {
      const item = button(label, () => this.go(mode));
      item.setAttribute('aria-pressed', String(this.mode === mode));
      nav.append(item);
    }
    const current = paretoLesson.steps[this.step]!;
    const title =
      this.mode === 'welcome'
        ? paretoLesson.title
        : this.mode === 'learn'
          ? current.title
          : this.solved
            ? 'You read the signal'
            : paretoLesson.question;
    const heading = el('h3', 'lesson-heading', title);
    heading.tabIndex = -1;
    const meta = el(
      'p',
      'lesson-meta',
      this.mode === 'learn'
        ? `LEARN · ${this.step + 1} / ${paretoLesson.steps.length} · YOUR PACE`
        : this.mode === 'activity'
          ? 'ACTIVITY · SELECT TWO · NO TIMER'
          : 'ONE CHART · A FEW MINUTES · YOUR PACE',
    );
    body.append(nav, meta, heading);

    const workspace = el('div', 'lesson-workspace');
    const chart = el('section', 'lesson-chart');
    const chartTitle = el('h4', '', 'Maintenance incidents by fault category');
    chart.append(chartTitle, el('p', 'lesson-dataset', paretoLesson.dataset));
    const focus = this.mode === 'learn' ? current.focus : this.solved ? 'solved' : 'all';
    chart.append(this.chart(focus));
    const legend = el('p', 'lesson-legend');
    legend.append(
      el('span', 'legend-bars', '■ Incidents · left axis'),
      el('span', 'legend-line', '● Cumulative % · right axis'),
    );
    chart.append(legend);
    if (this.mode === 'activity' && !this.solved) {
      const picks = el('div', 'fault-picks');
      picks.setAttribute('role', 'group');
      picks.setAttribute('aria-label', 'Select two fault categories');
      for (const fault of paretoLesson.faults) {
        const pick = button(`${fault.label} · ${fault.count}`, () => this.toggle(fault.id));
        pick.dataset.fault = fault.id;
        pick.setAttribute('aria-pressed', String(this.selected.has(fault.id)));
        picks.append(pick);
      }
      chart.append(picks, el('p', 'selection-count', `${this.selected.size} of 2 selected`));
    }
    const computer = el('section', 'lesson-computer');
    computer.setAttribute('aria-label', 'Ship computer');
    computer.append(el('p', 'computer-label', '● SHIP COMPUTER · LEARNING CHANNEL'));
    const message = el('p', 'computer-message');
    const spoken = el('p', 'sr-only');
    spoken.setAttribute('role', 'status');
    const reveal = button('Reveal message', () => this.reveal?.(), 'reveal-message');
    computer.append(message, spoken, reveal);
    workspace.append(chart, computer);
    body.append(workspace);

    const actions = el('div', 'lesson-actions');
    if (this.mode === 'welcome') {
      actions.append(
        button('Learn the basics', () => this.go('learn'), 'primary'),
        button('Try the activity', () => this.go('activity')),
      );
    } else if (this.mode === 'learn') {
      const back = button('Previous', () => {
        this.step--;
        this.go('learn');
      });
      back.disabled = this.step === 0;
      const next = button(
        this.step === 2 ? 'Try the activity' : 'Continue',
        () => {
          if (this.step < 2) {
            this.step++;
            this.go('learn');
          } else this.go('activity');
        },
        'primary',
      );
      actions.append(back, next);
    } else if (this.solved) {
      actions.append(
        button('Return to the room', () => this.host?.complete(), 'primary'),
        button('Read the basics again', () => {
          this.step = 0;
          this.go('learn');
        }),
      );
    } else {
      const check = button(
        'Check answer',
        () => {
          if (this.selected.size !== 2) return;
          if (correctParetoSelection(this.selected)) {
            this.solved = true;
            this.go('activity');
          } else this.stream(paretoLesson.retry, message, spoken, reveal);
        },
        'primary',
      );
      check.dataset.action = 'check';
      check.disabled = this.selected.size !== 2;
      actions.append(
        button('Give me a hint', () => this.stream(paretoLesson.hint, message, spoken, reveal)),
        check,
      );
    }
    body.append(actions);
    const text =
      this.mode === 'welcome'
        ? 'Welcome aboard. This station helps you read data visuals, one small idea at a time. Start with the basics or try a question. The ship will keep you company.'
        : this.mode === 'learn'
          ? current.message
          : this.solved
            ? paretoLesson.success
            : paretoLesson.activityIntro;
    this.stream(text, message, spoken, reveal);
  }

  private stream(
    text: string,
    target: HTMLElement,
    spoken: HTMLElement,
    reveal: HTMLButtonElement,
  ): void {
    this.stopStream();
    spoken.textContent = '';
    target.textContent = '';
    reveal.hidden = false;
    const finish = (): void => {
      this.stopStream();
      target.textContent = text;
      spoken.textContent = text;
      reveal.hidden = true;
    };
    this.reveal = finish;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    let count = 0;
    this.timer = window.setInterval(() => {
      count += 4;
      target.textContent = text.slice(0, count);
      if (count >= text.length) finish();
    }, 24);
  }

  private toggle(id: string): void {
    if (this.solved) return;
    if (this.selected.has(id)) this.selected.delete(id);
    else if (this.selected.size < 2) this.selected.add(id);
    else return;
    // Keep the same DOM and keyboard focus while choosing bars.
    for (const node of this.body!.querySelectorAll<HTMLElement>('[data-fault]')) {
      node.setAttribute('aria-pressed', String(this.selected.has(node.dataset.fault!)));
    }
    this.body!.querySelector('.selection-count')!.textContent =
      `${this.selected.size} of 2 selected`;
    this.body!.querySelector<HTMLButtonElement>('[data-action="check"]')!.disabled =
      this.selected.size !== 2;
  }

  private chart(focus: string): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 640 310');
    svg.classList.add('pareto-chart');
    svg.dataset.focus = focus;
    svg.setAttribute('role', 'group');
    const defs = document.createElementNS(SVG_NS, 'defs');
    defs.innerHTML =
      '<pattern id="pareto-phosphor-hatch" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#bdd49b18"/><path d="M0 3h4" stroke="#cbdb9b" opacity=".4" stroke-width=".6"/></pattern>';
    svg.append(defs);
    svg.setAttribute(
      'aria-label',
      'Pareto chart. Bars show incident counts on the left axis. The amber line shows cumulative percentage on the right axis.',
    );
    const add = (
      tag: string,
      attrs: Record<string, string | number>,
      text?: string,
      parent: Element = svg,
    ): SVGElement => {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
      if (text) node.textContent = text;
      parent.append(node);
      return node;
    };
    const left = 55,
      top = 54,
      height = 184,
      width = 520,
      bottom = top + height;
    for (let tick = 0; tick <= 5; tick++) {
      const y = bottom - (tick / 5) * height;
      add('line', { x1: left, y1: y, x2: left + width, y2: y, class: 'chart-grid' });
      add(
        'text',
        { x: left - 12, y: y + 4, 'text-anchor': 'end', class: 'count-axis' },
        String(tick * 10),
      );
      add('text', { x: left + width + 12, y: y + 4, class: 'share-axis' }, `${tick * 20}%`);
    }
    add('text', { x: left, y: 18, class: 'count-axis' }, 'Incidents');
    add(
      'text',
      { x: left + width, y: 18, 'text-anchor': 'end', class: 'share-axis' },
      'Cumulative %',
    );
    const shares = cumulativeShares(paretoLesson.faults.map((fault) => fault.count));
    const points: string[] = [];
    paretoLesson.faults.forEach((fault, i) => {
      const x = left + ((i + 0.5) * width) / 5;
      const y = bottom - (fault.count / 50) * height;
      const interactive = this.mode === 'activity' && !this.solved;
      const group = add('g', {
        class: `chart-bar ${i < 2 ? 'top-two' : ''}`,
        'data-fault': fault.id,
      });
      if (interactive) {
        group.setAttribute('role', 'button');
        group.setAttribute('tabindex', '0');
        group.setAttribute('aria-label', `${fault.label}: ${fault.count} incidents`);
        group.setAttribute('aria-pressed', String(this.selected.has(fault.id)));
        group.addEventListener('click', () => this.toggle(fault.id));
        group.addEventListener('keydown', (event) => {
          const key = event;
          if (key.key === 'Enter' || key.key === ' ') {
            key.preventDefault();
            this.toggle(fault.id);
          }
        });
      }
      add('rect', { x: x - 29, y, width: 58, height: bottom - y, rx: 0 }, undefined, group);
      add(
        'text',
        { x, y: y - 9, 'text-anchor': 'middle', class: 'bar-value' },
        String(fault.count),
        group,
      );
      add(
        'text',
        { x, y: bottom + 23, 'text-anchor': 'middle', class: 'bar-label' },
        fault.label,
        group,
      );
      points.push(`${x},${bottom - (shares[i]! / 100) * height}`);
    });
    add('polyline', {
      points: points.join(' '),
      class: 'cumulative-line',
      'pointer-events': 'none',
    });
    points.forEach((point, i) => {
      const [x, y] = point.split(',').map(Number);
      add('circle', {
        cx: x!,
        cy: y!,
        r: i === 1 && focus === 'solved' ? 7 : 4,
        class: 'cumulative-point',
        'pointer-events': 'none',
      });
      if (focus === 'line' || focus === 'solved')
        add(
          'text',
          { x: x!, y: y! - 13, 'text-anchor': 'middle', class: 'share-value' },
          `${Math.round(shares[i]!)}%`,
        );
    });
    add(
      'text',
      { x: left + width / 2, y: 293, 'text-anchor': 'middle', class: 'axis-caption' },
      'Fault category · most frequent → least frequent',
    );
    return svg;
  }
}
