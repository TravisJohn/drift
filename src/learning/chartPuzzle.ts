import type { ChartLesson } from '../content/training/charts';
import type { PuzzleHost, PuzzleModule } from './puzzleModule';
import { chartLegend, renderLearningChart } from './chartRenderer';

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

/** Shared lesson flow: authored concepts, one unhurried question, and an explanation. */
export class ChartPuzzle implements PuzzleModule {
  readonly id: string;
  readonly title = 'Visual Learning Lab';
  private body: HTMLElement | null = null;
  private host: PuzzleHost | null = null;
  private mode: 'welcome' | 'learn' | 'activity' = 'welcome';
  private step = 0;
  private selected: string | null = null;
  private solved = false;
  private timer: number | null = null;
  private reveal: (() => void) | null = null;

  constructor(readonly lesson: ChartLesson) {
    this.id = `visual-${lesson.id}`;
  }
  mount(body: HTMLElement, host: PuzzleHost): void {
    if (this.body) throw new Error('ChartPuzzle: already mounted');
    this.body = body;
    this.host = host;
    this.mode = 'welcome';
    this.step = 0;
    this.selected = null;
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
  private go(mode: typeof this.mode): void {
    this.mode = mode;
    this.render();
    this.body?.querySelector<HTMLElement>('.lesson-heading')?.focus();
  }

  private render(): void {
    if (!this.body) return;
    this.stopStream();
    const body = this.body,
      l = this.lesson,
      current = l.steps[this.step]!;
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
    const title =
      this.mode === 'welcome'
        ? l.name
        : this.mode === 'learn'
          ? current.title
          : this.solved
            ? 'You read the signal'
            : l.question;
    const heading = el('h3', 'lesson-heading', title);
    heading.tabIndex = -1;
    const meta = el(
      'p',
      'lesson-meta',
      this.mode === 'learn'
        ? `LEARN · ${this.step + 1} / ${l.steps.length} · YOUR PACE`
        : this.mode === 'activity'
          ? 'ACTIVITY · CHOOSE ONE · NO TIMER'
          : 'ONE CHART · A FEW MINUTES · YOUR PACE',
    );
    body.append(nav, meta, heading);
    const workspace = el('div', 'lesson-workspace'),
      chart = el('section', 'lesson-chart');
    chart.append(
      el('h4', '', l.chartTitle),
      el('p', 'lesson-dataset', l.dataset),
      renderLearningChart(l.chart, this.mode === 'learn' ? (current.focus ?? 'all') : 'all'),
      el('p', 'lesson-legend', chartLegend(l.chart)),
    );
    const computer = el('section', 'lesson-computer');
    computer.setAttribute('aria-label', 'Ship computer');
    const message = el('p', 'computer-message'),
      spoken = el('p', 'sr-only');
    spoken.setAttribute('role', 'status');
    const reveal = button('Reveal message', () => this.reveal?.(), 'reveal-message');
    computer.append(
      el('p', 'computer-label', '● SHIP COMPUTER · LEARNING CHANNEL'),
      message,
      spoken,
      reveal,
    );
    workspace.append(chart, computer);
    body.append(workspace);
    if (this.mode === 'activity' && !this.solved) {
      const choices = el('div', 'chart-choices');
      choices.setAttribute('role', 'group');
      choices.setAttribute('aria-label', 'Choose one answer');
      for (const option of l.options) {
        const pick = button(option.text, () => {
          this.selected = option.id;
          for (const node of choices.querySelectorAll<HTMLButtonElement>('button'))
            node.setAttribute('aria-pressed', String(node.dataset.answer === option.id));
          body.querySelector<HTMLButtonElement>('[data-action="check"]')!.disabled = false;
        });
        pick.dataset.answer = option.id;
        pick.setAttribute('aria-pressed', String(this.selected === option.id));
        choices.append(pick);
      }
      body.append(choices);
    }
    const actions = el('div', 'lesson-actions');
    if (this.mode === 'welcome')
      actions.append(
        button('Learn the basics', () => this.go('learn'), 'primary'),
        button('Try the activity', () => this.go('activity')),
      );
    else if (this.mode === 'learn') {
      const back = button('Previous', () => {
        this.step--;
        this.go('learn');
      });
      back.disabled = this.step === 0;
      actions.append(
        back,
        button(
          this.step === l.steps.length - 1 ? 'Try the activity' : 'Continue',
          () => {
            if (this.step < l.steps.length - 1) {
              this.step++;
              this.go('learn');
            } else this.go('activity');
          },
          'primary',
        ),
      );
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
          if (!this.selected) return;
          if (this.selected === l.correct) {
            this.solved = true;
            this.go('activity');
          } else this.stream(l.retry, message, spoken, reveal);
        },
        'primary',
      );
      check.dataset.action = 'check';
      check.disabled = this.selected === null;
      actions.append(
        button('Give me a hint', () => this.stream(l.hint, message, spoken, reveal)),
        check,
      );
    }
    body.append(actions);
    this.stream(
      this.mode === 'welcome'
        ? `${l.purpose} Start with the basics, or try the activity. Use the chart library above to explore another display.`
        : this.mode === 'learn'
          ? current.message
          : this.solved
            ? l.success
            : 'Your turn. Read the display, choose an answer, and check it. You can ask for a hint or revisit the basics.',
      message,
      spoken,
      reveal,
    );
  }

  private stream(
    text: string,
    target: HTMLElement,
    spoken: HTMLElement,
    reveal: HTMLButtonElement,
  ): void {
    this.stopStream();
    target.textContent = '';
    spoken.textContent = '';
    reveal.hidden = false;
    const finish = () => {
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
}
